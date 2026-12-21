"""认证与会话（docs/api.html · 认证与会话表）。"""
import secrets

from django.conf import settings
from django.contrib.auth import authenticate
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated

from apps.common.exceptions import BizError
from apps.common.responses import ok
from apps.common.middleware import mask_params
from . import services
from .models import User
from .permissions import MENU_TREE
from .serializers import LoginSerializer, RefreshSerializer


def _auth_codes() -> dict:
    return {"AUTH": {"LOGIN_FAILED": 401, "LOGIN_LOCKED": 401}}


@api_view(["GET"])
@permission_classes([AllowAny])
def captcha(request):
    return ok(services.gen_captcha())


@api_view(["POST"])
@permission_classes([AllowAny])
def login(request):
    ser = LoginSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    v = ser.validated_data
    username, password = v["userName"], v["password"]

    if services.is_locked(username):
        services.record_login(request, username, "local", False, "AUTH.LOGIN_LOCKED")
        raise BizError("AUTH.LOGIN_LOCKED", 401, {"detail": f"失败次数过多，{settings.LOGIN_LOCK_MINUTES} 分钟后再试"})

    if not services.check_captcha(v["captchaKey"], v["captchaCode"]):
        services.record_login(request, username, "local", False, "AUTH.CAPTCHA_INVALID")
        raise BizError("AUTH.CAPTCHA_INVALID", 401, {"detail": "验证码错误或已过期"})

    user = authenticate(request, username=username, password=password)
    if user is None or not user.is_active:
        locked_now = services.register_login_failure(username)
        services.record_login(request, username, "local", False, "AUTH.LOGIN_FAILED")
        detail = "账号或密码错误"
        if locked_now:
            detail = f"连续失败 {settings.LOGIN_MAX_FAILS} 次，账号已锁定 {settings.LOGIN_LOCK_MINUTES} 分钟"
        raise BizError("AUTH.LOGIN_FAILED", 401, {"detail": detail, "locked": locked_now})

    services.record_login(request, username, "local", True)
    user.last_login_time = timezone.now()
    user.last_login_ip = services.client_ip(request)
    user.save(update_fields=["last_login_time", "last_login_ip"])
    data = services.issue_tokens(user)
    data.update({
        "userName": user.username,
        "viaPrism": False,
        "roles": user.role_codes(),
        "perms": sorted(user.perms()),
    })
    return ok(data)


@api_view(["POST"])
@permission_classes([AllowAny])
def refresh(request):
    ser = RefreshSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    from rest_framework_simplejwt.tokens import RefreshToken

    try:
        token = RefreshToken(ser.validated_data["refreshToken"])
    except Exception:
        raise BizError("AUTH.TOKEN_EXPIRED", 401, {"detail": "刷新令牌无效或已过期"})
    if services.token_blacklisted(token.get("jti", "")):
        raise BizError("AUTH.TOKEN_EXPIRED", 401, {"detail": "刷新令牌已注销"})
    sid = token.payload.get("prism_sid")
    if sid:
        from apps.common.prism_auth import check_sid

        if check_sid(sid) is False:
            raise BizError("AUTH.TOKEN_EXPIRED", 401, {"detail": "会话已被基座结束"})
    user = User.objects.filter(id=token.get("user_id"), status=True, del_flag=0).first()
    if user is None:
        raise BizError("AUTH.TOKEN_EXPIRED", 401)
    return ok(services.issue_tokens(user, prism_sid=sid))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout(request):
    refresh_token = (request.data or {}).get("refreshToken", "")
    jti_blacklisted = services.blacklist_token(refresh_token)
    sid = getattr(request.auth, "payload", {}).get("prism_sid") if request.auth else None
    ended = False
    if sid:
        from apps.common.prism_auth import get_client

        client = get_client()
        if client is not None:
            try:
                from prism_open.sso import Sso

                Sso(client).end(sid)
                ended = True
            except Exception:
                ended = False
    return ok({"refreshInvalid": jti_blacklisted, "prismSessionEnded": ended})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def userinfo(request):
    user = request.user
    return ok({
        "id": user.id,
        "userName": user.username,
        "nickname": user.nickname,
        "avatar": user.avatar,
        "deptName": user.dept_name,
        "isSuperuser": user.is_superuser,
        "roles": user.role_codes(),
        "perms": sorted(user.perms()),
        "viaPrism": bool(user.sso_user_id),
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def menus(request):
    """按权限裁剪菜单树（前端静态路由，后端只做裁剪）。"""
    perms = request.user.perms()
    tree = []
    for group in MENU_TREE:
        items = [it for it in group["items"] if not it["perm"] or "*" in perms or it["perm"] in perms]
        if items:
            tree.append({"label": group["label"], "items": items})
    return ok(tree)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def ws_ticket(request):
    """换一次性 WebSocket 票据（30 秒）。WS 通道 M2 接入，票据机制先行。"""
    from django.core.cache import cache

    ticket = secrets.token_hex(16)
    cache.set(f"frpmgr:ws:ticket:{ticket}", request.user.id, 30)
    return ok({"ticket": ticket, "ttl": 30})
