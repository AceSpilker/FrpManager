"""URL 下载（导入向导“从 URL 下载”）：带 SSRF 防护（docs/security.html · 从 URL 导入的 SSRF 防护）。"""
from __future__ import annotations

import ipaddress
import socket
import urllib.parse
import urllib.request

MAX_BYTES = 2 * 1024 * 1024
MAX_REDIRECTS = 3
TIMEOUT = 10
USER_AGENT = "FrpManager/0.1 (+https://github.com/AceSpilker/FrpManager)"


class FetchError(Exception):
    pass


def _check_host(host: str) -> None:
    """域名解析后逐 IP 校验：拒绝环回 / 私网 / 链路本地 / 保留段（拦云元数据 169.254.169.254）。"""
    try:
        infos = socket.getaddrinfo(host, None)
    except OSError as exc:
        raise FetchError(f"域名解析失败：{exc}") from exc
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_loopback or ip.is_private or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise FetchError(f"目标地址指向内网 / 保留段（{ip}），已拦截")


def _fetch_once(url: str) -> tuple[bytes, str]:
    if not url.lower().startswith(("http://", "https://")):
        raise FetchError("仅支持 http/https")

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: N802
            return None

    opener = urllib.request.build_opener(NoRedirect)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        resp = opener.open(req, timeout=TIMEOUT)
    except urllib.error.HTTPError as exc:
        if exc.status in (301, 302, 303, 307, 308):
            location = exc.headers.get("Location", "")
            return None, location
        raise FetchError(f"下载失败：HTTP {exc.code}") from exc
    except Exception as exc:
        raise FetchError(f"下载失败：{exc}") from exc
    data = resp.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise FetchError("内容超过 2MB 上限")
    return data, ""


def fetch_url(url: str) -> bytes:
    """逐跳校验的重定向下载（每跳都过 _check_host）。"""
    current = url
    for _ in range(MAX_REDIRECTS + 1):
        host = urllib.parse.urlsplit(current).hostname or ""
        if not host:
            raise FetchError("URL 缺少主机名")
        _check_host(host)
        data, location = _fetch_once(current)
        if data is None:
            if not location:
                raise FetchError("重定向缺少 Location")
            current = urllib.parse.urljoin(current, location)
            continue
        return data
    raise FetchError(f"重定向超过 {MAX_REDIRECTS} 次")
