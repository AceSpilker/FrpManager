"""frp-engine 守护进程（M2 · 进程引擎，docs/frp-engine.html · 进程模型）。

唯一的 frpc 进程所有者：对齐循环按「期望状态（enabled）vs 实际状态」驱动每台实例——
  启动前检查链 → 生成/复用配置（增强=派生，原生=原件）→ 拉起 frpc 子进程 →
  日志采集（轮转落盘 + 事件提取）→ 管理 API 轮询（增强）→ 崩溃退避 / 不重试归类 →
  状态与隧道状态写库 + 心跳。
与 web 的通道：期望状态直接读库（enabled / restart_seq），心跳写 fm_engine_hb +
  frpmgr:engine:hb（有 Redis 时）；生产语义与 docs 一致，开发无 Redis 也可运行。
"""
from __future__ import annotations

import json
import os
import secrets
import signal
import socket
import subprocess
import time
from subprocess import PIPE, STDOUT
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.core.cache import cache
from django.db import connection
from django.utils import timezone

from apps.frp.models import (Binary, ConfigVersion, EngineHeartbeat, Instance, InstanceEvent,
                             Tunnel)
from apps.frp.services import derived as derived_mod
from apps.frp.services import gh as gh_mod
from apps.frp.services.parsers import parse_any
from apps.frp.services.storage import read_original

BACKOFF_BASE_SECONDS = 5
BACKOFF_MAX_SECONDS = 30 * 60
STABLE_RESET_SECONDS = 120        # 稳定运行超过该时长，重启计数归零（docs · 归零规则）
CONSEC_FAIL_LIMIT = 5             # 同一处连续失败 ≥5 → ERROR 不再重试
ADMIN_POOL = range(7401, 7500)    # 管理端口池（设置可调，M0 常量起步）

# 不重试的错误归类（docs/workflows.html · 不重试的情况）
NO_RETRY_CODES = {"CONFIG_INVALID", "INVARIANT_BROKEN", "BINARY_NOT_FOUND", "ADMIN_PORT_EXHAUSTED",
                  "AUTH_TOKEN_MISMATCH", "STOP_RETRY"}

RUNNING_STATES = {"RUNNING", "RECONNECTING", "STARTING"}


def data_dir(*parts: str) -> Path:
    """返回数据子目录/文件路径；只确保父目录存在（文件路径也可安全返回）。"""
    p = Path(settings.FRPM_DATA_DIR).resolve()
    for x in parts:
        p = p / x
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


# ---------------------------------------------------------------- 进程持有
class ManagedProcess:
    """engine 自己拉起的 frpc 子进程（含日志读取线程）。"""

    def __init__(self, inst_id: int, popen, log_fh):
        self.inst_id = inst_id
        self.popen = popen
        self.log_fh = log_fh
        self.started_at = time.monotonic()

    @property
    def alive(self) -> bool:
        return self.popen.poll() is None


