"""M1 配置引擎：四格式解析、导入流程、派生不变量、打码、rev 并发。"""
import base64
import json

from rest_framework.test import APIClient

from apps.common.prism_auth import PrismSidAuthentication
from apps.system import services
from tests.base import clear_cache, setup_user

TOML = '''# demo
serverAddr = "node-a.example.com"
serverPort = 7000
user = "fm_demo"

[auth]
method = "token"
token = "super-secret-token-value"

[transport.tls]
enable = true

[[proxies]]
name = "nas-web"
type = "http"
localIP = "127.0.0.1"
localPort = 5000
customDomains = ["nas.example.com"]

[[proxies]]
name = "nas-ssh"
type = "tcp"
localPort = 22
remotePort = 6022
'''

INI = '''[common]
server_addr = node-b.example.com
server_port = 7001
user = fm_ini
token = ini-secret-token-1234
tls_enable = true

[proxy.web]
type = http
local_port = 80
custom_domains = web.example.com
'''

YAML = """serverAddr: node-c.example.com
serverPort: 7002
user: fm_yaml
auth:
  method: token
  token: yaml-secret-token-5678
proxies:
  - name: app
    type: tcp
    localPort: 8080
    remotePort: 16080
"""

JSON_CFG = json.dumps({
    "serverAddr": "node-d.example.com", "serverPort": 7003, "user": "fm_json",
    "auth": {"method": "token", "token": "json-secret-token-9012"},
    "proxies": [{"name": "db", "type": "tcp", "localPort": 5432, "remotePort": 15432}],
})


def auth_client(perms_superuser=True):
    clear_cache()
    user = setup_user(username="m1user", superuser=perms_superuser)
    from apps.system import services

    tokens = services.issue_tokens(user)
    c = APIClient()
    c.credentials(HTTP_AUTHORIZATION="Bearer " + tokens["token"])
    return c


def parse(c, filename, content, probes=False):
    """默认 probes=False：探测结果依赖环境 DNS（本机在 NAT 网络下会假真），网络探测单独覆盖。"""
    return c.post("/api/v1/configs/parse/", {
        "filename": filename, "content": content, "probes": probes,
    }, format="json")


def test_parse_toml_checks_and_identity(db):
    c = auth_client()
    r = parse(c, "demo.toml", TOML)
    data = r.json()["data"]
    assert r.json()["code"] == 0
    levels = {ch["key"]: ch["level"] for ch in data["checks"]}
    assert levels["format"] == "pass" and levels["syntax"] == "pass"
    assert data["identityNames"] == ["fm_demo.nas-web", "fm_demo.nas-ssh"]
    assert data["common"]["hasToken"] is True and data["common"]["serverPort"] == 7000
    # 未启用探测时节点检查为 info
    assert levels["node"] == "info"


def test_probe_node_fail_stubbbed(db, monkeypatch):
    """节点探测逻辑：tcp 不通 → node fail（桩掉真实网络）。"""
    import apps.frp.services.checks as checks_mod

    monkeypatch.setattr(checks_mod, "tcp_open", lambda *a, **k: False)
    c = auth_client()
    data = parse(c, "probe.toml", TOML, probes=True).json()["data"]
    levels = {ch["key"]: ch["level"] for ch in data["checks"]}
    assert levels["node"] == "fail"


def test_parse_all_four_formats(db):
    c = auth_client()
    for fn, content, user in [("a.toml", TOML, "fm_demo"), ("b.ini", INI, "fm_ini"),
                              ("c.yaml", YAML, "fm_yaml"), ("d.json", JSON_CFG, "fm_json")]:
        data = parse(c, fn, content).json()["data"]
        assert data["common"]["user"] == user, fn
        assert data["common"]["hasToken"] is True
        assert len(data["tunnels"]) >= 1


def test_parse_broken_toml_has_line(db):
    c = auth_client()
    bad = 'serverAddr = "x"\nserverPort = "not-a-number" ??\n'
    data = parse(c, "bad.toml", bad).json()["data"]
    check = {ch["key"]: ch for ch in data["checks"]}["syntax"]
    assert check["level"] == "fail"


