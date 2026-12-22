"""frp 业务域 API（M1 子集，路由见 docs/api.html）。"""
import base64
import json
from pathlib import Path

from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated

from apps.common.exceptions import BizError
from apps.common.permissions import HasPerm
from apps.common.responses import ok
from django.conf import settings as dj_settings
from django.db import transaction

from .models import (AlertEvent, AlertRule, Binary, Config, ConfigVersion, EngineHeartbeat,
                     Instance, InstanceEvent, Node, NodeProbeLog, Tunnel)
from .services import derived as derived_mod
from .services import fetch as fetch_mod
from .services import parsers as parsers_mod
from .services import storage as storage_mod
from .models import Node, Tunnel
from .services import checks as checks_mod
from .services.import_flow import import_config, mask_text, rebuild_tunnels, summary_of


def settings_data_dir():
    from pathlib import Path

    return Path(dj_settings.FRPM_DATA_DIR).resolve()   # 统一绝对路径，保证 relative_to 成立


# ---------- helpers ----------
def _body(request):
    return request.data if isinstance(request.data, dict) else {}


def _mask_or_reveal(version: ConfigVersion, reveal: bool) -> tuple[str, bool]:
    content = storage_mod.read_original(version.path)
    text = content.decode("utf-8", errors="replace")
    if reveal:
        from apps.system.models import OperationLog

        OperationLog.record(user=None, method="GET", path=f"/configs/{version.config_id}/versions/{version.version_no}/raw/",
                            ok=True, code=0, params={"reveal": True, "version": version.id}, target=f"cfg:{version.config_id} v{version.version_no}")
        return text, False
    parsed = parsers_mod.parse_any(f"x.{version.config.format}", text)
    return mask_text(text, parsed), True


# ---------- 配置：解析 / 导入 ----------
@api_view(["POST"])
@permission_classes([HasPerm("frp:config:import")])
def parse(request):
    body = _body(request)
    filename = body.get("filename") or "config.toml"
    if request.FILES.get("file"):
        up = request.FILES["file"]
        filename = up.name or filename
        content = up.read()
    elif body.get("contentBase64"):
        try:
            content = base64.b64decode(body["contentBase64"])
        except Exception:
            raise BizError("SYS.PARAM_INVALID", 422, {"errors": [{"field": "contentBase64", "msgCode": "base64 不合法"}]})
    elif "content" in body:
        content = str(body["content"]).encode("utf-8")
    elif body.get("url"):
        try:
            content = fetch_mod.fetch_url(str(body["url"]))
        except fetch_mod.FetchError as exc:
            raise BizError("FRP.UPLOAD_INVALID", 4110, {"detail": str(exc)})
        filename = (body.get("filename") or url_filename(str(body["url"])) or "config.toml")
    else:
        raise BizError("SYS.PARAM_INVALID", 422, {"errors": [{"field": "file|content|url", "msgCode": "必填"}]})

    if len(content) > 2 * 1024 * 1024:
        raise BizError("FRP.UPLOAD_INVALID", 4110, {"detail": "内容超过 2MB 上限"})

    # 解析预检不写库（家族 / 版本在确认导入时才落库）
    text = content.decode("utf-8", errors="replace")
    parsed = parsers_mod.parse_any(filename, text)
    probes = bool(body.get("probes", True))
    if parsed.errors:
        return ok({"checks": checks_mod.run_checks(parsed, probes=False), "parsed": None})
    node = None
    host, port = parsed.common.get("serverAddr"), parsed.common.get("serverPort")
    if host and port:
        node = Node.objects.filter(host=str(host), port=int(port), del_flag=0).first()
    conflicts = []
    if node and parsed.identity_names:
        conflicts = list(Tunnel.objects.filter(instance__node=node, del_flag=0,
                                               name__in=parsed.identity_names).values_list("name", flat=True)[:20])
    check_items = checks_mod.run_checks(parsed, node=node, binary=None, conflict_names=conflicts, probes=probes)
    from apps.frp.services.import_flow import summary_of

    return ok({
        "checks": check_items,
        "format": parsed.format,
        "common": parsed.common,
        "tunnels": [{"kind": "proxy" if t in parsed.proxies else "visitor",
                     "name": t.get("name", ""),
                     "fullName": (f"{parsed.common.get('user')}." if parsed.common.get("user") else "") + t.get("name", ""),
                     "type": t.get("type", "tcp"),
                     "local": f"{t.get('localIP', '127.0.0.1')}:{t.get('localPort', '')}",
                     "remote": t.get("remotePort") or ((t.get("customDomains") or [""])[0] or t.get("subdomain", ""))}
                    for t in parsed.all_tunnels],
        "identityNames": parsed.identity_names,
        "summary": summary_of(parsed),
        "staged": {"filename": filename, "contentBase64": base64.b64encode(content).decode()},
    })


def url_filename(url: str) -> str:
    from urllib.parse import urlsplit

    tail = urlsplit(url).path.rsplit("/", 1)[-1]
    return tail if "." in tail else ""


def _create_config_impl(request):
    body = _body(request)
    staged = body.get("staged") or {}
    filename = body.get("filename") or staged.get("filename") or "config.toml"
    content_b64 = staged.get("contentBase64") or body.get("contentBase64")
    if not content_b64:
        raise BizError("SYS.PARAM_INVALID", 422, {"errors": [{"field": "staged.contentBase64", "msgCode": "请先完成解析预检"}]})
    try:
        content = base64.b64decode(content_b64)
    except Exception:
        raise BizError("SYS.PARAM_INVALID", 422, {"errors": [{"field": "contentBase64", "msgCode": "base64 不合法"}]})
    result = import_config(
        filename=filename, content=content,
        source=str(body.get("source", "paste")),
        name=str(body.get("name") or ""),
        binary_id=body.get("binaryId") or body.get("binary_id"),
        run_mode=str(body.get("runMode", body.get("run_mode", "enhanced"))),
        enabled=bool(body.get("enabled", body.get("enabled_", False))),
        overlay=body.get("overlay") or {},
        create_instance=bool(body.get("createInstance", True)),
        instance_name=str(body.get("instanceName", "")),
        tags=body.get("tags") or [],
        probes=False,   # 解析阶段已探测过；建库不重复探测
    )
    if result["config"] is None:
        raise BizError("FRP.CONFIG_INVALID", 4102, {"checks": result["checks"]})
    return ok({
        "configId": result["config"].id,
        "versionNo": result["version"].version_no,
        "instanceId": result["instance"].id if result["instance"] else None,
        "checks": result["checks"],
    })


@api_view(["POST"])
@permission_classes([HasPerm("frp:config:import")])
def create_config(request):
    return _create_config_impl(request)


@api_view(["GET", "POST"])
@permission_classes([HasPerm("frp:config:list")])
def config_list(request):
    if request.method == "POST":
        return _create_config_impl(request)   # POST /configs/ = 导入建库（docs/api.html）
    rows = []
    for c in Config.objects.filter(del_flag=0).order_by("-update_time"):
        ver = ConfigVersion.objects.filter(id=c.current_version_id).first()
        inst = Instance.objects.filter(config=c, del_flag=0).first()
        rows.append({
            "id": c.id, "name": c.name, "format": c.format,
            "versionNo": ver.version_no if ver else None,
            "sha256": (ver.sha256 if ver else "")[:12],
            "tunnels": ver.summary_dict.get("tunnelCount", 0) if ver else 0,
            "instanceName": inst.name if inst else None,
            "nodeName": c.node.name if c.node else None,
            "status": c.status, "drift": bool(ver.drift) if ver else False,
            "updated": ver.create_time.strftime("%Y-%m-%d %H:%M") if ver else "",
            "by": ver.create_by if ver else "",
        })
    return ok(rows)


def _version_or_404(config_id, vid) -> ConfigVersion:
    v = ConfigVersion.objects.filter(config_id=config_id, version_no=vid, del_flag=0).first()
    if v is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    return v