class Engine:
    """对齐循环。进程句柄保存在内存；engine 重启后通过 PID 文件收养存活进程。"""

    def __init__(self, poll_interval: float = 1.0):
        self.poll_interval = poll_interval
        self.procs: dict[int, ManagedProcess] = {}
        self.stop_flag = False

    # ---------------- 心跳 ----------------
    def heartbeat(self) -> None:
        EngineHeartbeat.beat(pid=os.getpid())
        cache.set("frpmgr:engine:hb", "1", 15)

    # ---------------- 主循环 ----------------
    def run(self) -> None:
        import logging

        log = logging.getLogger("frpmgr.engine")
        log.info("frp-engine 启动 pid=%s", os.getpid())
        signal.signal(signal.SIGTERM, self._graceful)
        signal.signal(signal.SIGINT, self._graceful)
        last_admin_poll = 0.0
        last_probe = 0.0
        last_public = 0.0
        while not self.stop_flag:
            try:
                self.heartbeat()
                for inst in Instance.objects.filter(del_flag=0).select_related("config", "config_version", "binary"):
                    self.supervise(inst)
                if time.monotonic() - last_admin_poll >= 5:
                    self.poll_admin_apis()
                    last_admin_poll = time.monotonic()
                if time.monotonic() - last_probe >= 30:
                    from apps.frp.services import alerts as alerts_mod
                    from apps.frp.services import metrics, probes

                    probes.probe_nodes()
                    probes.probe_local_ports()
                    metrics.sample()
                    alerts_mod.evaluate()
                    if time.monotonic() - last_public >= 60:
                        probes.probe_public_endpoints()
                        last_public = time.monotonic()
                    if timezone.now().minute == 5 and not metrics._hourly_done.get(timezone.now().strftime("%Y%m%d%H")):
                        metrics.aggregate_hourly()
                        metrics._hourly_done[timezone.now().strftime("%Y%m%d%H")] = True
                    last_probe = time.monotonic()
            except Exception:
                log.exception("engine loop error")
            connection.close_if_unusable_or_obsolete()   # 长连接进程：清理不可用的连接
            time.sleep(self.poll_interval)

    def _graceful(self, *_):
        self.stop_flag = True
        for proc in self.procs.values():
            try:
                proc.popen.terminate()
            except OSError:
                pass

    # ---------------- 单实例对齐 ----------------
    def supervise(self, inst: Instance) -> None:
        proc = self.procs.get(inst.id)
        if proc is not None and not proc.alive:
            self._on_exit(inst, proc)
            proc = self.procs.pop(inst.id, None)

        desired = inst.enabled
        actual = proc.alive if proc else self._adopt(inst)

        if inst.state == "ERROR" and inst.last_error_code in NO_RETRY_CODES:
            return                                    # 等人工处理，engine 不动它
        if inst.next_retry_at and timezone.now() < inst.next_retry_at:
            return                                    # 退避中

        if desired and not actual:
            self.start_instance(inst)
        elif desired and actual:
            self._on_running(inst, proc)              # 稳定计时 / 收养后补状态
        elif not desired and actual:
            self.stop_instance(inst)
        elif not desired and not actual and inst.state not in ("STOPPED",):
            self._set_state(inst, "STOPPED", login="NOT_LOGGED_IN", pid=None)

    # ---------------- 启动 ----------------
    def start_instance(self, inst: Instance) -> None:
        checks = self.precheck(inst)
        if checks is not None:                        # (code, msg) → 不重试
            code, msg = checks
            self._fail_no_retry(inst, code, msg)
            return

        binary = self._binary_of(inst)
        cfg_path = self._ensure_config(inst)
        if cfg_path is None:
            self._fail_no_retry(inst, "CONFIG_INVALID", "配置解析失败，无法生成启动文件")
            return

        logfile = self._open_log(inst)
        popen = self._spawn(inst, binary, cfg_path, logfile)
        if popen is None:
            logfile.close()
            self._fail_no_retry(inst, "BINARY_NOT_FOUND",
                                f"程序不可执行：{binary.path}（{getattr(self, '_spawn_error', '')}）")
            self._spawn_error = ""
            return

        self.procs[inst.id] = ManagedProcess(inst.id, popen, logfile)
        self._write_pidfile(inst, popen.pid)
        self._set_state(inst, "STARTING", login="NOT_LOGGED_IN", pid=popen.pid, started=True)
        InstanceEvent.log(inst, kind="lifecycle", code="START",
                          message=f"启动 frpc（v{binary.version} · {'增强' if inst.run_mode == 'enhanced' else '原生'}模式 · PID {popen.pid}）")

    def precheck(self, inst: Instance) -> tuple[str, str] | None:
        """启动前检查链；返回 (错误码, 说明) 表示阻断。"""
        binary = self._binary_of(inst)
        if binary is None:
            return ("BINARY_NOT_FOUND", "未指定 frpc 程序且程序库没有默认程序")
        full = data_dir() / binary.path
        if not full.exists() or not os.access(full, os.X_OK):
            return ("BINARY_NOT_FOUND", "程序文件缺失或不可执行")
        content = full.read_bytes()
        import hashlib

        if binary.sha256 and hashlib.sha256(content).hexdigest() != binary.sha256:
            return ("BINARY_NOT_FOUND", "程序文件哈希与入库记录不一致")
        if inst.config.format == "ini" and _ver_lt(binary.version, (0, 52, 0)) is False:
            return ("CONFIG_INVALID", "frp ≥0.52 已移除 INI 支持：请导入新格式或使用旧版程序（原生模式）")
        if inst.run_mode == "enhanced" and inst.admin_port is None:
            port = self._alloc_admin_port()
            if port is None:
                return ("ADMIN_PORT_EXHAUSTED", "管理端口池 7401-7499 已占满")
            inst.admin_port = port
            inst.admin_user = f"fm{inst.id}"
            inst.admin_pass_enc = secrets.token_urlsafe(12)
            inst.save(update_fields=["admin_port", "admin_user", "admin_pass_enc", "update_time"])
        return None

    # ---------------- 停止 ----------------
    def stop_instance(self, inst: Instance) -> None:
        proc = self.procs.get(inst.id)
        if proc:
            try:
                proc.popen.terminate()
                try:
                    proc.popen.wait(timeout=8)
                except subprocess.TimeoutExpired:  # noqa: F821
                    proc.popen.kill()
            except OSError:
                pass
            proc.log_fh.close()
            self.procs.pop(inst.id, None)
        self._clear_pidfile(inst)
        self._set_state(inst, "STOPPED", login="NOT_LOGGED_IN", pid=None)
        InstanceEvent.log(inst, kind="lifecycle", code="STOP", message="期望状态为停止，frpc 已终止")

    # ---------------- 退出 / 退避 ----------------
    def _on_exit(self, inst: Instance, proc: ManagedProcess) -> None:
        code = proc.popen.poll()
        proc.log_fh.close()
        self._clear_pidfile(inst)
        runtime = time.monotonic() - proc.started_at
        stable_long = inst.state == "RUNNING" and runtime > STABLE_RESET_SECONDS
        if code in (0,) and not inst.enabled:
            return
        if stable_long:
            inst.restart_count = 0
            inst.consec_fails = 0
        elif inst.state == "RUNNING":
            inst.restart_count += 1
        consec = inst.consec_fails + 1
        if code == 0 and inst.enabled:
            delay = 1            # 被外部 kill（非我们 terminate）→ 立即拉起
            kind, msg = "CRASH", "frpc 进程消失（exit code 0），立即拉起"
        else:
            delay = min(BACKOFF_BASE_SECONDS * (2 ** min(inst.restart_count, 8)), BACKOFF_MAX_SECONDS)
            kind, msg = "CRASH", f"frpc 退出（exit code {code}），{delay} 秒后进入退避重启"
        inst.consec_fails = consec
        if consec >= CONSEC_FAIL_LIMIT:
            self._fail_no_retry(inst, "STOP_RETRY", f"连续 {consec} 次在同一处失败（{msg}），已停止自动重试")
            return
        inst.state = "BACKOFF"
        inst.exit_code = code
        inst.pid = None
        inst.next_retry_at = timezone.now() + timedelta(seconds=delay)
        inst.save(update_fields=["state", "exit_code", "pid", "restart_count", "consec_fails",
                                 "next_retry_at", "update_time"])
        InstanceEvent.log(inst, level="error", kind="lifecycle", code=kind, message=msg)

    def _on_running(self, inst: Instance, proc: ManagedProcess | None) -> None:
        """进程存活：STARTING → 等登录确认；稳定后归零计数。"""
        if inst.state in ("STARTING", "BACKOFF"):
            if inst.login_state == "LOGGED_IN":
                self._set_state(inst, "RUNNING", login="LOGGED_IN")
            elif proc and proc.alive and time.monotonic() - proc.started_at > 2:
                self._set_state(inst, "RECONNECTING", login="NOT_LOGGED_IN")   # 等登录事件确认
        if inst.state == "RUNNING" and inst.pid and time.monotonic() - (proc.started_at if proc else 0) > STABLE_RESET_SECONDS:
            if inst.restart_count or inst.consec_fails:
                inst.restart_count = 0
                inst.consec_fails = 0
                inst.save(update_fields=["restart_count", "consec_fails", "update_time"])

    # ---------------- 管理 API（增强模式）----------------
    def poll_admin_apis(self) -> None:
        for inst in Instance.objects.filter(del_flag=0, run_mode="enhanced",
                                            state__in=("RUNNING", "RECONNECTING", "STARTING")).exclude(admin_port=None):
            try:
                import base64

                import urllib.request

                req = urllib.request.Request(
                    f"http://127.0.0.1:{inst.admin_port}/api/status",
                    headers={"Authorization": "Basic " + base64.b64encode(
                        f"{inst.admin_user or 'fm'}:{inst.admin_pass_enc or ''}".encode()).decode()})
                with urllib.request.urlopen(req, timeout=3) as resp:
                    data = json.loads(resp.read().decode())
                # frpc /api/status 按类型分组：{"https": [...], "tcp": [...]}，摊平后按名字索引
                flat = []
                for group in data.values():
                    if isinstance(group, list):
                        flat.extend(group)
                proxies = {p.get("name"): p for p in flat}
                for t in Tunnel.objects.filter(instance=inst, del_flag=0, kind="proxy"):
                    p = proxies.get(t.name)
                    if p is None:
                        continue
                    raw = str(p.get("status", ""))
                    new = "ONLINE" if raw == "running" else ("START_ERROR" if "start error" in raw else "CHECK_FAILED")
                    if new != t.status:
                        t.status = new
                        t.status_err = "" if new == "ONLINE" else raw[:512]
                        t.save(update_fields=["status", "status_err", "update_time"])
                        InstanceEvent.log(inst, level="error" if new != "ONLINE" else "info", kind="proxy",
                                          code=new, message=f"[{t.name}] 状态：{raw or new}")
                any_running = any(p.get("status") == "running" for p in proxies.values())
                if any_running and inst.login_state != "LOGGED_IN":
                    inst.login_state = "LOGGED_IN"
                    inst.save(update_fields=["login_state", "update_time"])
                if inst.state in ("STARTING", "RECONNECTING") and inst.login_state == "LOGGED_IN":
                    self._set_state(inst, "RUNNING", login="LOGGED_IN")
                    InstanceEvent.log(inst, kind="login", code="LOGIN_OK", message="login to server success")
            except Exception:
                continue        # 管理 API 未就绪（frpc 刚起）或端口未开

    # ---------------- 日志管线 ----------------
    def _open_log(self, inst: Instance):
        import logging
        from logging.handlers import RotatingFileHandler

        logfile = data_dir("logs", "frpc") / f"{inst.id}.log"
        logfile.parent.mkdir(parents=True, exist_ok=True)
        handler = RotatingFileHandler(logfile, maxBytes=10 * 1024 * 1024, backupCount=5)
        handler.setFormatter(logging.Formatter("%(message)s"))
        handler.setLevel(logging.INFO)
        return handler

    def _spawn(self, inst: Instance, binary, cfg_path: str, log_fh):
        try:
            exe = str(Path(settings.FRPM_DATA_DIR).resolve() / binary.path)
            popen = subprocess.Popen([exe, "-c", cfg_path],
                                     stdout=PIPE, stderr=STDOUT, text=True, cwd=str(data_dir()))
            import threading

            threading.Thread(target=self._pump_logs, args=(inst.id, popen, log_fh), daemon=True).start()
            return popen
        except OSError as exc:
            self._spawn_error = f"{exc}（exe={exe}）"
            return None

    def _pump_logs(self, inst_id: int, popen, log_fh) -> None:
        """stdout → 轮转文件 + 事件提取（登录成败 / 断连 / 代理状态）。"""
        for line in popen.stdout or []:
            line = line.rstrip()
            if not line:
                continue
            try:
                log_fh.stream.write(line + "\n")
                log_fh.flush()
            except ValueError:
                return          # 日志文件已被轮转关闭
            ev = classify_log(line)
            try:
                inst = Instance.objects.get(id=inst_id)
                if ev:
                    level, kind, code, message = ev
                    InstanceEvent.log(inst, level=level, kind=kind, code=code, message=line[:500])
                    if code == "LOGIN_OK":
                        if inst.login_state != "LOGGED_IN" or inst.state in ("STARTING", "RECONNECTING"):
                            self._set_state(inst, "RUNNING", login="LOGGED_IN")
                    elif code == "AUTH_TOKEN_MISMATCH":
                        inst.login_state = "LOGIN_FAILED"
                        inst.last_error_code = code
                        inst.last_error_msg = line[:512]
                        inst.save(update_fields=["login_state", "last_error_code", "last_error_msg", "update_time"])
                    elif code == "RECONNECT":
                        if inst.state == "RUNNING":
                            self._set_state(inst, "RECONNECTING", login="NOT_LOGGED_IN")
            except Instance.DoesNotExist:
                return          # 实例已被删除：本线程结束
            except Exception:
                continue        # 单行处理失败不杀死泵线程

    # ---------------- 工具 ----------------
    def _binary_of(self, inst: Instance) -> Binary | None:
        return inst.binary or Binary.objects.filter(is_default=True, del_flag=0).first()

    def _ensure_config(self, inst: Instance) -> str | None:
        """启动用配置文件：增强=派生（写 var/derived/{id}/derived.toml），原生=原件路径。"""
        v = inst.config_version
        if v is None:
            return None
        if inst.run_mode != "enhanced":
            return str(data_dir() / v.path)
        try:
            text = read_original(v.path).decode("utf-8", errors="replace")
        except FileNotFoundError:
            return None
        parsed = parse_any(f"x.{inst.config.format}", text)
        if parsed.errors:
            return None
        overlay = dict(inst.overlay_dict)
        overlay.setdefault("webServerPassword", inst.admin_pass_enc or secrets.token_urlsafe(12))
        derived_text, _ = derived_mod.build_derived(parsed.tree, overlay,
                                                    admin_port=inst.admin_port or 7401,
                                                    admin_user=inst.admin_user or f"fm{inst.id}")
        out = data_dir("derived", str(inst.id)) / "derived.toml"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(derived_text, encoding="utf-8")
        os.chmod(out, 0o600)
        return str(out)

    def _alloc_admin_port(self) -> int | None:
        used = set(Instance.objects.filter(del_flag=0).exclude(admin_port=None).values_list("admin_port", flat=True))
        for p in ADMIN_POOL:
            if p in used:
                continue
            with socket.socket() as s:
                try:
                    s.bind(("127.0.0.1", p))
                    return p
                except OSError:
                    continue
        return None

    def _write_pidfile(self, inst: Instance, pid: int) -> None:
        d = data_dir("run")
        d.mkdir(parents=True, exist_ok=True)
        d.joinpath(f"inst-{inst.id}.pid").write_text(str(pid))

    def _clear_pidfile(self, inst: Instance) -> None:
        p = data_dir("run") / f"inst-{inst.id}.pid"
        p.unlink(missing_ok=True)

    def _adopt(self, inst: Instance) -> bool:
        """engine 重启后：PID 文件指向的存活 frpc 收养（拉回进程表）。"""
        pf = data_dir("run") / f"inst-{inst.id}.pid"
        if not pf.exists():
            return False
        try:
            pid = int(pf.read_text().strip())
            os.kill(pid, 0)          # 探活
        except (ValueError, OSError):
            pf.unlink(missing_ok=True)
            return False
        class _Adopted:
            """收养的外部进程：不持有句柄，仅探活与信号。"""

            def __init__(self, pid: int):
                self.pid = pid

            def poll(self, *_):
                try:
                    os.kill(self.pid, 0)
                    return None
                except OSError:
                    return -1

            def terminate(self):
                try:
                    os.kill(self.pid, signal.SIGTERM)
                except OSError:
                    pass

            def wait(self, timeout=None):
                time.sleep(0.2)
                return 0

            def kill(self):
                try:
                    os.kill(self.pid, signal.SIGKILL)
                except OSError:
                    pass

        logfile = self._open_log(inst)
        self.procs[inst.id] = ManagedProcess(inst.id, _Adopted(pid), logfile)
        InstanceEvent.log(inst, kind="lifecycle", code="ADOPT", message=f"收养存活 frpc 进程（PID {pid}）")
        return True

    def _set_state(self, inst: Instance, state: str, login: str | None = None, pid: int | None = -2, started: bool = False) -> None:
        inst.state = state
        if login is not None:
            inst.login_state = login
        if pid != -2:
            inst.pid = pid
        if started:
            inst.started_at = timezone.now()
            inst.exit_code = None
        inst.save(update_fields=["state", "login_state", "pid", "started_at", "exit_code", "update_time"])
        cache.set(f"frpmgr:inst:{inst.id}:state", json.dumps({
            "id": inst.id, "state": state, "loginState": inst.login_state, "pid": inst.pid}), 60)

    def _fail_no_retry(self, inst: Instance, code: str, msg: str) -> None:
        inst.state = "ERROR"
        inst.enabled = inst.enabled           # 期望不变；人工修复后重新启动
        inst.last_error_code = code
        inst.last_error_msg = msg[:512]
        inst.next_retry_at = None
        inst.save(update_fields=["state", "last_error_code", "last_error_msg", "next_retry_at", "update_time"])
        InstanceEvent.log(inst, level="error", kind="lifecycle", code=code, message=msg)
        notify_state(inst)


