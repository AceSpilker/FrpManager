"""认证服务：图形验证码（SVG，零依赖）、登录锁定、JWT 签发（带 prism_sid）。"""
import base64
import hashlib
import io
import random
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.cache import cache
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

FAIL_KEY = "frpmgr:login:fails:{username}"


# ---------- 图形验证码 ----------
def _rand_text(n: int = 4) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(random.SystemRandom().choice(alphabet) for _ in range(n))


def gen_captcha() -> dict:
    """生成 {key, image}；image 为 data:image/svg+xml;base64。答案存缓存。"""
    text = _rand_text()
    key = secrets.token_hex(12)
    parts = []
    x = 14
    for ch in text:
        y = 22 + random.randint(-5, 5)
        rot = random.randint(-16, 16)
        color = "#{:02x}{:02x}{:02x}".format(random.randint(10, 90), random.randint(60, 130), random.randint(120, 190))
        parts.append(
            f'<text x="{x}" y="{y}" font-family="monospace" font-size="26" font-weight="700" '
            f'fill="{color}" transform="rotate({rot} {x} {y})">{ch}</text>'
        )
        x += 24
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="44" viewBox="0 0 120 44">'
        '<rect width="120" height="44" fill="#f2f6fa"/>'
        '<path d="M0 32 Q 30 24 60 32 T 120 30" stroke="#c7d4e0" fill="none"/>'
        '<path d="M0 14 Q 36 20 72 12 T 120 16" stroke="#d5e2ee" fill="none"/>'
        + "".join(parts) + "</svg>"
    )
    cache.set(
        f"frpmgr:captcha:{key}", hashlib.sha256(text.encode()).hexdigest(),
        settings.CAPTCHA_TTL_SECONDS,
    )
    image = "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()
    return {"key": key, "image": image}


def check_captcha(key: str, code: str) -> bool:
    cache_key = f"frpmgr:captcha:{key or ''}"
    expect = cache.get(cache_key)
    cache.delete(cache_key)          # 一次性
    if not expect or not code:
        return False
    return hashlib.sha256(code.strip().upper().encode()).hexdigest() == expect


# ---------- 登录锁定 ----------
def _fail_key(username: str) -> str:
    return FAIL_KEY.format(username=username.lower())


def register_login_failure(username: str) -> bool:
    """记一次失败；返回是否已达到锁定阈值。"""
    key = _fail_key(username)
    fails = (cache.get(key) or 0) + 1
    cache.set(key, fails, settings.LOGIN_LOCK_MINUTES * 60)
    return fails >= settings.LOGIN_MAX_FAILS


def is_locked(username: str) -> bool:
    return bool(cache.get(_fail_key(username)))


def clear_login_failures(username: str) -> None:
    cache.delete(_fail_key(username))


# ---------- JWT ----------
def issue_tokens(user, prism_sid: str = "") -> dict:
    refresh = RefreshToken.for_user(user)
    if prism_sid:
        refresh["prism_sid"] = prism_sid
    return {"token": str(refresh.access_token), "refreshToken": str(refresh)}


def blacklist_token(refresh_token: str) -> bool:
    """登出：把 refresh 令牌的 jti 拉黑 7 天（黑名单用缓存实现，M0 不引表）。"""
    try:
        from rest_framework_simplejwt.tokens import RefreshToken

        token = RefreshToken(refresh_token)
        cache.set(f"frpmgr:jwt:bl:{token['jti']}", 1, 7 * 24 * 3600)
        return True
    except Exception:
        return False


def token_blacklisted(refresh_jti: str) -> bool:
    return bool(cache.get(f"frpmgr:jwt:bl:{refresh_jti}"))


def record_login(request, username: str, way: str, ok: bool, msg_code: str = "") -> None:
    from .models import LoginLog

    LoginLog.objects.create(
        username=username[:64], way=way, ok=ok, msg_code=msg_code[:64],
        ip=client_ip(request), user_agent=(request.META.get("HTTP_USER_AGENT") or "")[:250],
    )
    if ok:
        clear_login_failures(username)


def client_ip(request) -> str:
    fwd = request.META.get("HTTP_X_FORWARDED_FOR", "")
    return (fwd.split(",")[0] if fwd else request.META.get("REMOTE_ADDR", "")).strip()