@api_view(["GET"])
@permission_classes([HasPerm("frp:config:view")])
def config_detail(request, config_id):
    c = Config.objects.filter(id=config_id, del_flag=0).first()
    if c is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    versions = []
    for v in ConfigVersion.objects.filter(config=c, del_flag=0).order_by("-version_no"):
        versions.append({
            "no": v.version_no, "sha256": v.sha256[:12], "size": v.size, "source": v.source,
            "tunnels": v.summary_dict.get("tunnelCount", 0), "drift": v.drift,
            "time": v.create_time.strftime("%Y-%m-%d %H:%M"), "by": v.create_by,
        })
    inst = Instance.objects.filter(config=c, del_flag=0).first()
    cur = ConfigVersion.objects.filter(id=c.current_version_id).first()
    return ok({
        "id": c.id, "name": c.name, "format": c.format, "status": c.status,
        "nodeName": c.node.name if c.node else None,
        "currentVersion": cur.version_no if cur else None,
        "versions": versions,
        "instance": {"id": inst.id, "name": inst.name, "runMode": inst.run_mode} if inst else None,
        "checkedAt": cur.checked_at.strftime("%Y-%m-%d %H:%M") if cur and cur.checked_at else None,
        "drift": bool(cur.drift) if cur else False,
    })


@api_view(["GET"])
@permission_classes([HasPerm("frp:config:view")])
def version_raw(request, config_id, vid):
    v = _version_or_404(config_id, vid)
    reveal = request.GET.get("reveal") == "1"
    if reveal and not request.user.has_perm("frp:config:reveal"):
        raise BizError("AUTH.NO_PERMISSION", 403)
    text, masked = _mask_or_reveal(v, reveal)
    return ok({"text": text, "masked": masked, "sha256": v.sha256[:12], "format": v.config.format})


@api_view(["GET"])
@permission_classes([HasPerm("frp:config:view")])
def version_derived(request, config_id, vid):
    v = _version_or_404(config_id, vid)
    inst = Instance.objects.filter(config_id=config_id, del_flag=0).first()
    if inst is None or inst.run_mode != "enhanced":
        return ok({"text": None, "reason": "native" if inst else "no-instance"})
    text = storage_mod.read_original(v.path).decode("utf-8", errors="replace")
    parsed = parsers_mod.parse_any(f"x.{v.config.format}", text)
    if parsed.errors:
        raise BizError("FRP.CONFIG_PARSE_FAILED", 4101, {"detail": parsed.errors[0]["msg"]})
    overlay = inst.overlay_dict
    try:
        derived_text, _ = derived_mod.build_derived(parsed.tree, overlay, admin_port=inst.admin_port or 7401,
                                                    admin_user=inst.admin_user or "fm")
    except ValueError as exc:
        raise BizError("FRP.INVARIANT_BROKEN", 4103, {"detail": str(exc)})
    orig_masked, _ = _mask_or_reveal(v, reveal=False)
    token = (parsed.tree.get("auth") or {}).get("token")
    if token and isinstance(token, str) and len(token) >= 4:
        derived_text = derived_text.replace(token, "••••" + token[-4:])
    lines = derived_mod.diff_lines(orig_masked.replace("••••", "••••"), derived_text)
    adds = [l for l in lines if l["kind"] == "add"]
    return ok({"text": derived_text, "diffLines": lines, "addCount": len(adds), "delCount": sum(1 for l in lines if l["kind"] == "del")})


@api_view(["POST"])
@permission_classes([HasPerm("frp:config:view")])
def version_verify(request, config_id, vid):
    """第二道校验：用指定/实例/默认程序执行 `frpc verify -c`（增强模式验派生配置，其余验原件）。"""
    v = _version_or_404(config_id, vid)
    body = _body(request)
    inst = Instance.objects.filter(config_id=config_id, del_flag=0).first()
    b = Binary.objects.filter(id=body.get("binaryId"), del_flag=0).first() \
        or (inst.binary if inst else None) \
        or Binary.objects.filter(is_default=True, del_flag=0).first()
    if b is None or not b.path:
        raise BizError("FRP.BINARY_NOT_FOUND", 4105, {"detail": "没有可用的 frpc 程序，请先在程序库下载或上传"})
    from pathlib import Path

    from apps.frp.services import gh as gh_mod

    full_bin = Path(settings_data_dir()) / b.path
    if not full_bin.exists():
        raise BizError("FRP.BINARY_NOT_FOUND", 4105, {"detail": "程序文件缺失，请重新下载"})

    use_derived = bool(inst and inst.run_mode == "enhanced")
    if use_derived:
        text = storage_mod.read_original(v.path).decode("utf-8", errors="replace")
        parsed = parsers_mod.parse_any(f"x.{v.config.format}", text)
        if parsed.errors:
            raise BizError("FRP.CONFIG_PARSE_FAILED", 4101, {"detail": parsed.errors[0]["msg"]})
        overlay = inst.overlay_dict
        derived_text, derived_tree = derived_mod.build_derived(parsed.tree, overlay, admin_port=inst.admin_port or 7401)
        target = gh_mod.tmp_dir() / f"verify-{v.id}.toml"
        target.write_text(derived_text, encoding="utf-8")
        from apps.frp.services.toml_writer import dumps  # noqa: F401
        import tomllib

        if tomllib.loads(target.read_text(encoding="utf-8")) != derived_tree:
            raise BizError("FRP.INVARIANT_BROKEN", 4103, {"detail": "派生文件写盘后与内存树不一致（round-trip 失败）"})
        what = "派生配置"
    else:
        target = Path(settings_data_dir()) / v.path
        what = "原件"

    ok_flag, out = gh_mod.frpc_verify(str(full_bin), str(target))
    return ok({
        "pass": ok_flag,
        "binary": f"v{b.version} · {b.platform}/{b.arch}",
        "target": what,
        "output": out,
    })


@api_view(["GET"])
@permission_classes([HasPerm("frp:config:view")])
def config_diff(request, config_id):
    fr = request.GET.get("from")
    to = request.GET.get("to")
    cur = ConfigVersion.objects.filter(config_id=config_id, del_flag=0).order_by("-version_no")
    to_v = _version_or_404(config_id, to) if to else cur.first()
    fr_v = _version_or_404(config_id, fr) if fr else (cur.filter(version_no__lt=to_v.version_no).first())
    if fr_v is None or to_v is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    a = storage_mod.read_original(fr_v.path).decode("utf-8", errors="replace")
    b = storage_mod.read_original(to_v.path).decode("utf-8", errors="replace")
    return ok({"from": fr_v.version_no, "to": to_v.version_no,
               "lines": derived_mod.diff_lines(a, b)})


@api_view(["POST"])
@permission_classes([HasPerm("frp:config:view")])
def config_rescan(request, config_id):
    c = Config.objects.filter(id=config_id, del_flag=0).first()
    if c is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    v = ConfigVersion.objects.filter(id=c.current_version_id).first()
    if v is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    try:
        content = storage_mod.read_original(v.path)
    except FileNotFoundError:
        raise BizError("COMMON.NOT_FOUND", 404, {"detail": "原件文件缺失"})
    import hashlib

    actual = hashlib.sha256(content).hexdigest()
    v.drift = actual != v.sha256
    v.checked_at = timezone.now()
    v.save(update_fields=["drift", "checked_at", "update_time"])
    inst = Instance.objects.filter(config=c, del_flag=0).first()
    if v.drift and inst:
        InstanceEvent.log(inst, level="warn", kind="config", code="CONFIG_DRIFT",
                          message="漂移巡检：原件 SHA-256 与版本记录不一致，文件在库外被修改")
    return ok({"drift": v.drift, "checkedAt": v.checked_at.strftime("%Y-%m-%d %H:%M")})


