"""trace_id 贯穿 + 操作审计中间件（docs/api.html · 通用约定 / docs/prism-integration.html）。"""
import json
import logging
import secrets
import threading
import time

logger = logging.getLogger("frpmgr.audit")

_local = threading.local()

SENSITIVE_KEYS = {"password", "passwd", "secret", "token", "app_secret", "api_key", "captcha"}


def mask_params(value, depth: int = 0):
    """参数打码：命中敏感键的值替换为 ***（docs/security.html）。"""
    if depth > 4:
        return "…"
    if isinstance(value, dict):
        return {k: ("***" if str(k).lower() in SENSITIVE_KEYS else mask_params(v, depth + 1)) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [mask_params(v, depth + 1) for v in value]
    return value


class TraceMiddleware:
    """X-Trace-Id（16 位十六进制）贯穿：请求对象、响应头、日志过滤器。"""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        tid = request.headers.get("X-Trace-Id") or secrets.token_hex(8)
        request.trace_id = tid
        response = self.get_response(request)
        response["X-Trace-Id"] = tid
        return response


def set_trace_id(tid: str) -> None:
    """TraceMiddleware 写入，TraceLogFilter 读取（同线程）。"""
    _local.trace_id = tid


class TraceLogFilter(logging.Filter):
    def filter(self, record):
        record.trace_id = getattr(_local, "trace_id", "-")
        return True


class OperationLogMiddleware:
    """写操作审计：本地写 fm_operation_log + 尽力回传基座（docs/prism-integration.html）。

    注意：不用 SDK 的 PrismLogMiddleware（0.1.0 未实现，见基座接入 · 已知差异），自写并显式调用 shipper。
    """

    AUDITED_METHODS = ("POST", "PUT", "PATCH", "DELETE")

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.method not in self.AUDITED_METHODS:
            return self.get_response(request)
        from apps.common.prism_auth import get_shipper

        set_trace_id(request.trace_id)
        start = time.monotonic()
        payload = self._safe_body(request)
        response = self.get_response(request)
        cost_ms = int((time.monotonic() - start) * 1000)
        try:
            user = getattr(request, "user", None)
            op_user = user if getattr(user, "is_authenticated", False) else None
            code = getattr(response, "data", {}).get("code") if hasattr(response, "data") else None
            entry = {
                "user": op_user, "method": request.method, "path": request.path,
                "ok": code == 0, "code": code if code is not None else response.status_code,
                "msg_code": (getattr(response, "data", {}) or {}).get("msgCode", "") if hasattr(response, "data") else "",
                "params": mask_params(payload), "ip": self._client_ip(request),
                "cost_ms": cost_ms, "trace_id": getattr(request, "trace_id", "-"),
            }
            from apps.system.models import OperationLog

            OperationLog.record(**entry)
            shipper = get_shipper()
            if shipper is not None:
                # 回传是尽力而为：放后台线程，基座不可达时不拖慢响应
                import threading

                threading.Thread(
                    target=lambda: shipper.operation(
                        action=self._action(request.path), ok=entry["ok"], module="frp",
                        target=request.path, username=getattr(op_user, "username", "") or "anonymous",
                        ip=entry["ip"], trace_id=entry["trace_id"], cost_ms=cost_ms,
                    ), daemon=True,
                ).start()
        except Exception:  # 审计失败不影响主流程
            logger.warning("operation log failed", exc_info=True)
        return response

    def _safe_body(self, request):
        try:
            body = json.loads(request.body.decode("utf-8") or "{}")
            return body if isinstance(body, dict) else {"raw": str(body)[:200]}
        except Exception:
            return {}

    def _client_ip(self, request):
        fwd = request.META.get("HTTP_X_FORWARDED_FOR", "")
        return (fwd.split(",")[0] if fwd else request.META.get("REMOTE_ADDR", "")).strip()

    def _action(self, path: str) -> str:
        # /api/v1/instances/3/start/ → instance.start（M1 起由视图显式登记，这里先按路径推导）
        parts = [p for p in path.strip("/").split("/") if p and not p.isdigit()]
        return ".".join(parts[2:4]) if len(parts) >= 4 else path
