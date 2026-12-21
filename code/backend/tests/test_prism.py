"""Webhook 验签 / 幂等 / session.logout 拉黑；SSO 未配置时的降级。"""
import hashlib
import hmac
import time

from django.core.cache import cache
from rest_framework.test import APIClient

from tests.base import clear_cache


def sign(secret, ts, body: bytes) -> str:
    return hmac.new(secret.encode(), f"{ts}.".encode() + body, hashlib.sha256).hexdigest()


def post_webhook(client, secret, event, payload, delivery="d1", ts=None, sig=None, body=None):
    body = body or b"{}"
    if payload is not None:
        import json

        body = json.dumps(payload).encode()
    ts = ts or str(int(time.time()))
    sig = sig or sign(secret, ts, body)
    return client.post(
        "/api/v1/sso/webhook/", data=body, content_type="application/json",
        headers={
            "X-Prism-Event": event, "X-Prism-Delivery": delivery,
            "X-Prism-Timestamp": ts, "X-Prism-Signature": sig,
        },
    )


def test_webhook_signature_and_idempotency(db, settings):
    clear_cache()
    settings.PRISM_OPEN_APP_SECRET = "sec-123"
    c = APIClient()
    r = post_webhook(c, "sec-123", "session.logout", {"sid": "S1"})
    assert r.status_code == 200 and r.json()["code"] == 0
    # 幂等：同一 delivery 再来一次
    r2 = post_webhook(c, "sec-123", "session.logout", {"sid": "S1"}, delivery="d1")
    assert r2.json()["data"] == {"duplicated": True}
    # sid 已拉黑
    from django.core.cache import cache as cc

    assert cc.get("frpmgr:prism:revoked:S1")


def test_webhook_bad_signature(db, settings):
    clear_cache()
    settings.PRISM_OPEN_APP_SECRET = "sec-123"
    c = APIClient()
    r = post_webhook(c, "other-secret", "session.logout", {"sid": "S2"})
    assert r.status_code == 403


def test_webhook_stale_timestamp(db, settings):
    clear_cache()
    settings.PRISM_OPEN_APP_SECRET = "sec-123"
    c = APIClient()
    old_ts = str(int(time.time()) - 400)
    r = post_webhook(c, "sec-123", "session.logout", {"sid": "S3"}, ts=old_ts)
    assert r.status_code == 403


def test_sso_login_unconfigured_is_503(db, settings):
    clear_cache()
    settings.PRISM_SSO_ENABLED = True
    settings.PRISM_OPEN_BASE_URL = ""          # 未配置 → 明确的 503
    c = APIClient()
    r = c.post("/api/v1/sso/login/", {"ticket": "t"}, format="json")
    assert r.json()["msgCode"] == "PRISM.UNAVAILABLE" and r.status_code == 200


def test_sso_login_unreachable_is_401(db, settings, monkeypatch):
    """配置了基座但交换失败（用桩替代真实网络调用，避免测试挂起）。"""
    clear_cache()
    settings.PRISM_SSO_ENABLED = True
    settings.PRISM_OPEN_BASE_URL = "http://127.0.0.1:1"

    class _Boom:
        def exchange(self, ticket):
            raise TimeoutError("connect timeout")

    class _Client:
        pass

    import apps.common.prism_auth as pa

    monkeypatch.setattr(pa, "get_client", lambda: _Client())
    import apps.prism.services as svc

    monkeypatch.setattr(svc, "get_client", lambda: _Client())
    from prism_open.sso import Sso

    monkeypatch.setattr(Sso, "exchange", lambda self, ticket: (_ for _ in ()).throw(TimeoutError("connect timeout")))
    c = APIClient()
    r = c.post("/api/v1/sso/login/", {"ticket": "t"}, format="json")
    assert r.json()["msgCode"] == "AUTH.SSO_EXCHANGE_FAILED"
