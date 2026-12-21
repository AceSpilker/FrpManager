"""测试公共设施：建用户 / 角色、取验证码、带响应体解包。"""
from django.core.cache import cache

from apps.system.models import Role, User, UserRole


def setup_user(username="ops1", password="Test-1234", superuser=False, role_code="R_OPS"):
    user = User(username=username, nickname=username, status=True, is_superuser=superuser)
    user.set_password(password)
    user.save()
    if role_code and not superuser:
        role = Role.objects.filter(code=role_code).first()
        if role is None:   # 测试库未跑 init_data 时按内置矩阵补建
            from apps.system.permissions import BUILTIN_ROLES

            import json

            meta = next(m for m in BUILTIN_ROLES if m[0] == role_code)
            role = Role.objects.create(code=meta[0], name=meta[1], perms=json.dumps(meta[3]))
        UserRole.objects.create(user=user, role=role)
    return user


def clear_cache() -> None:
    cache.clear()
