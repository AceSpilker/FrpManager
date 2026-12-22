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


def merge_health(t: Tunnel, **kv) -> None:
    """fm_tunnel.health 为多来源共享（本地探测/节点探测/公网探测），按键合并而不是整包覆盖。"""
    try:
        data = json.loads(t.health) if t.health else {}
    except Exception:
        data = {}
    data.update(kv)
    t.health = json.dumps(data, ensure_ascii=False)
    t.save(update_fields=["health", "update_time"])


def probe_nodes() -> None:
    from apps.frp.models import AlertRule

    for n in Node.objects.filter(del_flag=0):
        ok, ms = tcp_open(n.host, n.port)
        n.status = "reachable" if ok else "unreachable"
        n.latency_ms = ms if ok else -1
        n.last_probe_at = timezone.now()
        n.save(update_fields=["status", "latency_ms", "last_probe_at", "update_time"])
        NodeProbeLog.objects.create(node=n, ok=ok, latency_ms=ms if ok else None)


def probe_public_endpoints() -> None:
    """公网入口探测 → health.publicOk：http(s) 隧道 GET 域名（任意响应即可达）；tcp/udp 测 serverAddr:remotePort。"""
    import urllib.error
    import urllib.request

    for t in Tunnel.objects.filter(del_flag=0, enabled_in_config=True, kind="proxy"):
        ok = None
        try:
            if t.type in ("http", "https") and t.domains_list:
                domain = t.domains_list[0]
                try:
                    infos = socket.getaddrinfo(domain, None)
                    ip = infos[0][4][0]
                    import ipaddress as _ip

                    if _ip.ip_address(ip).is_private or _ip.ip_address(ip).is_loopback:
                        ok = False          # 域名解析到私网/回环：公网入口不可能从外网可达
                    else:
                        req = urllib.request.Request(f"{t.type}://{domain}", headers={"User-Agent": "FrpManager/0.1"})
                        urllib.request.urlopen(req, timeout=4)
                        ok = True
                except urllib.error.HTTPError:
                    ok = True          # 任意 HTTP 响应即可达（4xx/5xx 也算通）
                except OSError:
                    ok = False
            elif t.remote_port and t.instance and t.instance.node:
                ok, _ = tcp_open(t.instance.node.host, t.remote_port, timeout=2)
        except Exception:
            ok = False
        if ok is not None:
            merge_health(t, publicOk=ok, publicCheckedAt=timezone.now().strftime("%Y-%m-%d %H:%M:%S"))


def probe_local_ports() -> None:
    """对运行中实例的隧道探测本地端口 → fm_tunnel.health（不改变隧道状态本身）。"""
    for i in Instance.objects.filter(del_flag=0, state__in=("RUNNING", "RECONNECTING", "STARTING")):
        for t in Tunnel.objects.filter(instance=i, del_flag=0, local_port__isnull=False):
            ok, _ = tcp_open(t.local_ip or "127.0.0.1", t.local_port, timeout=1.0)
            merge_health(t, localPortOpen=ok, checkedAt=timezone.now().strftime("%Y-%m-%d %H:%M:%S"))