@api_view(["POST"])
@permission_classes([HasPerm("frp:config:edit")])
def config_apply(request, config_id):
    body = _body(request)
    c = Config.objects.filter(id=config_id, del_flag=0).first()
    if c is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    v = _version_or_404(config_id, body.get("versionNo") or body.get("version_id") or (c.current_version_id and ConfigVersion.objects.get(id=c.current_version_id).version_no))
    inst = Instance.objects.filter(id=body.get("instanceId"), del_flag=0).first() or \
        Instance.objects.filter(config=c, del_flag=0).first()
    if inst is None:
        raise BizError("COMMON.NOT_FOUND", 404, {"detail": "该配置没有关联实例"})
    text = storage_mod.read_original(v.path).decode("utf-8", errors="replace")
    parsed = parsers_mod.parse_any(f"x.{c.format}", text)
    if parsed.errors:
        raise BizError("FRP.CONFIG_PARSE_FAILED", 4101)
    with __import__("django.db", fromlist=["transaction"]).transaction.atomic():
        inst.config_version = v
        inst.rev += 1
        inst.save(update_fields=["config_version", "rev", "update_time"])
        rebuild_tunnels(inst, v, parsed)
        InstanceEvent.log(inst, kind="config", code="APPLY",
                          message=f"应用配置版本 v{v.version_no}（策略 {body.get('strategy', 'restart')}）")
    return ok({"instanceId": inst.id, "versionNo": v.version_no, "tunnels": Tunnel.objects.filter(instance=inst, del_flag=0).count()})


# ---------- 隧道（跨实例） ----------
@api_view(["GET"])
@permission_classes([HasPerm("frp:tunnel:list")])
def tunnel_list(request):
    q = Tunnel.objects.filter(del_flag=0).select_related("instance", "instance__node", "instance__config")
    kw = request.GET.get("keyword", "").strip().lower()
    typ = request.GET.get("type", "")
    status_f = request.GET.get("status", "")
    iid = request.GET.get("instance_id", "")
    rows = []
    for t in q.order_by("id"):
        if typ and t.type != typ:
            continue
        if status_f and t.status != status_f:
            continue
        if iid and str(t.instance_id) != iid:
            continue
        i = t.instance
        hay = (t.name + " " + t.full_name + " " + (t.remote_addr or "")).lower()
        if kw and kw not in hay:
            continue
        node = i.node if i else None
        rows.append({
            "id": t.id, "name": t.name, "fullName": t.full_name, "kind": t.kind, "type": t.type,
            "status": t.status, "statusErr": t.status_err[:160],
            "local": f"{t.local_ip or '127.0.0.1'}:{t.local_port or ''}",
            "remote": t.remote_addr, "subdomain": t.subdomain, "domains": t.domains_list,
            "instanceId": i.id if i else None, "instanceName": i.name if i else "—",
            "instanceState": i.state if i else None,
            "nodeName": node.name if node else "—", "enabled": t.enabled_in_config,
            "health": json.loads(t.health) if t.health else {},
        })
    return ok(rows)


def _tunnel_or_404(tunnel_id) -> Tunnel:
    t = Tunnel.objects.filter(id=tunnel_id, del_flag=0).select_related("instance", "instance__node").first()
    if t is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    return t


@api_view(["GET"])
@permission_classes([HasPerm("frp:tunnel:view")])
def tunnel_detail(request, tunnel_id):
    t = _tunnel_or_404(tunnel_id)
    i = t.instance
    node = i.node if i else None
    checks = json.loads(t.health) if t.health else {}
    return ok({
        "id": t.id, "name": t.name, "fullName": t.full_name, "kind": t.kind, "type": t.type,
        "status": t.status, "statusErr": t.status_err[:300],
        "localIP": t.local_ip, "localPort": t.local_port, "remotePort": t.remote_port,
        "domains": t.domains_list, "subdomain": t.subdomain, "plugin": t.plugin_type,
        "enabled": t.enabled_in_config, "remoteAddr": t.remote_addr, "health": checks,
        "instance": {"id": i.id, "name": i.name, "state": i.state, "runMode": i.run_mode} if i else None,
        "node": {"id": node.id, "name": node.name, "host": node.host, "port": node.port,
                 "status": node.status, "providerType": node.provider_type} if node else None,
    })


@api_view(["POST"])
@permission_classes([HasPerm("frp:node:probe")])
def tunnel_probe(request, tunnel_id):
    """立即探测：本地服务端口 + frps 节点（结果写 fm_tunnel.health 并返回）。"""
    from datetime import datetime as _dt

    from apps.frp.services.checks import tcp_open

    t = _tunnel_or_404(tunnel_id)
    i = t.instance
    local_ok = tcp_open(t.local_ip or "127.0.0.1", t.local_port, timeout=1.5) if (t.local_ip and t.local_port) else None
    node_ok = None
    node = i.node if i else None
    if node:
        node_ok = tcp_open(node.host, node.port, timeout=2)
    checked = _dt.now().strftime("%Y-%m-%d %H:%M:%S")
    from apps.frp.services.probes import merge_health

    merge_health(t, localPortOpen=local_ok, nodeUp=node_ok, checkedAt=checked)
    if local_ok is False:
        InstanceEvent.log(i, level="warn", kind="proxy", code="LOCAL_DOWN",
                          message=f"[{t.name}] 本地服务未监听（{t.local_ip}:{t.local_port}）")
    return ok({"localPortOpen": local_ok, "nodeUp": node_ok, "checkedAt": checked})


# ---------- 实例详情 ----------
@api_view(["GET"])
@permission_classes([HasPerm("frp:instance:view")])
def instance_detail(request, instance_id):
    i = _instance_or_404(instance_id)
    node = i.node
    binary = i.binary
    return ok({
        "id": i.id, "name": i.name, "state": i.state, "loginState": i.login_state,
        "enabled": i.enabled, "runMode": i.run_mode, "pid": i.pid,
        "startedAt": i.started_at.strftime("%m-%d %H:%M") if i.started_at else None,
        "restartCount": i.restart_count, "exitCode": i.exit_code,
        "lastErrorCode": i.last_error_code, "lastErrorMsg": i.last_error_msg[:200],
        "adminPort": i.admin_port, "tags": i.tags_list, "note": i.note, "rev": i.rev,
        "configId": i.config_id, "configName": i.config.name if i.config else None,
        "configVersion": i.config_version.version_no if i.config_version else None,
        "nodeName": node.name if node else None,
        "binaryVersion": f"v{binary.version}" if binary else None, "runner": i.runner,
    })


# ---------- 实例 ----------
@api_view(["GET"])
@permission_classes([HasPerm("frp:instance:list")])
def instance_list(request):
    rows = []
    for i in Instance.objects.filter(del_flag=0).order_by("-id"):
        tunnels = Tunnel.objects.filter(instance=i, del_flag=0)
        rows.append({
            "id": i.id, "name": i.name, "state": i.state, "loginState": i.login_state,
            "enabled": i.enabled, "runMode": i.run_mode, "rev": i.rev,
            "configName": i.config.name if i.config else None,
            "nodeName": i.node.name if i.node else None,
            "tunnelsTotal": tunnels.count(),
            "tunnelsOnline": tunnels.filter(status="ONLINE").count(),
            "binaryVersion": f"v{i.binary.version}" if i.binary else None,
        })
    return ok(rows)


@api_view(["POST"])
@permission_classes([HasPerm("frp:instance:create")])
def instance_create(request):
    body = _body(request)
    v = ConfigVersion.objects.filter(id=body.get("configVersionId") or body.get("config_version_id"), del_flag=0).first()
    if v is None:
        raise BizError("SYS.PARAM_INVALID", 422, {"errors": [{"field": "configVersionId", "msgCode": "必填"}]})
    inst = Instance.objects.create(
        name=str(body.get("name") or v.config.name), config=v.config, config_version=v,
        binary=Binary.objects.filter(id=body.get("binaryId"), del_flag=0).first(),
        node=v.config.node, run_mode=str(body.get("runMode", "enhanced")),
        enabled=bool(body.get("enabled", False)), tags=json.dumps(body.get("tags") or []),
    )
    text = storage_mod.read_original(v.path).decode("utf-8", errors="replace")
    parsed = parsers_mod.parse_any(f"x.{v.config.format}", text)
    if not parsed.errors:
        rebuild_tunnels(inst, v, parsed)
    return ok({"id": inst.id, "name": inst.name})


def _instance_or_404(instance_id) -> Instance:
    i = Instance.objects.filter(id=instance_id, del_flag=0).first()
    if i is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    return i


RUNNING_STATES = {"RUNNING", "STARTING", "RECONNECTING", "STOPPING"}


