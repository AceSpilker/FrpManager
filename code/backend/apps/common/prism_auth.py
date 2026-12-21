"""基座会话校验 + SDK 适配层。

- PrismSidAuthentication：JWT 通过后，载荷带 prism_sid 的调用 SDK Sso.check（缓存 60 秒）；
  明确 invalid → 401；基座不可达（网络类错误）→ 放行（docs/prism-integration.html · 基座不可用的影响）。
- PrismSidCheckMiddleware：预留整站级校验入口（当前逻辑都在认证类里，中间件保位）。
- get_client()/get_shipper()：SDK 未安装或未配置时返回 None，调用方自行降级。
"""
import logging

from rest_framework_simplejwt.authentication import JWTAuthentication

logger = logging.getLogger("frpmgr.prism")


def sdk_available() -> bool:
    try:
        import prism_open  # noqa: F401

        return True
    except ImportError:
        return False


def get_client():
    if not (sdk_available() and _configured()):
        return None
    from prism_open.client import PrismOpenClient
    from prism_open.config import PrismConfig

    return PrismOpenClient(PrismConfig.load())


def get_shipper():
    client = get_client()
    if client is None:
        return None
    from prism_open.shipper import LogShipper

    return LogShipper(client)


def _configured() -> bool:
    from django.conf import settings

    return bool(settings.PRISM_OPEN_BASE_URL and settings.PRISM_OPEN_APP_KEY)


def sid_revoked(sid: str) -> bool:
    from django.core.cache import cache

    return bool(cache.get(f"frpmgr:prism:revoked:{sid}"))


def revoke_sid(sid: str) -> None:
    """Webhook session.logout → 拉黑 24 小时（与 docs/database.html Redis 键一致）。"""
    from django.core.cache import cache

    cache.set(f"frpmgr:prism:revoked:{sid}", 1, 24 * 3600)
    cache.delete(f"frpmgr:prism:sid:{sid}")


def check_sid(sid: str) -> bool:
    """会话校验，缓存 60 秒。返回 False = 明确无效；None = 基座不可达（放行）。"""
    from django.core.cache import cache

    key = f"frpmgr:prism:sid:{sid}"
    cached = cache.get(key)
    if cached is not None:
        return cached == "ok"
    client = get_client()
    if client is None:
        return None
    try:
        from prism_open.sso import Sso

        info = Sso(client).check(sid)
    except Exception as exc:  # 网络/超时类错误 → 放行
        logger.warning("prism session check unreachable: %s", exc)
        return None
    active = bool(info.get("active", True))
    cache.set(key, "ok" if active else "bad", 60)
    return active


class PrismSidAuthentication(JWTAuthentication):
    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None:
            return None
        user, token = result
        sid = token.payload.get("prism_sid")
        if not sid:
            return user, token
        if sid_revoked(sid):
            from rest_framework import exceptions

            raise exceptions.AuthenticationFailed("session revoked")
        state = check_sid(sid)
        if state is False:
            from rest_framework import exceptions

            raise exceptions.AuthenticationFailed("session ended")
        return user, token


class PrismSidCheckMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        return self.get_response(request)
