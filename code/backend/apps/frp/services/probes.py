"""周期探测：节点 TCP（带延迟采样）+ 隧道本地端口。由 engine 主循环每 30 秒调用。"""
from __future__ import annotations

import json
import socket
import time

from django.utils import timezone

from apps.frp.models import Instance, Node, NodeProbeLog, Tunnel


def tcp_open(host: str, port: int, timeout: float = 2.5) -> tuple[bool, int | None]:
    start = time.monotonic()
    try:
        with socket.create_connection((host, int(port)), timeout=timeout):
            return True, int((time.monotonic() - start) * 1000)
    except (OSError, ValueError):
        return False, None


def probe_nodes() -> None:
    from apps.frp.models import AlertRule

    for n in Node.objects.filter(del_flag=0):
        ok, ms = tcp_open(n.host, n.port)
        n.status = "reachable" if ok else "unreachable"
        n.latency_ms = ms if ok else -1
        n.last_probe_at = timezone.now()
        n.save(update_fields=["status", "latency_ms", "last_probe_at", "update_time"])
        NodeProbeLog.objects.create(node=n, ok=ok, latency_ms=ms if ok else None)


def probe_local_ports() -> None:
    """对运行中实例的隧道探测本地端口 → fm_tunnel.health（不改变隧道状态本身）。"""
    for i in Instance.objects.filter(del_flag=0, state__in=("RUNNING", "RECONNECTING", "STARTING")):
        for t in Tunnel.objects.filter(instance=i, del_flag=0, local_port__isnull=False):
            from apps.frp.services.checks import tcp_open

            ok = tcp_open(t.local_ip or "127.0.0.1", t.local_port, timeout=1.0)
            t.health = json.dumps({"localPortOpen": ok, "checkedAt": timezone.now().strftime("%Y-%m-%d %H:%M:%S")})
            t.save(update_fields=["health", "update_time"])
