"""登录互通：票据换身份 → 影子用户 → 本地角色 → JWT（docs/prism-integration.html）。"""
from django.conf import settings

from apps.common.exceptions import BizError
from apps.common.prism_auth import get_client
from apps.system.models import Role, User, UserRole


def sso_login(ticket: str, request=None) -> dict:
    """返回与本地登录同构的数据（token/refreshToken/sid/user/viaPrism）。"""
    if not settings.PRISM_SSO_ENABLED:
        raise BizError("AUTH.SSO_DISABLED", 403, {"detail": "登录互通未开启"})
    client = get_client()
    if client is None:
        raise BizError("PRISM.UNAVAILABLE", 503, {"detail": "基座 SDK 未安装或未配置（PRISM_OPEN_*）"})
    try:
        from prism_open.sso import Sso

        identity = Sso(client).exchange(ticket)
    except Exception as exc:
        raise BizError("AUTH.SSO_EXCHANGE_FAILED", 401, {"detail": str(exc)})

    base_user = identity.get("user", {}) or {}
    base_id = base_user.get("id")
    username = base_user.get("username") or f"prism_{base_id}"
    roles = base_user.get("roles", []) or []

    user = User.objects.filter(sso_user_id=base_id, del_flag=0).first() or \
        User.objects.filter(username=username, del_flag=0).first()
    if user is None:
        user = User.objects.create(
            username=username, nickname=base_user.get("nickname") or username,
            email=base_user.get("email") or "", phone=base_user.get("phone") or "",
            avatar=base_user.get("avatar") or "", status=True, sso_user_id=base_id,
            dept_id=base_user.get("deptId"), dept_name=base_user.get("deptName") or "",
        )
    else:
        # 快照更新（保留原本地口令与本地角色）
        user.sso_user_id = base_id
        for f in ("nickname", "email", "phone", "avatar", "dept_name"):
            val = base_user.get(f if f != "deptName" else "deptName")
            if val:
                setattr(user, f, val)
        user.status = True
        user.save()

    # 本地角色：基座指定的角色码存在才绑定（角色在本地管理）
    existing = set(UserRole.objects.filter(user=user).values_list("role__code", flat=True))
    for code in roles:
        if code in existing:
            continue
        role = Role.objects.filter(code=code, del_flag=0).first()
        if role:
            UserRole.objects.get_or_create(user=user, role=role)

    from apps.system import services

    data = services.issue_tokens(user, prism_sid=str(identity.get("sid") or ""))
    data.update({
        "sid": identity.get("sid"),
        "userName": user.username,
        "user": {"id": user.id, "username": user.username, "nickname": user.nickname},
        "roles": user.role_codes(),
        "perms": sorted(user.perms()),
        "viaPrism": True,
    })
    if request is not None:
        services.record_login(request, user.username, "sso", True)
    return data


# ---- Webhook：session.logout / user.changed（HMAC 验签见 views.py）----
def handle_logout(payload: dict) -> None:
    from apps.common.prism_auth import revoke_sid

    sid = str(payload.get("sid") or "")
    if sid:
        revoke_sid(sid)


def handle_user_changed(payload: dict) -> None:
    """人员变更：标记快照待刷新（M0 只做失效缓存；全量同步命令 prism_full_sync 在 SDK）。"""
    from django.core.cache import cache

    cache.set("frpmgr:prism:need_sync", payload.get("id"), 3600)
