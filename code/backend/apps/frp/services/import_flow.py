"""导入流程：解析 → 预检 → 建家族/版本/隧道/（可选实例）。"""
from __future__ import annotations

import hashlib
import json

from django.db import transaction

from apps.frp.models import Binary, Config, ConfigVersion, Instance, InstanceEvent, Node, Tunnel
from . import checks as checks_mod
from .parsers import ParsedConfig, parse_any


def mask_text(text: str, parsed: ParsedConfig) -> str:
    """token 打码：保留末 4 位（••••a9f3）。"""
    token = (parsed.tree.get("auth") or {}).get("token")
    if token and isinstance(token, str) and len(token) >= 4:
        shown = "••••" + token[-4:]
        return text.replace(token, shown)
    return text


def summary_of(parsed: ParsedConfig) -> dict:
    return {
        "format": parsed.format,
        "common": parsed.common,
        "tunnelCount": len(parsed.all_tunnels),
        "identityNames": parsed.identity_names,
        "proxies": [
            {"name": t.get("name", ""), "type": t.get("type", "tcp"),
             "local": f"{t.get('localIP', '127.0.0.1')}:{t.get('localPort', '')}",
             "remote": t.get("remotePort") or (t.get("customDomains") or [""])[0] or t.get("subdomain", "")}
            for t in parsed.all_tunnels
        ],
    }


def get_or_create_node(parsed: ParsedConfig) -> Node | None:
    host = parsed.common.get("serverAddr")
    port = parsed.common.get("serverPort")
    if not host or not port:
        return None
    node = Node.objects.filter(host=str(host), port=int(port), del_flag=0).first()
    if node is None:
        node = Node.objects.create(
            name=str(host), host=str(host), port=int(port),
            provider_type="self",
            tls_enabled=parsed.common.get("tls", False),
            protocol=parsed.common.get("protocol", "tcp"),
        )
    return node


def conflict_names_for(node: Node | None, names: list[str]) -> list[str]:
    if node is None or not names:
        return []
    qs = Tunnel.objects.filter(instance__node=node, del_flag=0, name__in=names)
    return list(qs.values_list("name", flat=True)[:20])


def import_config(*, filename: str, content: bytes, source: str = "paste",
                  name: str = "", binary_id: int | None = None,
                  run_mode: str = "enhanced", enabled: bool = False,
                  overlay: dict | None = None, create_instance: bool = True,
                  instance_name: str = "", tags: list | None = None,
                  probes: bool = True) -> dict:
    """返回 {parsed, checks, config, version, instance, node}。全部在同一事务内。"""
    text = content.decode("utf-8", errors="replace")
    parsed = parse_any(filename, text)
    if parsed.errors:
        return {"parsed": parsed, "checks": checks_mod.run_checks(parsed, probes=False),
                "config": None, "version": None, "instance": None, "node": None}

    binary = Binary.objects.filter(id=binary_id, del_flag=0).first() if binary_id else None
    node = get_or_create_node(parsed)
    conflicts = conflict_names_for(node, parsed.identity_names)
    check_items = checks_mod.run_checks(parsed, node=node, binary=binary, conflict_names=conflicts, probes=probes)
    if any(c["level"] == "fail" for c in check_items):
        return {"parsed": parsed, "checks": check_items, "config": None, "version": None,
                "instance": None, "node": node}

    with transaction.atomic():
        family_name = name or filename.rsplit(".", 1)[0]
        config = Config.objects.create(name=family_name, format=parsed.format, node=node,
                                       status="active" if create_instance else "draft")
        sha = hashlib.sha256(content).hexdigest()
        version = ConfigVersion(
            config=config, version_no=1, sha256=sha, size=len(content),
            path="", source=source, summary=json.dumps(summary_of(parsed), ensure_ascii=False),
            token_enc=(parsed.tree.get("auth") or {}).get("token", "") if parsed.common.get("hasToken") else "",
            has_token=bool(parsed.common.get("hasToken")),
        )
        version.save()
        version.path = __import__("apps.frp.services.storage", fromlist=["save_original"]).save_original(config.id, version.version_no, filename, content)
        version.save(update_fields=["path"])
        config.current_version_id = version.id
        config.save(update_fields=["current_version_id", "update_time"])

        instance = None
        if create_instance:
            inst_name = instance_name or family_name
            instance = Instance.objects.create(
                name=inst_name, config=config, config_version=version, binary=binary,
                node=node, run_mode=run_mode, enabled=enabled, state="STOPPED",
                overlay=json.dumps(overlay or {}), tags=json.dumps(tags or []),
            )
            rebuild_tunnels(instance, version, parsed)
            InstanceEvent.log(instance, kind="config", code="IMPORT",
                              message=f"导入配置 {family_name}（v1），不变量校验通过")
        return {"parsed": parsed, "checks": check_items, "config": config, "version": version,
                "instance": instance, "node": node}


def rebuild_tunnels(instance: Instance, version: ConfigVersion, parsed: ParsedConfig) -> None:
    """切换版本 / 首次导入：按版本整体重建隧道表（同一事务，保留事件史）。"""
    Tunnel.objects.filter(instance=instance).delete()
    user = parsed.common.get("user", "")
    host = parsed.common.get("serverAddr", "")
    for t in parsed.all_tunnels:
        name = t.get("name", "")
        kind = "visitor" if t in parsed.visitors else "proxy"
        domains = t.get("customDomains") or []
        remote = ""
        if t.get("remotePort"):
            remote = f"{host}:{t['remotePort']}"
        elif domains:
            scheme = "https" if t.get("type") == "https" else "http"
            remote = f"{scheme}://{domains[0]}"
        elif t.get("subdomain"):
            remote = t["subdomain"]
        Tunnel.objects.create(
            instance=instance, config_version=version, name=name,
            full_name=f"{user}.{name}" if user else name, kind=kind,
            type=t.get("type", "tcp"), local_ip=str(t.get("localIP", "127.0.0.1")),
            local_port=t.get("localPort"), remote_port=t.get("remotePort"),
            custom_domains=json.dumps(domains), subdomain=t.get("subdomain", ""),
            plugin_type=str(t.get("plugin") or ""),
            enabled_in_config=t.get("enable", True) is not False,
            remote_addr=remote,
        )
