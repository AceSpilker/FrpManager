"""健康探针（docs/api.html）：/healthz/ 存活、/readyz/ 就绪（DB、缓存、engine 心跳）。"""
from django.db import connection

from .responses import json_fail, json_ok


def healthz(request):
    return json_ok({"service": "frpmanager", "status": "alive"})


def readyz(request):
    checks = {}
    try:
        with connection.cursor() as cur:
            cur.execute("SELECT 1")
        checks["db"] = "ok"
    except Exception as exc:
        checks["db"] = f"fail: {exc}"
    from django.core.cache import cache

    try:
        cache.set("frpmgr:readyz", "1", 5)
        checks["cache"] = "ok" if cache.get("frpmgr:readyz") == "1" else "fail"
    except Exception as exc:
        checks["cache"] = f"fail: {exc}"
    from django.core.cache import cache as c2

    if c2.get("frpmgr:engine:hb"):
        checks["engine"] = "ok"
    else:
        try:
            from apps.frp.models import EngineHeartbeat

            checks["engine"] = "ok" if EngineHeartbeat.alive_within(10) else "offline"
        except Exception:
            checks["engine"] = "unknown"
    if all(v == "ok" for v in checks.values()):
        return json_ok(checks)
    return json_fail("COMMON.NOT_READY", 503, checks, http=503)
