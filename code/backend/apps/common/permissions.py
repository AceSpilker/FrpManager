"""按权限串拦截：格式 `模块:资源:动作`，与 docs/api.html 权限串清单一一对应。"""
from rest_framework.permissions import BasePermission


class HasPerm(BasePermission):
    message = "AUTH.NO_PERMISSION"

    def __init__(self, perm: str):
        self.perm = perm

    def has_permission(self, request, view):
        user = request.user
        if user is None or not getattr(user, "is_authenticated", False):
            return False
        return user.has_perm(self.perm)

    def __call__(self):
        return self


def require(perm: str):
    """视图装饰器式用法：@require("frp:binary:manage") → permission_classes。"""
    return HasPerm(perm)