@api_view(["PATCH"])
@permission_classes([HasPerm("frp:instance:update")])
def instance_patch(request, instance_id):
    i = _instance_or_404(instance_id)
    body = _body(request)
    rev = body.get("rev")
    if rev is None or int(rev) != i.rev:
        raise BizError("COMMON.STALE_WRITE", 409, {"rev": i.rev, "detail": "对象已被他人修改，请刷新后重试"}, http=409)
    field_map = {"name": "name", "note": "note", "runMode": "run_mode"}
    updated = []
    for k, col in field_map.items():
        if k in body:
            setattr(i, col, str(body[k]))
            updated.append(col)
    if "tags" in body:
        i.tags = json.dumps(body["tags"])
        updated.append("tags")
    if "binaryId" in body:
        i.binary = Binary.objects.filter(id=body["binaryId"], del_flag=0).first()
        updated.append("binary")
    if "configVersionId" in body:
        v = _version_or_404(i.config_id, body["configVersionId"])
        text = storage_mod.read_original(v.path).decode("utf-8", errors="replace")
        parsed = parsers_mod.parse_any(f"x.{i.config.format}", text)
        if parsed.errors:
            raise BizError("FRP.CONFIG_PARSE_FAILED", 4101)
        i.config_version = v
        rebuild_tunnels(i, v, parsed)
        updated.append("config_version")
    i.rev += 1
    i.save(update_fields=[*updated, "rev", "update_time"])
    return ok({"id": i.id, "rev": i.rev})


@api_view(["DELETE"])
@permission_classes([HasPerm("frp:instance:delete")])
def instance_delete(request, instance_id):
    i = _instance_or_404(instance_id)
    if i.state in RUNNING_STATES:
        raise BizError("FRP.INSTANCE_RUNNING", 4108, {"detail": "运行中的实例不能删除，请先停止"})
    i.enabled = False
    i.delete()   # 软删（改写 name 唯一列）
    return ok({"id": instance_id, "deleted": True})


def _engine_alive() -> bool:
    from apps.frp.models import EngineHeartbeat
    from django.core.cache import cache

    if cache.get("frpmgr:engine:hb"):
        return True
    return EngineHeartbeat.alive_within(10)


def _lifecycle(request, instance_id, action: str):
    i = _instance_or_404(instance_id)
    # 预检引擎心跳；离线时期望状态照写，返回 FRP.ENGINE_OFFLINE（docs/workflows.html）
    hb = _engine_alive()
    if action == "start":
        if i.state == "RUNNING" and i.login_state == "LOGGED_IN":
            return ok({"accepted": True, "state": "RUNNING", "enabled": True})
        i.enabled = True
        i.state = "STARTING" if hb else i.state
        i.next_retry_at = None
        i.consec_fails = 0
        i.last_error_code = ""
        i.last_error_msg = ""
    elif action == "stop":
        i.enabled = False
        i.state = "STOPPED" if hb else i.state
        i.next_retry_at = None
    elif action == "restart":
        i.restart_seq += 1
        i.enabled = True
        if hb:
            i.state = "STARTING"
    fields = ["enabled", "state", "rev", "update_time", "next_retry_at", "consec_fails",
              "last_error_code", "last_error_msg"]
    if action == "restart":
        fields.append("restart_seq")
    i.rev += 1
    i.save(update_fields=fields)
    InstanceEvent.log(i, kind="lifecycle", code=action.upper(),
                      message=f"用户下发 {action} 指令（期望保持运行 = {i.enabled}）")
    if hb:
        return ok({"accepted": True, "state": i.state, "enabled": i.enabled})
    raise BizError("FRP.ENGINE_OFFLINE", 4107, {"detail": "期望状态已记录，engine 上线后将自动启动",
                                                "enabled": i.enabled})


@api_view(["POST"])
@permission_classes([HasPerm("frp:instance:start")])
def instance_start(request, instance_id):
    return _lifecycle(request, instance_id, "start")


@api_view(["POST"])
@permission_classes([HasPerm("frp:instance:stop")])
def instance_stop(request, instance_id):
    return _lifecycle(request, instance_id, "stop")


@api_view(["POST"])
@permission_classes([HasPerm("frp:instance:restart")])
def instance_restart(request, instance_id):
    return _lifecycle(request, instance_id, "restart")


@api_view(["GET"])
@permission_classes([HasPerm("frp:instance:view")])
def instance_status(request, instance_id):
    i = _instance_or_404(instance_id)
    tunnels = [{"id": t.id, "name": t.name, "fullName": t.full_name, "type": t.type,
                "status": t.status, "local": f"{t.local_ip}:{t.local_port}", "remote": t.remote_addr}
               for t in Tunnel.objects.filter(instance=i, del_flag=0)]
    return ok({"id": i.id, "state": i.state, "loginState": i.login_state, "enabled": i.enabled,
               "pid": i.pid, "runMode": i.run_mode, "restartCount": i.restart_count, "tunnels": tunnels})


@api_view(["GET"])
@permission_classes([HasPerm("frp:instance:view")])
def instance_logs(request, instance_id):
    """frpc 日志尾部（engine 轮转文件）；?lines=200 控制。"""
    i = _instance_or_404(instance_id)
    n = min(int(request.GET.get("lines", 200) or 200), 1000)
    f = Path(settings_data_dir()) / "logs" / "frpc" / f"{i.id}.log"
    if not f.exists():
        return ok({"lines": [], "exists": False})
    return ok({"lines": f.read_text(encoding="utf-8", errors="replace").splitlines()[-n:], "exists": True})


@api_view(["POST"])
@permission_classes([HasPerm("frp:instance:reload")])
def instance_reload(request, instance_id):
    """热重载（增强模式）：重写派生配置 → PUT /api/config → GET /api/reload。"""
    import base64
    import urllib.request

    i = _instance_or_404(instance_id)
    if i.run_mode != "enhanced":
        raise BizError("FRP.RELOAD_NEED_RESTART", 4109, {"detail": "原生模式无派生配置，请使用重启"})
    if not i.admin_port:
        raise BizError("FRP.RELOAD_NEED_RESTART", 4109, {"detail": "管理 API 未就绪"})
    v = i.config_version
    text = storage_mod.read_original(v.path).decode("utf-8", errors="replace")
    parsed = parsers_mod.parse_any(f"x.{i.config.format}", text)
    if parsed.errors:
        raise BizError("FRP.CONFIG_PARSE_FAILED", 4101)
    derived_text, _ = derived_mod.build_derived(parsed.tree, i.overlay_dict, admin_port=i.admin_port,
                                                admin_user=i.admin_user or f"fm{i.id}")
    basic = base64.b64encode(f"{i.admin_user or 'fm'}:{i.admin_pass_enc or ''}".encode()).decode()
    try:
        urllib.request.urlopen(urllib.request.Request(
            f"http://127.0.0.1:{i.admin_port}/api/config",
            data=json.dumps({"content": derived_text}).encode(), method="PUT",
            headers={"Authorization": "Basic " + basic, "Content-Type": "application/json"}), timeout=5)
        urllib.request.urlopen(urllib.request.Request(
            f"http://127.0.0.1:{i.admin_port}/api/reload", method="GET",
            headers={"Authorization": "Basic " + basic}), timeout=5)
    except Exception as exc:
        raise BizError("FRP.RELOAD_NEED_RESTART", 4109, {"detail": f"热重载失败：{exc}"})
    InstanceEvent.log(i, kind="config", code="RELOAD", message=f"热重载完成：{len(derived_text.splitlines())} 行派生配置已重载")
    return ok({"reloaded": True, "tunnels": Tunnel.objects.filter(instance=i, del_flag=0).count()})


@api_view(["GET"])
@permission_classes([HasPerm("frp:instance:view")])
def instance_events(request, instance_id):
    i = _instance_or_404(instance_id)
    rows = [{"time": e.occurred_at.strftime("%m-%d %H:%M:%S"), "level": e.level, "kind": e.kind,
             "code": e.code, "msg": e.message}
            for e in InstanceEvent.objects.filter(instance=i).order_by("-occurred_at")[:200]]
    return ok(rows)


