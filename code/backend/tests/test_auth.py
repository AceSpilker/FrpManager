"""本地登录闭环：验证码 → 登录 → userinfo → 刷新 → 登出黑名单。"""
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.system import services
from apps.system.services import gen_captcha
from tests.base import clear_cache, setup_user


def login(client, username, password):
    cap = gen_captcha()
    # 直接从缓存里还原明文不可行（存的是哈希），改走服务层预置：重新生成并塞明文
    import hashlib

    code = "ABCD"
    from django.conf import settings

    cache.set(f"frpmgr:captcha:{cap['key']}", hashlib.sha256(code.encode()).hexdigest(), 300)
    return client.post("/api/v1/auth/login/", {
        "userName": username, "password": password,
        "captchaKey": cap["key"], "captchaCode": code,
    }, format="json")


def test_login_ok_and_userinfo(db):
    clear_cache()
    setup_user()
    c = APIClient()
    resp = login(c, "ops1", "Test-1234")
    assert resp.status_code == 200 and resp.json()["code"] == 0
    data = resp.json()["data"]
    assert data["token"] and data["refreshToken"] and data["viaPrism"] is False

    c.credentials(HTTP_AUTHORIZATION="Bearer " + data["token"])
    info = c.get("/api/v1/auth/userinfo/")
    assert info.json()["code"] == 0
    assert info.json()["data"]["userName"] == "ops1"
    assert "frp:instance:list" in info.json()["data"]["perms"]


def test_login_bad_captcha_and_wrong_password(db):
    clear_cache()
    setup_user()
    c = APIClient()
    cap = gen_captcha()
    r = c.post("/api/v1/auth/login/", {
        "userName": "ops1", "password": "Test-1234",
        "captchaKey": cap["key"], "captchaCode": "WRONG",
    }, format="json")
    assert r.json()["msgCode"] == "AUTH.CAPTCHA_INVALID"

    r = login(c, "ops1", "bad-pass")
    assert r.json()["msgCode"] == "AUTH.LOGIN_FAILED"


def test_login_lock_after_max_fails(db):
    clear_cache()
    setup_user()
    c = APIClient()
    for _ in range(5):
        r = login(c, "ops1", "nope")
    assert r.json()["msgCode"] == "AUTH.LOGIN_LOCKED"
    # 锁定后即使密码正确也拒绝
    r = login(c, "ops1", "Test-1234")
    assert r.json()["msgCode"] == "AUTH.LOGIN_LOCKED"


def test_refresh_and_logout(db):
    clear_cache()
    setup_user()
    c = APIClient()
    data = login(c, "ops1", "Test-1234").json()["data"]
    r = c.post("/api/v1/auth/refresh/", {"refreshToken": data["refreshToken"]}, format="json")
    assert r.json()["code"] == 0
    c.credentials(HTTP_AUTHORIZATION="Bearer " + data["token"])
    out = c.post("/api/v1/auth/logout/", {"refreshToken": data["refreshToken"]}, format="json")
    assert out.json()["data"]["refreshInvalid"] is True
    r2 = c.post("/api/v1/auth/refresh/", {"refreshToken": data["refreshToken"]}, format="json")
    assert r2.json()["msgCode"] == "AUTH.TOKEN_EXPIRED"


def test_menus_filtered_by_role(db):
    clear_cache()
    setup_user(role_code="R_VIEWER")
    c = APIClient()
    data = login(c, "ops1", "Test-1234").json()["data"]
    c.credentials(HTTP_AUTHORIZATION="Bearer " + data["token"])
    tree = c.get("/api/v1/auth/menus/").json()["data"]
    keys = [it["key"] for g in tree for it in g["items"]]
    # 只读角色：能看实例（list），进不了「导入配置」与「frpc 程序」
    assert "instances" in keys and "import" not in keys and "binaries" not in keys