def test_import_creates_family_version_tunnels_instance(db):
    c = auth_client()
    cap = parse(c, "demo.toml", TOML)
    staged = cap.json()["data"]["staged"]
    r = c.post("/api/v1/configs/", {
        "staged": staged, "name": "demo", "runMode": "enhanced",
        "createInstance": True, "instanceName": "demo-inst",
    }, format="json")
    assert r.json()["code"] == 0, r.json()
    data = r.json()["data"]
    assert data["configId"] and data["versionNo"] == 1 and data["instanceId"]

    # 列表与详情
    lst = c.get("/api/v1/configs/").json()["data"]
    row = [x for x in lst if x["id"] == data["configId"]][0]
    assert row["name"] == "demo" and row["status"] == "active" and row["tunnels"] == 2
    det = c.get(f"/api/v1/configs/{data['configId']}/").json()["data"]
    assert det["currentVersion"] == 1 and det["instance"]["name"] == "demo-inst"

    # raw 打码：完整 token 不出现，末 4 位保留
    raw = c.get(f"/api/v1/configs/{data['configId']}/versions/1/raw/").json()["data"]
    assert "super-secret-token-value" not in raw["text"]
    assert "••••alue" in raw["text"] and raw["masked"] is True

    # 隧道已重建且全名正确
    st = c.get(f"/api/v1/instances/{data['instanceId']}/status/").json()["data"]
    names = {t["fullName"] for t in st["tunnels"]}
    assert names == {"fm_demo.nas-web", "fm_demo.nas-ssh"}
    web = [t for t in st["tunnels"] if t["name"] == "nas-web"][0]
    assert web["remote"] == "http://nas.example.com"   # type=http


def test_derived_only_local_keys(db):
    c = auth_client()
    cap = parse(c, "demo.toml", TOML)
    created = c.post("/api/v1/configs/", {"staged": cap.json()["data"]["staged"],
                                          "name": "demo2", "runMode": "enhanced", "createInstance": True}, format="json").json()["data"]
    der = c.get(f"/api/v1/configs/{created['configId']}/versions/1/derived/").json()["data"]
    assert der["delCount"] == 0
    assert der["addCount"] > 0
    text = der["text"]
    assert "[webServer]" in text and "loginFailExit = false" in text
    # 服务端可见字段保持逐字符一致
    assert 'serverAddr = "node-a.example.com"' in text
    assert 'user = "fm_demo"' in text


def test_rescan_detects_drift(db, tmp_path):
    from django.conf import settings

    c = auth_client()
    cap = parse(c, "demo.toml", TOML)
    created = c.post("/api/v1/configs/", {"staged": cap.json()["data"]["staged"], "name": "demo3"}, format="json").json()["data"]
    from apps.frp.models import ConfigVersion

    v = ConfigVersion.objects.get(config_id=created["configId"])
    # 模拟库外修改
    from apps.frp.services.storage import read_original

    content = read_original(v.path) + b"\n# tampered\n"
    from apps.frp.services import storage

    from pathlib import Path

    full = Path(settings.FRPM_DATA_DIR) / v.path
    full.write_bytes(content)
    r = c.post(f"/api/v1/configs/{created['configId']}/rescan/")
    assert r.json()["data"]["drift"] is True


def test_instance_patch_stale_rev(db):
    c = auth_client()
    cap = parse(c, "demo.toml", TOML)
    created = c.post("/api/v1/configs/", {"staged": cap.json()["data"]["staged"], "name": "demo4", "createInstance": True}, format="json").json()["data"]
    iid = created["instanceId"]
    # 带正确 rev
    st = c.get(f"/api/v1/instances/{iid}/status/").json()["data"]
    inst_row = c.get("/api/v1/instances/").json()["data"][0]
    r = c.patch(f"/api/v1/instances/{iid}/", {"rev": inst_row["rev"], "note": "x"}, format="json")
    assert r.json()["code"] == 0 and r.json()["data"]["rev"] == 2
    # 再带旧 rev → 409
    r2 = c.patch(f"/api/v1/instances/{iid}/", {"rev": inst_row["rev"], "note": "y"}, format="json")
    assert r2.json()["msgCode"] == "COMMON.STALE_WRITE" and r2.status_code == 409


def test_start_returns_engine_offline(db):
    c = auth_client()
    cap = parse(c, "demo.toml", TOML)
    created = c.post("/api/v1/configs/", {"staged": cap.json()["data"]["staged"], "name": "demo5", "createInstance": True}, format="json").json()["data"]
    iid = created["instanceId"]
    r = c.post(f"/api/v1/instances/{iid}/start/")
    assert r.json()["msgCode"] == "FRP.ENGINE_OFFLINE" and r.json()["data"]["enabled"] is True
    # 期望状态已写入
    row = [x for x in c.get("/api/v1/instances/").json()["data"] if x["id"] == iid][0]
    assert row["enabled"] is True


def test_permission_forbidden_without_perm(db):
    clear_cache()
    user = setup_user(username="viewer1", role_code="R_VIEWER")
    from apps.system import services

    tokens = services.issue_tokens(user)
    c = APIClient()
    c.credentials(HTTP_AUTHORIZATION="Bearer " + tokens["token"])
    r = c.post("/api/v1/configs/parse/", {"filename": "a.toml", "content": "x = 1"}, format="json")
    assert r.json()["msgCode"] == "AUTH.NO_PERMISSION"