# ---------- 程序库 ----------
@api_view(["GET"])
@permission_classes([HasPerm("frp:binary:manage")])
def binary_list(request):
    rows = []
    for b in Binary.objects.filter(del_flag=0).order_by("-id"):
        used = Instance.objects.filter(binary=b, del_flag=0).count()
        rows.append({"id": b.id, "version": b.version, "platform": b.platform, "arch": b.arch,
                     "source": b.source, "provider": b.provider, "size": b.size,
                     "sha256": b.sha256[:12], "status": b.status, "isDefault": b.is_default,
                     "used": used, "time": b.added_time.strftime("%Y-%m-%d")})
    return ok(rows)


@api_view(["POST"])
@permission_classes([HasPerm("frp:binary:manage")])
def binary_upload(request):
    up = request.FILES.get("file")
    if up is None:
        raise BizError("FRP.UPLOAD_INVALID", 4110, {"detail": "缺少文件"})
    body = _body(request)
    import hashlib

    content = up.read()
    b = Binary.objects.create(
        version=str(body.get("version") or "unknown"), platform=str(body.get("platform", "linux")),
        arch=str(body.get("arch", "amd64")), source="upload",
        size=len(content), sha256=hashlib.sha256(content).hexdigest(),
        path="", note=str(body.get("note", "")),
    )
    import os
    from pathlib import Path

    rel = Path("binaries") / f"frpc-{b.id}"
    full = Path(settings_data_dir()) / rel
    full.parent.mkdir(parents=True, exist_ok=True)
    full.write_bytes(content)
    os.chmod(full, 0o755)
    b.path = str(rel)
    b.save(update_fields=["path", "update_time"])
    if body.get("setDefault"):
        set_default_binary(b)
    return ok({"id": b.id, "version": b.version, "sha256": b.sha256[:12], "status": b.status})


def set_default_binary(b: Binary) -> None:
    Binary.objects.exclude(id=b.id).update(is_default=False)
    b.is_default = True
    b.save(update_fields=["is_default", "update_time"])


@api_view(["POST"])
@permission_classes([HasPerm("frp:binary:manage")])
def binary_set_default(request, binary_id):
    b = Binary.objects.filter(id=binary_id, del_flag=0).first()
    if b is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    set_default_binary(b)
    return ok({"id": b.id, "version": b.version})


# ---------- 程序下载（GitHub Releases）与校验 ----------
DOWNLOAD_KEY = "frpmgr:binary:task:{tid}"


def _task_write(tid: str, **kv) -> None:
    from django.core.cache import cache

    cache.set(DOWNLOAD_KEY.format(tid=tid), json.dumps(kv), 3600)


def _task_read(tid: str) -> dict | None:
    from django.core.cache import cache

    raw = cache.get(DOWNLOAD_KEY.format(tid=tid))
    return json.loads(raw) if raw else None


def _download_run(tid: str, version: str, platform: str, arch: str, mirror: str, set_default: bool) -> None:
    """下载主体（同步）：测试直接调用；生产由 _download_worker 在后台线程执行。"""
    from apps.frp.services import gh as gh_mod

    b = None
    try:
        _task_write(tid, status="running", step="connect", pct=0, version=version)
        url = gh_mod.release_url(version, platform, arch, mirror)
        workdir = Path(settings_data_dir()) / "tmp"
        workdir.mkdir(parents=True, exist_ok=True)
        suffix = ".zip" if platform == "windows" else ".tar.gz"
        archive = workdir / f"frp_{version}_{platform}_{arch}{suffix}"
        gh_mod.download(url, archive, on_progress=lambda got, total: _task_write(
            tid, status="running", step="download", pct=int(got * 100 / total) if total else 0, version=version))

        _task_write(tid, status="running", step="extract", pct=100, version=version)
        frpc = workdir / f"frpc-{tid}{'.exe' if platform == 'windows' else ''}"
        gh_mod.extract_frpc(archive, frpc)

        _task_write(tid, status="running", step="version", pct=100, version=version)
        real = gh_mod.frpc_version(str(frpc))
        if real is None:
            raise RuntimeError("frpc -v 执行失败（架构不匹配或文件损坏）")

        content = frpc.read_bytes()
        import hashlib

        with transaction.atomic():
            b = Binary.objects.create(
                version=real, platform=platform, arch=arch, source="github", size=len(content),
                sha256=hashlib.sha256(content).hexdigest(), path=str(frpc.relative_to(Path(settings_data_dir()).resolve())),
                status="verified",
            )
            if set_default:
                set_default_binary(b)
        _task_write(tid, status="success", step="done", pct=100, version=real, binaryId=b.id)
        archive.unlink(missing_ok=True)
    except Exception as exc:
        if b is not None:
            b.delete()
        _task_write(tid, status="failed", step="error", pct=100, error=str(exc)[:300])


def _download_worker(tid: str, version: str, platform: str, arch: str, mirror: str, set_default: bool) -> None:
    import threading

    threading.Thread(target=_download_run, daemon=True, args=(tid, version, platform, arch, mirror, set_default)).start()



@api_view(["POST"])
@permission_classes([HasPerm("frp:binary:manage")])
def binary_download(request):
    body = _body(request)
    version = str(body.get("version") or "").lstrip("v")
    if not version:
        raise BizError("SYS.PARAM_INVALID", 422, {"errors": [{"field": "version", "msgCode": "必填"}]})
    import secrets

    tid = secrets.token_hex(8)
    _task_write(tid, status="running", step="connect", pct=0, version=version)
    import threading

    threading.Thread(target=_download_worker, daemon=True, args=(
        tid, version, str(body.get("platform", "linux")), str(body.get("arch", "amd64")),
        str(body.get("mirror", "")), bool(body.get("setDefault")),
    )).start()
    return ok({"taskId": tid})


@api_view(["GET"])
@permission_classes([HasPerm("frp:binary:manage")])
def binary_task(request, task_id):
    t = _task_read(task_id)
    if t is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    return ok(t)


@api_view(["POST"])
@permission_classes([HasPerm("frp:binary:manage")])
def binary_verify(request, binary_id):
    b = Binary.objects.filter(id=binary_id, del_flag=0).first()
    if b is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    import hashlib

    from pathlib import Path

    from apps.frp.services import gh as gh_mod

    full = Path(settings_data_dir()) / b.path
    if not full.exists():
        b.status = "damaged"
        b.save(update_fields=["status", "update_time"])
        raise BizError("FRP.BINARY_NOT_FOUND", 4105, {"detail": "程序文件缺失"})
    content = full.read_bytes()
    sha_ok = hashlib.sha256(content).hexdigest() == b.sha256 or not b.sha256
    real = gh_mod.frpc_version(str(full))
    b.status = "verified" if (sha_ok and real) else "damaged"
    if real:
        b.version = real
    b.save(update_fields=["status", "version", "update_time"])
    return ok({"id": b.id, "shaOk": sha_ok, "version": real, "status": b.status})


@api_view(["DELETE"])
@permission_classes([HasPerm("frp:binary:manage")])
def binary_delete(request, binary_id):
    b = Binary.objects.filter(id=binary_id, del_flag=0).first()
    if b is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    used = Instance.objects.filter(binary=b, del_flag=0).count()
    if used:
        raise BizError("FRP.BINARY_IN_USE", 4106, {"detail": f"有 {used} 个实例正在使用，不能删除"})
    import hashlib
    from pathlib import Path

    full = Path(settings_data_dir()) / b.path
    if full.exists():
        full.unlink()
    b.delete()
    return ok({"id": binary_id, "deleted": True})


@api_view(["POST"])
@permission_classes([HasPerm("frp:binary:manage")])
def binary_check_update(request):
    """查询 frp 最新稳定版，写入 fm_setting（daily 任务同名；结果经 /binaries/latest/ 展示）。"""
    from apps.frp.services import gh as gh_mod
    from apps.system.models import Setting

    info = gh_mod.latest_stable()
    info["checkedAt"] = timezone.now().strftime("%Y-%m-%d %H:%M")
    setting, _ = Setting.objects.get_or_create(
        key="binary.latestStable", defaults={"kind": "json", "name": "frp 最新稳定版"},
    )
    setting.value = json.dumps(info)
    setting.save(update_fields=["value", "update_time"])
    return ok(info)


