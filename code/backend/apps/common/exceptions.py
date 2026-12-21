"""异常 → 统一响应体。业务侧抛 BizError 即可；DRF/HTTP 异常映射为约定的 msgCode。"""
from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.http import Http404
from rest_framework import exceptions as drf_exc
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

# HTTP 状态 → (code, msgCode)
_MAP = {
    404: (404, "COMMON.NOT_FOUND"),
    429: (429, "COMMON.RATE_LIMITED"),
    403: (403, "AUTH.NO_PERMISSION"),
    405: (405, "COMMON.METHOD_NOT_ALLOWED"),
}


class BizError(Exception):
    """业务错误：handler 按 (msg_code, code) 输出；data 可带结构化信息。"""

    def __init__(self, msg_code: str, code: int, data=None, http: int = 200):
        super().__init__(msg_code)
        self.msg_code, self.code, self.data, self.http = msg_code, code, data, http


def envelope_exception_handler(exc, context):
    if isinstance(exc, BizError):
        return Response({"code": exc.code, "msgCode": exc.msg_code, "data": exc.data}, status=exc.http)
    if isinstance(exc, Http404):
        return Response({"code": 404, "msgCode": "COMMON.NOT_FOUND", "data": None}, status=404)
    if isinstance(exc, (DjangoPermissionDenied, drf_exc.PermissionDenied)):
        return Response({"code": 403, "msgCode": "AUTH.NO_PERMISSION", "data": None}, status=403)
    if isinstance(exc, drf_exc.NotAuthenticated):
        return Response({"code": 401, "msgCode": "AUTH.TOKEN_EXPIRED", "data": None}, status=401)
    if isinstance(exc, drf_exc.AuthenticationFailed):
        return Response({"code": 401, "msgCode": "AUTH.TOKEN_EXPIRED", "data": None}, status=401)
    if isinstance(exc, drf_exc.ValidationError):
        errors = []
        detail = exc.detail
        items = detail.items() if isinstance(detail, dict) else enumerate(detail)
        for field, msgs in items:
            msgs = msgs if isinstance(msgs, list) else [msgs]
            errors += [{"field": field, "msgCode": str(m)} for m in msgs]
        return Response({"code": 422, "msgCode": "SYS.PARAM_INVALID", "data": {"errors": errors}}, status=200)
    if isinstance(exc, drf_exc.Throttled):
        return Response({"code": 429, "msgCode": "COMMON.RATE_LIMITED", "data": None}, status=429)
    if isinstance(exc, drf_exc.MethodNotAllowed):
        return Response({"code": 405, "msgCode": "COMMON.METHOD_NOT_ALLOWED", "data": None}, status=405)
    if isinstance(exc, drf_exc.APIException):
        code = exc.status_code
        default = (code, f"COMMON.HTTP_{code}")
        c, mc = _MAP.get(code, default)
        return Response({"code": c, "msgCode": mc, "data": None}, status=code)
    resp = drf_exception_handler(exc, context)
    if resp is not None:
        return resp
    raise exc