# 日志事件提取（docs/frp-engine.html · 事件提取）：(level, kind, code)
EVENT_RULES = [
    ("login to server success", "info", "login", "LOGIN_OK"),
    ("login to the server failed: token", "error", "login", "AUTH_TOKEN_MISMATCH"),
    ("login to the server failed", "error", "login", "LOGIN_FAILED"),
    ("this proxy is working now", "info", "proxy", "PROXY_OK"),
    ("start error: proxy", "error", "proxy", "TUNNEL_REJECTED"),
    ("not registered on server", "error", "proxy", "TUNNEL_REJECTED"),
    ("connection with server closed", "warn", "login", "RECONNECT"),
    ("try to reconnect", "warn", "login", "RECONNECT"),
    ("connect to server error", "warn", "login", "RECONNECT"),
]


def classify_log(line: str):
    low = line.lower()
    for needle, level, kind, code in EVENT_RULES:
        if needle in low:
            return level, kind, code
    return None


def notify_state(inst: Instance) -> None:
    cache.set(f"frpmgr:inst:{inst.id}:state", json.dumps({
        "id": inst.id, "state": inst.state, "loginState": inst.login_state, "pid": inst.pid}), 60)


def _ver_lt(version: str, floor: tuple) -> bool | None:
    try:
        cur = tuple(int(x) for x in version.split(".")[:3])
        return cur < floor
    except ValueError:
        return None