@api_view(["GET"])
@permission_classes([HasPerm("frp:binary:manage")])
def binary_latest(request):
    from apps.system.models import Setting

    s = Setting.objects.filter(key="binary.latestStable").first()
    latest = s.typed() if s else None
    default = Binary.objects.filter(is_default=True, del_flag=0).first()
    return ok({
        "latest": latest,
        "defaultVersion": default.version if default else None,
        "updateAvailable": bool(latest and (not default or default.version != latest.get("version"))),
    })


# ---------- 监控中心 ----------
@api_view(["GET"])
@permission_classes([HasPerm("frp:monitor:view")])
def monitor_overview(request):
    from django.core.cache import cache

    instances = Instance.objects.filter(del_flag=0)
    tunnels = Tunnel.objects.filter(del_flag=0, enabled_in_config=True)
    nodes = Node.objects.filter(del_flag=0)
    firing = AlertEvent.objects.filter(state__in=("firing", "acknowledged"))
    from apps.frp.models import ConfigVersion

    drift = ConfigVersion.objects.filter(drift=True, del_flag=0).count()
    default_bin = Binary.objects.filter(is_default=True, del_flag=0).first()
    latest_setting = None
    from apps.system.models import Setting

    try:
        s = Setting.objects.filter(key="binary.latestStable").first()
        latest_setting = json.loads(s.value) if s else None
    except Exception:
        latest_setting = None
    return ok({
        "instances": {"total": instances.count(), "running": instances.filter(state__in=("RUNNING", "RECONNECTING")).count(),
                      "enabled": instances.filter(enabled=True).count(),
                      "trouble": instances.filter(enabled=True).exclude(state__in=("RUNNING", "RECONNECTING")).count()},
        "tunnels": {"total": tunnels.count(), "online": tunnels.filter(status="ONLINE").count(),
                    "bad": tunnels.filter(status__in=("OFFLINE", "START_ERROR", "CHECK_FAILED")).count()},
        "nodes": {"total": nodes.count(), "reachable": nodes.filter(status="reachable").count()},
        "alerts": {"firing": firing.count(), "critical": firing.filter(severity="critical").count()},
        "driftConfigs": drift,
        "frpcDefault": default_bin.version if default_bin else None,
        "frpcLatest": latest_setting,
    })


@api_view(["GET"])
@permission_classes([HasPerm("frp:monitor:view")])
def tunnel_availability(request):
    """每条隧道一行：当前状态 + 本地端口探测（简化可用率）。"""
    rows = []
    for t in Tunnel.objects.filter(del_flag=0, enabled_in_config=True).select_related("instance", "instance__node"):
        rows.append({
            "id": t.id, "name": t.name, "instance": t.instance.name, "node": t.instance.node.name if t.instance.node else "—",
            "type": t.type, "status": t.status, "remote": t.remote_addr,
        })
    return ok(rows)


# ---------- 告警 ----------
@api_view(["GET", "POST"])
@permission_classes([HasPerm("frp:alert:list")])
def alert_events(request):
    if request.method == "POST":   # 批量确认 {ids, note}
        ids = _body(request).get("ids") or []
        note = str(_body(request).get("note", ""))
        AlertEvent.objects.filter(id__in=ids, state__in=("firing", "acknowledged")).update(
            state="acknowledged", ack_by=request.user.username, ack_at=timezone.now(), ack_note=note[:255])
        return ok({"acked": len(ids)})
    state = request.GET.get("state", "")
    qs = AlertEvent.objects.all().order_by("-last_fired_at")
    if state:
        qs = qs.filter(state=state)
    rows = [{"id": e.id, "severity": e.severity, "state": e.state, "title": e.title,
             "detail": e.detail, "target": e.target_id, "rule": e.rule.code,
             "since": e.first_fired_at.strftime("%H:%M"), "last": e.last_fired_at.strftime("%H:%M"),
             "notify": e.notify_count, "ackBy": e.ack_by, "ackNote": e.ack_note}
            for e in qs[:200]]
    return ok(rows)


@api_view(["POST"])
@permission_classes([HasPerm("frp:alert:ack")])
def alert_ack(request, event_id):
    from datetime import timedelta

    e = AlertEvent.objects.filter(id=event_id).first()
    if e is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    body = _body(request)
    e.state = "acknowledged"
    e.ack_by = request.user.username
    e.ack_at = timezone.now()
    e.ack_note = str(body.get("note", ""))[:255]
    e.save(update_fields=["state", "ack_by", "ack_at", "ack_note", "update_time"])
    return ok({"id": e.id, "state": e.state})


@api_view(["POST"])
@permission_classes([HasPerm("frp:alert:ack")])
def alert_resolve(request, event_id):
    from datetime import timedelta

    e = AlertEvent.objects.filter(id=event_id).first()
    if e is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    e.state = "resolved"
    e.resolved_at = timezone.now()
    e.save(update_fields=["state", "resolved_at", "update_time"])
    return ok({"id": e.id, "state": "resolved"})


@api_view(["GET"])
@permission_classes([HasPerm("frp:alert:list")])
def alert_rules(request):
    from apps.frp.services.alerts import BUILTIN_RULES

    rows = []
    for r in AlertRule.objects.filter(del_flag=0).order_by("id"):
        meta = next((m for m in BUILTIN_RULES if m[0] == r.code), None)
        rows.append({"id": r.id, "code": r.code, "name": r.name, "desc": meta[3] if meta else r.name,
                     "cond": r.cond if r.cond else (meta[3] if meta else ""), "severity": r.severity,
                     "enabled": r.enabled, "builtin": meta is not None})
    return ok(rows)


@api_view(["PATCH"])
@permission_classes([HasPerm("frp:alert:manage")])
def alert_rule_patch(request, code):
    r = AlertRule.objects.filter(code=code, del_flag=0).first()
    if r is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    body = _body(request)
    if "enabled" in body:
        r.enabled = bool(body["enabled"])
    if "severity" in body:
        r.severity = str(body["severity"])
    r.save(update_fields=["enabled", "severity", "update_time"])
    return ok({"code": r.code, "enabled": r.enabled, "severity": r.severity})


@api_view(["GET", "POST"])
@permission_classes([HasPerm("frp:alert:ack")])
def silence_list_create(request):
    from datetime import timedelta

    from apps.frp.models import AlertSilence

    if request.method == "POST":
        body = _body(request)
        hours = int(body.get("hours", 24))
        s = AlertSilence.objects.create(
            match=json.dumps({"targetType": body.get("targetType", ""), "targetId": str(body.get("targetId", ""))}),
            until=timezone.now() + timedelta(hours=hours),
            created_by=request.user.username, note=str(body.get("note", ""))[:255])
        return ok({"id": s.id})
    rows = [{"id": x.id, "match": json.loads(x.match), "until": x.until.strftime("%m-%d %H:%M"),
             "by": x.created_by, "note": x.note} for x in AlertSilence.objects.filter(del_flag=0).order_by("-id")[:50]]
    return ok(rows)


@api_view(["DELETE"])
@permission_classes([HasPerm("frp:alert:ack")])
def silence_delete(request, silence_id):
    from apps.frp.models import AlertSilence

    AlertSilence.objects.filter(id=silence_id, del_flag=0).delete()
    return ok({"id": silence_id, "deleted": True})


# ---------- 日志中心 ----------
@api_view(["GET"])
@permission_classes([HasPerm("frp:log:view")])
def logs_frpc(request):
    """跨实例 frpc 日志：按实例聚合最近行。?lines=200&instance_id= 可选。"""
    from pathlib import Path

    from apps.frp.models import Instance

    n = min(int(request.GET.get("lines", 200) or 200), 1000)
    iid = request.GET.get("instance_id", "")
    groups = []
    for i in Instance.objects.filter(del_flag=0):
        if iid and str(i.id) != iid:
            continue
        f = Path(settings_data_dir()) / "logs" / "frpc" / f"{i.id}.log"
        lines = f.read_text(encoding="utf-8", errors="replace").splitlines()[-n:] if f.exists() else []
        groups.append({"instanceId": i.id, "instanceName": i.name, "lines": lines})
    return ok(groups)


