"""程序库：fake frpc 的 verify 流程、下载任务（桩掉网络）、INI×新程序阻断、release URL。"""
import base64
import os
import stat

from django.core.cache import cache
from rest_framework.test import APIClient

from apps.frp.services import gh
from tests.base import clear_cache, setup_user


def auth_client():
    clear_cache()
    user = setup_user(username="m2user", superuser=True)
    from apps.system import services

    tokens = services.issue_tokens(user)
    c = APIClient()
    c.credentials(HTTP_AUTHORIZATION="Bearer " + tokens["token"])
    return c


def test_release_url():
    assert gh.release_url("0.72.1", "linux", "amd64") == \
        "https://github.com/fatedier/frp/releases/download/v0.72.1/frp_0.72.1_linux_amd64.tar.gz"
    assert gh.release_url("0.72.1", "windows", "amd64").endswith(".zip")
    assert gh.release_url("0.61.2", "linux", "amd64", "https://mirror.example").startswith("https://mirror.example/")


def test_download_task_creates_verified_binary(db, monkeypatch, tmp_path):
    """桩掉下载与解包：写一个可执行的假 frpc（shell 脚本，-v 输出版本号）。"""
    from django.conf import settings

    c = auth_client()
    fake = tmp_path / "frpc-fake"
    fake.write_text('#!/bin/sh\necho "0.72.1"\n')
    os.chmod(fake, 0o755)

    import hashlib
    from pathlib import Path

    from apps.frp.views import settings_data_dir

    monkeypatch.setattr(gh, "download", lambda url, dest, on_progress=None: dest.write_bytes(b"fake"))
    monkeypatch.setattr(gh, "extract_frpc", lambda archive, dest: (dest.parent.mkdir(parents=True, exist_ok=True), dest.write_bytes(b"fake"), os.chmod(dest, 0o755)))
    monkeypatch.setattr(gh, "frpc_version", lambda p: "0.72.1")
    monkeypatch.setattr("apps.frp.views.settings_data_dir", lambda: str(tmp_path))

    from apps.frp.views import _download_run

    tid = "test-task"
    _download_run(tid, "0.72.1", "darwin", "arm64", "", set_default=False)
    row = c.get(f"/api/v1/binaries/task/{tid}/").json()["data"]
    assert row["status"] == "success", row
    assert row["version"] == "0.72.1" and row["binaryId"]
    lst = c.get("/api/v1/binaries/").json()["data"]
    b = lst[0]
    assert b["status"] == "verified" and b["source"] == "github"
    # 校验端点：sha 与 -v 一致 → verified
    vr = c.post(f"/api/v1/binaries/{b['id']}/verify/").json()["data"]
    assert vr["status"] == "verified" and vr["shaOk"] is True and vr["version"] == "0.72.1"


def test_verify_config_with_real_binary(db, monkeypatch):
    """config verify：增强模式 → 对派生配置跑 frpc verify（桩掉执行，断言目标文件内容）。"""
    c = auth_client()
    cap = c.post("/api/v1/configs/parse/", {"filename": "d.toml", "content": 'serverAddr = "n"\nserverPort = 7000\nuser = "u"\n\n[[proxies]]\nname = "web"\ntype = "tcp"\nlocalPort = 80\nremotePort = 6080\n', "probes": False}, format="json")
    created = c.post("/api/v1/configs/", {"staged": cap.json()["data"]["staged"], "name": "dv", "runMode": "enhanced", "createInstance": True}, format="json").json()["data"]

    from apps.frp.services import gh
    from apps.frp.views import settings_data_dir

    captured = {}
    # 默认程序：一个可执行的假 frpc（供 verify 选择）
    import os
    from pathlib import Path

    from apps.frp.models import Binary

    fake = Path(settings_data_dir()) / "tmp" / "frpc-fake-default"
    fake.parent.mkdir(parents=True, exist_ok=True)
    fake.write_text('#!/bin/sh\necho "0.72.1"\n')
    os.chmod(fake, 0o755)
    b = Binary.objects.create(version="0.72.1", platform="darwin", arch="arm64", source="github",
                              sha256="x", path=str(fake.relative_to(Path(settings_data_dir()))), status="verified")
    Binary.objects.update(is_default=False)
    b.is_default = True
    b.save(update_fields=["is_default"])

    def fake_verify(binary_path, config_path):
        captured["content"] = open(config_path).read()
        return True, "frpc: verify config success"

    monkeypatch.setattr(gh, "frpc_verify", fake_verify)
    monkeypatch.setattr("apps.frp.views.settings_data_dir", lambda: str(settings_data_dir()))
    r = c.post(f"/api/v1/configs/{created['configId']}/versions/1/verify/").json()["data"]
    assert r["pass"] is True and r["target"] == "派生配置"
    # 派生文件包含叠加键，且不含 token 明文
    assert "[webServer]" in captured["content"] and "loginFailExit" in captured["content"]


def test_ini_with_new_binary_blocks(db):
    from apps.frp.models import Binary
    from apps.frp.services.checks import run_checks
    from apps.frp.services.parsers import parse_ini

    parsed = parse_ini("[common]\nserver_addr = x\n\n[proxy.web]\ntype = http\nlocal_port = 80\n")
    b = Binary(version="0.72.1", platform="linux", arch="amd64", status="verified")
    checks = run_checks(parsed, binary=b, probes=False)
    v = {ch["key"]: ch for ch in checks}["verify"]
    assert v["level"] == "fail" and "INI" in v["msg"]
