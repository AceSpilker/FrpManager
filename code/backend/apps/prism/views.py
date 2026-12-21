"""SSO 登录接口 + Webhook 接收端（HMAC 验签、幂等）。"""
import hashlib
import hmac
import json
import logging
import time

from django.conf import settings
from django.views.decorators.csrf import csrf_exempt
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny

from apps.common.exceptions import BizError
from apps.common.responses import fail, ok
from . import services

logger = logging.getLogger("frpmgr.prism")
WEBHOOK_TOLERANCE_SECONDS = 300


@api_view(["POST"])
@permission_classes([AllowAny])
def sso_login(request):
    ticket = (request.data or {}).get("ticket", "")
    if not ticket:
        raise BizError("SYS.PARAM_INVALID", 422, {"errors": [{"field": "ticket", "msgCode": "必填"}]})
    return ok(services.sso_login(ticket, request=request))


def verify_signature(timestamp: str, body: bytes, signature: str) -> bool:
    """签名 = hex(HMAC_SHA256(app_secret, timestamp + "." + body))，容差 300 秒。"""
    if not (timestamp and signature and settings.PRISM_OPEN_APP_SECRET):
        return False
    try:
        if abs(time.time() - int(timestamp)) > WEBHOOK_TOLERANCE_SECONDS:
            return False
    except ValueError:
        return False
    expect = hmac.new(
        settings.PRISM_OPEN_APP_SECRET.encode(), f"{timestamp}.".encode() + body, hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expect, signature.lower())


@csrf_exempt
@api_view(["POST"])
@permission_classes([AllowAny])
def webhook(request):
    raw = request.body or b""
    ts = request.headers.get("X-Prism-Timestamp", "")
    sig = request.headers.get("X-Prism-Signature", "")
    event = request.headers.get("X-Prism-Event", "")
    delivery = request.headers.get("X-Prism-Delivery", "")
    if not verify_signature(ts, raw, sig):
        return fail("AUTH.SSO_WEBHOOK_BAD_SIGNATURE", 403, http=403)
    try:
        payload = json.loads(raw.decode("utf-8") or "{}")
    except Exception:
        payload = {}

    from django.core.cache import cache

    dkey = f"frpmgr:prism:delivery:{delivery or hashlib.sha1(raw).hexdigest()}"
    if cache.get(dkey):
        return ok({"duplicated": True})
    cache.set(dkey, 1, 24 * 3600)

    try:
        if event == "session.logout":
            services.handle_logout(payload)
        elif event == "user.changed":
            services.handle_user_changed(payload)
        else:
            logger.info("prism webhook ignored event=%s", event)
    except Exception:
        logger.warning("prism webhook hook failed", exc_info=True)
    return ok({})