@api_view(["GET"])
@permission_classes([HasPerm("frp:log:view")])
def logs_system(request):
    from pathlib import Path

    f = Path(settings_data_dir()) / "logs" / "app.log"
    n = min(int(request.GET.get("lines", 200) or 200), 1000)
    lines = f.read_text(encoding="utf-8", errors="replace").splitlines()[-n:] if f.exists() else []
    return ok({"lines": lines})


# ---------- 节点 ----------
@api_view(["GET"])
@permission_classes([HasPerm("frp:node:list")])
def node_list(request):
    rows = []
    for n in Node.objects.filter(del_flag=0).order_by("id"):
        insts = Instance.objects.filter(node=n, del_flag=0)
        tcount = Tunnel.objects.filter(instance__in=insts, del_flag=0).count()
        probes = NodeProbeLog.objects.filter(node=n).order_by("-probed_at")[:20]
        rows.append({"id": n.id, "name": n.name or n.host, "host": n.host, "port": n.port,
                     "providerType": n.provider_type, "providerName": n.provider_name,
                     "region": n.region, "tls": n.tls_enabled,
                     "status": n.status, "latencyMs": n.latency_ms,
                     "instances": insts.count(), "tunnels": tcount,
                     "expireAt": n.expire_at.strftime("%Y-%m-%d") if n.expire_at else None,
                     "series": [{"ok": p.ok, "ms": p.latency_ms, "t": p.probed_at.strftime("%H:%M")} for p in reversed(probes)]})
    return ok(rows)


@api_view(["POST"])
@permission_classes([HasPerm("frp:node:probe")])
def node_probe_all(request):
    """批量探测（{ids: []} 空 = 全部），同步执行并返回结果。"""
    from apps.frp.services.probes import probe_nodes

    probe_nodes()
    return ok({"probed": Node.objects.filter(del_flag=0).count()})


@api_view(["GET"])
@permission_classes([HasPerm("frp:node:view")])
def node_detail(request, node_id):
    n = Node.objects.filter(id=node_id, del_flag=0).first()
    if n is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    insts = Instance.objects.filter(node=n, del_flag=0)
    tunnels = Tunnel.objects.filter(instance__in=insts, del_flag=0)
    probes = NodeProbeLog.objects.filter(node=n).order_by("-probed_at")[:30]
    return ok({"id": n.id, "name": n.name or n.host, "host": n.host, "port": n.port,
               "providerType": n.provider_type, "providerName": n.provider_name, "region": n.region,
               "tls": n.tls_enabled, "status": n.status, "latencyMs": n.latency_ms,
               "expireAt": n.expire_at.strftime("%Y-%m-%d") if n.expire_at else None,
               "note": n.note,
               "instances": [{"id": i.id, "name": i.name, "state": i.state} for i in insts],
               "tunnels": tunnels.count(),
               "series": [{"ok": p.ok, "ms": p.latency_ms, "t": p.probed_at.strftime("%H:%M")} for p in reversed(probes)]})


# ---------- 审计 / 成员（system 域） ----------
@api_view(["GET"])
@permission_classes([HasPerm("frp:audit:list")])
def audit_operations(request):
    from apps.system.models import OperationLog

    rows = [{"id": o.id, "time": o.create_time.strftime("%m-%d %H:%M:%S"), "user": o.username,
             "module": o.module, "action": o.action, "ok": o.ok, "code": o.code,
             "ip": o.ip, "traceId": o.trace_id}
            for o in OperationLog.objects.all().order_by("-id")[:200]]
    return ok(rows)


@api_view(["GET"])
@permission_classes([HasPerm("frp:audit:list")])
def audit_logins(request):
    from apps.system.models import LoginLog

    rows = [{"id": x.id, "time": x.create_time.strftime("%m-%d %H:%M"), "user": x.username,
             "way": x.way.upper(), "ok": x.ok, "code": x.msg_code, "ip": x.ip}
            for x in LoginLog.objects.all().order_by("-id")[:200]]
    return ok(rows)


@api_view(["GET"])
@permission_classes([HasPerm("frp:member:list")])
def member_list(request):
    from apps.system.models import User

    rows = [{"id": u.id, "username": u.username, "nickname": u.nickname, "dept": u.dept_name,
             "roles": u.role_codes(), "viaPrism": bool(u.sso_user_id), "status": u.status,
             "lastLogin": u.last_login_time.strftime("%m-%d %H:%M") if u.last_login_time else "—"}
            for u in User.objects.filter(del_flag=0).order_by("id")]
    return ok(rows)


@api_view(["POST"])
@permission_classes([HasPerm("frp:member:manage")])
def member_set_roles(request, member_id):
    from apps.system.models import Role, User, UserRole

    u = User.objects.filter(id=member_id, del_flag=0).first()
    if u is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    codes = _body(request).get("roles") or []
    UserRole.objects.filter(user=u).delete()
    for code in codes:
        role = Role.objects.filter(code=code, del_flag=0).first()
        if role:
            UserRole.objects.get_or_create(user=u, role=role)
    return ok({"id": u.id, "roles": u.role_codes()})


# ---------- 设置（分组读写） ----------
SETTING_GROUPS = {
    "common": ["common.systemName", "common.publicUrl"],
    "engine": ["engine.defaultRunMode", "engine.expectKeepRunning", "engine.backoffMaxMinutes", "engine.adminPortPool"],
    "monitor": ["monitor.nodeProbeSeconds", "monitor.localProbeEnabled", "monitor.publicProbeEnabled",
                "monitor.keepRawHours", "monitor.keepHourlyDays", "monitor.keepDailyDays"],
    "notify": ["notify.minGapMinutes", "notify.aggregateWindowSeconds"],
    "security": ["security.sessionHours", "security.localLoginEnabled", "security.lockThreshold",
                 "security.auditKeepDays", "security.revealRoles"],
    "binary": ["binary.mirrorEnabled"],
}


@api_view(["GET", "PATCH"])
@permission_classes([HasPerm("frp:setting:view")])
def settings_grouped(request):
    from apps.system.models import Setting

    if request.method == "PATCH":
        if not request.user.has_perm("frp:setting:manage"):
            raise BizError("AUTH.NO_PERMISSION", 403)
        body = _body(request)
        if any(str(it.get("key", "")).startswith("prism.") for it in (body.get("items") or [])):
            raise BizError("AUTH.NO_PERMISSION", 403, {"detail": "基座凭据只存在于环境变量（PRISM_OPEN_*），请在部署环境修改"})
        items = body.get("items") or []
        for it in items:
            st = Setting.objects.filter(key=it.get("key")).first()
            if st and "value" in it:
                st.value = json.dumps(it["value"]) if not isinstance(it["value"], str) else it["value"]
                st.save(update_fields=["value", "update_time"])
        return ok({"updated": len(items)})
    group = request.GET.get("group", "")
    # 基座接入：凭据只存在于部署环境变量（PRISM_OPEN_*），只读展示，不入库
    if group == "prism":
        return ok([
            {"key": "prism.baseUrl", "value": dj_settings.PRISM_OPEN_BASE_URL, "kind": "readonly", "name": "基座地址", "group": "prism"},
            {"key": "prism.appKey", "value": dj_settings.PRISM_OPEN_APP_KEY, "kind": "readonly", "name": "应用 Key", "group": "prism"},
            {"key": "prism.appSecret", "value": "已配置" if dj_settings.PRISM_OPEN_APP_SECRET else "未配置", "kind": "readonly", "name": "应用 Secret", "group": "prism"},
            {"key": "prism.ssoEnabled", "value": dj_settings.PRISM_SSO_ENABLED, "kind": "readonly", "name": "SSO 登录互通", "group": "prism"},
            {"key": "prism.logMode", "value": dj_settings.PRISM_OPEN_LOG_MODE, "kind": "readonly", "name": "日志回传策略", "group": "prism"},
        ])
    keys = SETTING_GROUPS.get(group, []) if group else [k for ks in SETTING_GROUPS.values() for k in ks]
    rows = []
    for k in keys:
        st = Setting.objects.filter(key=k).first()
        if st:
            rows.append({"key": st.key, "value": st.typed(), "kind": st.kind, "name": st.name, "group": group or "all"})
    return ok(rows)


