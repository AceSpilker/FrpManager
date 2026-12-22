"""M2 进程引擎：事件提取 / 预检阻断 / 退避与不重试归类 / 对齐决策（桩掉真实进程）。"""
from datetime import timedelta

from django.utils import timezone
from rest_framework.test import APIClient

from apps.frp.engine import BACKOFF_BASE_SECONDS, Engine, classify_log, data_dir
from apps.frp.models import Binary, Config, ConfigVersion, Instance, Node
from tests.base import clear_cache, setup_user


import itertools

_seq = itertools.count(1)


def mk_instance(format="toml", binary_version="0.72.1", run_mode="enhanced", enabled=True):
    import os
    import shutil

    n = next(_seq)
    node = Node.objects.create(host=f"n{n}.example.com", port=7000 + n)
    bfile = data_dir("binaries", f"none{n}")
    shutil.rmtree(bfile, ignore_errors=True)
    bfile.write_bytes(b"fake")
    bfile.chmod(0o755)
    b = Binary.objects.create(version=binary_version or "0.0.0", platform="darwin", arch="arm64", sha256="",
                              path=str(bfile.relative_to(data_dir())), status="verified", is_default=True)
    cfg = Config.objects.create(name=f"cfg-{n}", format=format, node=node)
    ver = ConfigVersion.objects.create(config=cfg, version_no=1, sha256="x" * 64, path="none", summary="{}")
    cfg.current_version_id = ver.id
    cfg.save()
    inst = Instance.objects.create(name=f"i-{n}", config=cfg, config_version=ver,
                                   binary=b, node=node, run_mode=run_mode, enabled=enabled)
    return inst


def test_classify_log_rules():
    assert classify_log("login to server success, get run id [x]") == ("info", "login", "LOGIN_OK")
    assert classify_log("login to the server failed: token in login doesn't match")[2] == "AUTH_TOKEN_MISMATCH"
    assert classify_log("[nas-web] this proxy is working now")[2] == "PROXY_OK"
    assert classify_log("start error: proxy [media] not registered on server")[2] == "TUNNEL_REJECTED"
    assert classify_log("connection with server closed, retry to connect…")[2] == "RECONNECT"
    assert classify_log("random line") is None


def test_precheck_blocks(db):
    eng = Engine()
    # 让程序文件存在（校验 INI×新版本规则，而非文件缺失）
    from apps.frp.engine import data_dir

    import shutil

    f = data_dir("binaries", "none")
    shutil.rmtree(f, ignore_errors=True)   # data_dir 会建目录，先清掉再写文件
    f.write_bytes(b"fake")
    f.chmod(0o755)
    inst = mk_instance(format="ini", binary_version="0.72.1")
    r = eng.precheck(inst)
    assert r is not None and r[0] == "CONFIG_INVALID"
    inst2 = mk_instance(format="toml")
    eng._binary_of = lambda i: None        # 程序库清空 → 没有可用程序
    r2 = eng.precheck(inst2)
    assert r2 is not None and r2[0] == "BINARY_NOT_FOUND"


def test_supervise_start_and_stop(db, monkeypatch):
    clear_cache()
    eng = Engine()
    inst = mk_instance(enabled=True)
    started = {}

    class FakeProc:
        pid = 4321

        def poll(self):
            return None

        def terminate(self):
            pass

        def wait(self, timeout=None):
            return 0

        def kill(self):
            pass

    eng._binary_of = lambda i: i.binary
    eng._ensure_config = lambda i: "/tmp/fake.toml"
    eng.precheck = lambda i: None
    eng._spawn = lambda i, b, path, fh: (started.__setitem__("pid", True), FakeProc())[1]
    eng._open_log = lambda i: type("F", (), {"close": lambda s: None, "emit": lambda s, r: None})()

    eng.supervise(inst)
    assert started.get("pid")
    inst.refresh_from_db()
    assert inst.state in ("STARTING", "RUNNING", "RECONNECTING") and inst.pid == 4321

    # 期望停止 → 终止 → STOPPED
    eng._clear_pidfile = lambda i: None
    stopped = {}
    proc = eng.procs[inst.id]
    proc.popen.terminate = lambda: stopped.__setitem__("t", True)
    proc.popen.wait = lambda timeout=None: 0
    inst.enabled = False         # 期望停止（enabled 是 web 侧写的期望状态）
    eng.supervise(inst)
    assert stopped.get("t")
    inst.refresh_from_db()
    assert inst.state == "STOPPED"        # enabled 是期望状态，engine 不改它


def test_exit_backoff_and_no_retry(db):
    clear_cache()
    eng = Engine()
    inst = mk_instance(enabled=True)

    class Dead:
        pid = 99

        def poll(self):
            return 1

        def close(self):
            pass

    proc = type("P", (), {"inst_id": inst.id, "popen": Dead(), "log_fh": Dead(), "started_at": 0})()
    proc.popen = Dead()
    eng._clear_pidfile = lambda i: None
    eng._on_exit(inst, proc)
    inst.refresh_from_db()
    assert inst.state == "BACKOFF" and inst.next_retry_at is not None
    # 连续失败 ≥5 → ERROR 不再重试
    inst.consec_fails = 4
    inst.save(update_fields=["consec_fails"])
    eng._on_exit(inst, proc)
    inst.refresh_from_db()
    assert inst.state == "ERROR" and inst.last_error_code == "STOP_RETRY"
    assert inst.next_retry_at is None


def test_error_no_retry_is_untouched(db):
    clear_cache()
    eng = Engine()
    inst = mk_instance(enabled=True)
    inst.state = "ERROR"
    inst.last_error_code = "AUTH_TOKEN_MISMATCH"
    inst.save(update_fields=["state", "last_error_code"])
    before = (inst.state, inst.last_error_code)
    eng.supervise(inst)          # enabled=True 也不会动 ERROR 实例
    inst.refresh_from_db()
    assert (inst.state, inst.last_error_code) == before


def test_backoff_window(db):
    clear_cache()
    eng = Engine()
    inst = mk_instance(enabled=True)
    inst.state = "BACKOFF"
    inst.next_retry_at = timezone.now() + timedelta(seconds=BACKOFF_BASE_SECONDS * 60)
    inst.save(update_fields=["state", "next_retry_at"])
    eng.precheck = lambda i: None
    eng.supervise(inst)          # 退避窗口内：不启动、状态不变
    inst.refresh_from_db()
    assert inst.state == "BACKOFF"
