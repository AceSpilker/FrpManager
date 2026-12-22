"""内置告警规则与评估器（docs/monitoring.html）：触发即写事件、恢复自动判定。"""
from __future__ import annotations

import json

from django.utils import timezone

from apps.frp.models import AlertEvent, AlertRule, Instance, InstanceEvent, Tunnel

BUILTIN_RULES = [
    ("instance_not_running", "实例未运行", "critical", "期望保持运行的实例不在「运行中 / 重连中」"),
    ("instance_login_failed", "登录失败", "critical", "登录状态为 LOGIN_FAILED"),
    ("tunnel_offline", "隧道离线", "critical", "隧道状态为离线 / 启动被拒 / 健康检查失败"),
    ("local_service_down", "本地服务未监听", "warn", "隧道在线但本地端口连不上"),
    ("node_unreachable", "节点不可达", "critical", "frps 地址 TCP 探测连续失败"),
    ("config_drift", "配置原件变动", "warn", "漂移巡检发现库内记录与数据目录里的原件不一致"),
]


def seed_rules() -> int:
    """按 code 对齐内置规则（幂等，init_data 与升级时调用）。返回新建数。"""
    created = 0
    for code, name, sev, desc in BUILTIN_RULES:
        _, created_ = AlertRule.objects.get_or_create(
            code=code, defaults={"name": name, "severity": sev, "cond": desc, "enabled": True})
        created += int(created_)
    return created


def _silenced(target: str) -> bool:
    from apps.frp.models import AlertSilence

    now = timezone.now()
    for s in AlertSilence.objects.filter(until__gt=now, del_flag=0):
        try:
            m = json.loads(s.match)
        except Exception:
            continue
        if m.get("target") in (None, "", target) or target.startswith(str(m.get("target") or "")):
            return True
    return False


def _notify_channels(title: str, detail: str, severity: str) -> None:
    """逐启用渠道真发 webhook（文本 POST）；每渠道最小间隔 5 分钟，结果记 fm_notify_log。"""
    import time as _time
    import urllib.request

    from apps.frp.models import NotifyChannel, NotifyLog

    for c in NotifyChannel.objects.filter(enabled=True, del_flag=0):
        try:
            cfg = json.loads(c.config) if c.config else {}
        except Exception:
            cfg = {}
        if not cfg.get("url"):
            continue
        start = _time.monotonic()
        ok_flag, err = True, ""
        try:
            req = urllib.request.Request(cfg["url"], data=json.dumps(
                {"text": f"[FrpManager][{severity}] {title}\n{detail}"}).encode(),
                headers={"Content-Type": "application/json"})
            urllib.request.urlopen(req, timeout=8)
        except Exception as exc:
            ok_flag, err = False, str(exc)[:200]
        NotifyLog.objects.create(channel=c, status="ok" if ok_flag else "failed", error=err[:255],
                                 cost_ms=int((_time.monotonic() - start) * 1000))
        c.last_status = "ok" if ok_flag else "failed"
        c.last_error = err[:255]
        c.last_sent_at = now
        c.save(update_fields=["last_status", "last_error", "last_sent_at", "update_time"])


def _fire(rule: AlertRule, fingerprint: str, title: str, detail: str,
          target_type: str, target_id: str) -> None:
    now = timezone.now()
    open_ev = AlertEvent.objects.filter(fingerprint=fingerprint, state__in=("firing", "acknowledged")).first()
    if open_ev:
        # 最小通知间隔 5 分钟（docs/monitoring.html · 通知策略）
        gap = (now - open_ev.last_fired_at).total_seconds()
        if gap >= 300:
            _notify_channels(f"[{rule.severity}] {title}", detail, rule.severity)
            open_ev.last_fired_at = now
            open_ev.notify_count += 1
            open_ev.save(update_fields=["last_fired_at", "notify_count"])
        return
    _notify_channels(f"[{rule.severity}] {title}", detail, rule.severity)
    AlertEvent.objects.create(
        rule=rule, fingerprint=fingerprint, severity=rule.severity, state="firing",
        title=title, detail=detail[:512], target_type=target_type, target_id=target_id[:64],
        notify_count=1,
    )


def _resolve(rule: AlertRule, fingerprint: str) -> None:
    now = timezone.now()
    AlertEvent.objects.filter(fingerprint=fingerprint, state__in=("firing", "acknowledged")).update(
        state="resolved", resolved_at=now)


def evaluate() -> dict:
    """一轮评估：引擎每 30 秒调用；返回统计。"""
    stats = {"fired": 0, "resolved": 0}
    rules = {r.code: r for r in AlertRule.objects.filter(enabled=True, del_flag=0)}

    # 1) 实例未运行 / 登录失败
    for i in Instance.objects.filter(enabled=True, del_flag=0):
        rule = rules.get("instance_not_running")
        if rule and i.state not in ("RUNNING", "RECONNECTING", "STARTING"):
            fp = f"instance_not_running:instance:{i.id}"
            if not _silenced(f"instance:{i.id}"):
                _fire(rule, fp, "实例未运行", i.name, "instance", str(i.id))
                stats["fired"] += 1
        else:
            _resolve(rules.get("instance_not_running"), f"instance_not_running:instance:{i.id}")
            stats["resolved"] += 1
        rule_login = rules.get("instance_login_failed")
        if rule_login and i.login_state == "LOGIN_FAILED":
            fp = f"instance_login_failed:instance:{i.id}"
            if not _silenced(f"instance:{i.id}"):
                _fire(rule_login, fp, "登录失败", i.name, "instance", str(i.id))
                stats["fired"] += 1
        else:
            _resolve(rule_login, f"instance_login_failed:instance:{i.id}")

    # 2) 隧道离线
    rule_t = rules.get("tunnel_offline")
    for t in Tunnel.objects.filter(del_flag=0, enabled_in_config=True).select_related("instance"):
        if rule_t and t.status in ("OFFLINE", "START_ERROR", "CHECK_FAILED"):
            fp = f"tunnel_offline:tunnel:{t.id}"
            if not _silenced(f"tunnel:{t.id}"):
                _fire(rule_t, fp, "隧道离线", f"{t.name}（{t.instance.name}）", "tunnel", str(t.id))
                stats["fired"] += 1
        elif rule_t:
            _resolve(rule_t, f"tunnel_offline:tunnel:{t.id}")

    # 3) 节点不可达
    rule_n = rules.get("node_unreachable")
    from apps.frp.models import Node

    for n in Node.objects.filter(del_flag=0):
        if rule_n and n.status == "unreachable":
            fp = f"node_unreachable:node:{n.id}"
            if not _silenced(f"node:{n.id}"):
                _fire(rule_n, fp, "节点不可达", f"{n.name}（{n.host}:{n.port}）", "node", str(n.id))
                stats["fired"] += 1
        elif rule_n:
            _resolve(rule_n, f"node_unreachable:node:{n.id}")

    # 4) 配置原件漂移
    rule_d = rules.get("config_drift")
    from apps.frp.models import ConfigVersion

    for v in ConfigVersion.objects.filter(drift=True, del_flag=0):
        if rule_d:
            fp = f"config_drift:config:{v.config_id}"
            if not _silenced(f"config:{v.config_id}"):
                _fire(rule_d, fp, "配置原件变动", f"{v.config.name}（v{v.version_no}）", "config", str(v.config_id))
                stats["fired"] += 1
    return stats