# ---------- 通知渠道 ----------
def _channel_row(c) -> dict:
    from .services import notify as notify_mod

    return {"id": c.id, "name": c.name, "type": c.type, "enabled": c.enabled,
            "config": notify_mod.mask_config(c.type, json.loads(c.config) if c.config else {}),
            "lastStatus": c.last_status,
            "lastError": c.last_error[:120], "lastSentAt": c.last_sent_at.strftime("%m-%d %H:%M") if c.last_sent_at else None}


@api_view(["GET", "POST"])
@permission_classes([HasPerm("frp:alert:manage")])
def channel_list_create(request):
    from apps.frp.models import NotifyChannel

    if request.method == "POST":
        body = _body(request)
        if not body.get("name") or not body.get("type"):
            raise BizError("SYS.PARAM_INVALID", 422)
        c = NotifyChannel.objects.create(
            name=str(body["name"]), type=str(body["type"]),
            config=json.dumps(body.get("config", {}), ensure_ascii=False), enabled=bool(body.get("enabled", True)))
        return ok(_channel_row(c))
    rows = [_channel_row(c) for c in NotifyChannel.objects.filter(del_flag=0).order_by("id")]
    return ok(rows)


@api_view(["PATCH", "DELETE"])
@permission_classes([HasPerm("frp:alert:manage")])
def channel_detail(request, channel_id):
    from apps.frp.models import NotifyChannel

    c = NotifyChannel.objects.filter(id=channel_id, del_flag=0).first()
    if c is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    if request.method == "DELETE":
        c.delete()
        return ok({"id": channel_id, "deleted": True})
    body = _body(request)
    if "name" in body:
        c.name = str(body["name"])
    if "type" in body:
        c.type = str(body["type"])
    if "config" in body:
        c.config = json.dumps(body["config"], ensure_ascii=False)
    if "enabled" in body:
        c.enabled = bool(body["enabled"])
    c.save()
    return ok(_channel_row(c))


@api_view(["POST"])
@permission_classes([HasPerm("frp:alert:manage")])
def channel_test(request, channel_id):
    """测试发送：webhook/邮件/机器人真发一条消息，结果记 fm_notify_log。"""
    import time

    from apps.frp.models import NotifyChannel, NotifyLog
    from .services.notify import load_config, send_text

    c = NotifyChannel.objects.filter(id=channel_id, del_flag=0).first()
    if c is None:
        raise BizError("COMMON.NOT_FOUND", 404)
    start = time.monotonic()
    ok_flag, err = send_text(c, "测试消息：通知渠道已打通",
                             f"渠道「{c.name}」（{c.type}）配置有效。收到本条即代表投递链路正常。")
    if not load_config(c):
        ok_flag, err = False, "渠道配置为空"
    cost = int((time.monotonic() - start) * 1000)
    c.last_status = "ok" if ok_flag else "failed"
    c.last_error = err
    c.last_sent_at = timezone.now()
    c.save(update_fields=["last_status", "last_error", "last_sent_at", "update_time"])
    NotifyLog.objects.create(channel=c, status="ok" if ok_flag else "failed", error=err[:255], cost_ms=cost)
    return ok({"ok": ok_flag, "error": err, "costMs": cost})


# ---------- 指标 / 可用率 ----------
@api_view(["GET"])
@permission_classes([HasPerm("frp:monitor:view")])
def monitor_series(request):
    """采样序列：?target_type=tunnel&target_id=1&metric=tunnel_up&hours=24"""
    from apps.frp.models import MetricSample

    tt = request.GET.get("target_type", "tunnel")
    tid = request.GET.get("target_id", "")
    metric = request.GET.get("metric", "tunnel_up")
    hours = min(int(request.GET.get("hours", 24) or 24), 48)
    since = timezone.now() - timezone.timedelta(hours=hours)
    qs = MetricSample.objects.filter(target_type=tt, metric=metric, sampled_at__gte=since).order_by("sampled_at")
    if tid:
        qs = qs.filter(target_id=str(tid))
    return ok({"points": [{"t": x.sampled_at.strftime("%H:%M"), "v": x.val} for x in qs[:500]]})


@api_view(["GET"])
@permission_classes([HasPerm("frp:monitor:view")])
def monitor_availability(request):
    from apps.frp.services.metrics import availability_by_tunnel

    return ok(availability_by_tunnel(days=1))


# ---------- 实例监控曲线 / 跨实例事件流 ----------
@api_view(["GET"])
@permission_classes([HasPerm("frp:monitor:view")])
def instance_monitor(request, instance_id):
    """实例与隧道的采样序列（增强模式 30s 采样）：供详情页监控曲线。"""
    from apps.frp.models import MetricSample, Tunnel

    i = _instance_or_404(instance_id)
    since = timezone.now() - timezone.timedelta(hours=24)
    series: dict[str, list] = {}
    for metric in ("inst_up", "proc_cpu", "proc_mem"):
        rows = (MetricSample.objects.filter(target_type="instance", target_id=str(i.id),
                                            metric=metric, sampled_at__gte=since).order_by("sampled_at"))
        series[metric] = [{"t": x.sampled_at.strftime("%H:%M"), "v": x.val} for x in rows]
    for t in Tunnel.objects.filter(instance=i, del_flag=0):
        rows = (MetricSample.objects.filter(target_type="tunnel", target_id=str(t.id),
                                            metric="tunnel_up", sampled_at__gte=since).order_by("sampled_at"))
        series[f"tunnel:{t.name}"] = [{"t": x.sampled_at.strftime("%H:%M"), "v": x.val} for x in rows]
    return ok({"series": series,
               "note": "采样自 engine 30s 巡检：inst_up/可用性(0-1)、proc_cpu/进程CPU%、proc_mem/进程内存MB"})


@api_view(["GET"])
@permission_classes([HasPerm("frp:monitor:view")])
def monitor_events(request):
    """跨实例最近事件流（仪表盘时间线）。"""
    from apps.frp.models import InstanceEvent

    rows = [{"id": e.id, "time": e.occurred_at.strftime("%m-%d %H:%M:%S"), "level": e.level,
             "kind": e.kind, "code": e.code, "instance": e.instance.name, "msg": e.message}
            for e in InstanceEvent.objects.select_related("instance").order_by("-occurred_at")[:15]]
    return ok(rows)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def engine_status(request):
    """布局侧栏/铃铛用的轻量状态：engine 心跳 + 告警 firing 数。"""
    alive = _engine_alive()
    hb = EngineHeartbeat.objects.first()
    firing = AlertEvent.objects.filter(state__in=("firing", "acknowledged")).count()
    return ok({"alive": alive,
               "hbAt": hb.hb_at.strftime("%m-%d %H:%M:%S") if hb else None,
               "pid": hb.pid if hb else None,
               "alertsFiring": firing})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def stream_status(request):
    """SSE 状态流：engine 心跳 + 告警数 + 最近事件，5 秒一帧，替代布局/仪表盘轮询。"""
    import time as _t

    from django.http import StreamingHttpResponse

    def frame() -> str:
        alive = _engine_alive()
        hb = EngineHeartbeat.objects.first()
        evs = (InstanceEvent.objects.select_related("instance").order_by("-occurred_at")[:8])
        payload = json.dumps({
            "engine": {"alive": alive,
                       "hbAt": hb.hb_at.strftime("%m-%d %H:%M:%S") if hb else None,
                       "pid": hb.pid if hb else None},
            "alertsFiring": AlertEvent.objects.filter(state__in=("firing", "acknowledged")).count(),
            "events": [{"id": e.id, "time": e.occurred_at.strftime("%m-%d %H:%M:%S"), "level": e.level,
                        "kind": e.kind, "code": e.code, "instance": e.instance.name, "msg": e.message}
                       for e in evs],
        }, ensure_ascii=False)
        return f"data: {payload}\n\n"

    def gen():
        yield "retry: 5000\n\n"
        while True:
            try:
                yield frame()
            except Exception:
                yield f'data: {json.dumps({"engine": {"alive": False, "hbAt": None, "pid": None}, "alertsFiring": 0, "events": []}, ensure_ascii=False)}\n\n'
            _t.sleep(5)

    resp = StreamingHttpResponse(gen(), content_type="text/event-stream")
    resp["Cache-Control"] = "no-cache"
    resp["X-Accel-Buffering"] = "no"
    return resp
