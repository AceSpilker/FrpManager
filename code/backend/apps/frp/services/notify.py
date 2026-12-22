"""通知渠道统一投递：webhook / SMTP 邮件 / 企业微信·钉钉机器人（docs/api.html · 通知渠道）。"""
from __future__ import annotations

import json
import smtplib
import urllib.request
from email.header import Header
from email.mime.text import MIMEText

from apps.frp.models import NotifyChannel


def load_config(channel: NotifyChannel) -> dict:
    try:
        return json.loads(channel.config) if channel.config else {}
    except Exception:
        return {}


def send_text(channel: NotifyChannel, title: str, body: str) -> tuple[bool, str]:
    """按渠道类型真发一条文本消息；返回 (ok, error)。任何异常都收拢为 error 字符串。"""
    cfg = load_config(channel)
    try:
        text = f"{title}\n{body}"
        if channel.type == "webhook":
            return _webhook(cfg, {"text": text})
        if channel.type in ("wecom", "dingtalk"):
            return _webhook(cfg, {"msgtype": "text", "text": {"content": text}})
        if channel.type == "email":
            return _email(cfg, title, body)
        return False, "暂不支持该渠道类型"
    except Exception as exc:
        return False, str(exc)[:200]


def _webhook(cfg: dict, payload: dict) -> tuple[bool, str]:
    if not cfg.get("url"):
        return False, "未配置 Webhook 地址"
    req = urllib.request.Request(cfg["url"], data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    urllib.request.urlopen(req, timeout=8)
    return True, ""


def _email(cfg: dict, title: str, body: str) -> tuple[bool, str]:
    host, user, password = cfg.get("host"), cfg.get("username"), cfg.get("password")
    to = [x.strip() for x in (cfg.get("to") or "").split(",") if x.strip()]
    if not (host and user and password and to):
        return False, "SMTP 配置不完整（需要 host / username / password / to）"
    port = int(cfg.get("port") or 465)
    sender = cfg.get("from") or user
    msg = MIMEText(f"{title}\n\n{body}", "plain", "utf-8")
    msg["Subject"] = Header(f"[FrpManager] {title}", "utf-8")
    msg["From"] = sender
    msg["To"] = ", ".join(to)
    if port == 465:
        smtp: smtplib.SMTP = smtplib.SMTP_SSL(host, port, timeout=10)
    else:
        smtp = smtplib.SMTP(host, port, timeout=10)
        smtp.starttls()
    try:
        smtp.login(user, password)
        smtp.sendmail(sender, to, msg.as_string())
    finally:
        smtp.quit()
    return True, ""


def mask_config(channel_type: str, cfg: dict) -> dict:
    """对外展示时打码敏感字段（密码不出库）。"""
    out = dict(cfg)
    if channel_type == "email" and out.get("password"):
        out["password"] = "******"
    return out
