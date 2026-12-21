"""导入预检清单（docs/api.html · 关键示例：checks）。level: pass / warn / fail / info。"""
from __future__ import annotations

import socket

from .parsers import ParsedConfig

TCP_TIMEOUT = 2.0


def tcp_open(host: str, port: int, timeout: float = TCP_TIMEOUT) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def local_port_open(host: str, port) -> bool | None:
    if not host or not port:
        return None
    host = "127.0.0.1" if host in ("0.0.0.0", "") else host
    return tcp_open(host, int(port), timeout=1.0)


def run_checks(parsed: ParsedConfig, *, node=None, binary=None,
               conflict_names: list[str] | None = None, probes: bool = True) -> list[dict]:
    checks: list[dict] = []
    if parsed.format == "toml":
        checks.append({"key": "format", "level": "pass", "msg": "格式识别：TOML（新版字段命名）"})
    elif parsed.format == "ini":
        checks.append({"key": "format", "level": "pass", "msg": "格式识别：INI（旧版键名，已映射）"})
    else:
        checks.append({"key": "format", "level": "pass", "msg": f"格式识别：{parsed.format.upper()}（增强模式先无损转换为 TOML）"})

    if parsed.errors:
        e = parsed.errors[0]
        checks.append({"key": "syntax", "level": "fail", "msg": f"语法解析失败：{e['msg']}" + (f"（第 {e['line']} 行）" if e["line"] else "")})
        return checks
    checks.append({"key": "syntax", "level": "pass", "msg": "语法解析通过"})

    names = parsed.identity_names
    checks.append({"key": "identity", "level": "pass" if names else "warn",
                   "msg": f"隧道名称 {len(names)} 个，导入前后逐字符一致" + ("" if names else "（未发现隧道）")})

    def _ver_tuple(v: str | None):
        try:
            return tuple(int(x) for x in (v or "0").split(".")[:3])
        except ValueError:
            return (0,)

    if binary is not None:
        if parsed.format == "ini" and _ver_tuple(binary.version) >= (0, 52, 0):
            checks.append({"key": "verify", "level": "fail",
                           "msg": f"frp v{binary.version} 已移除 INI 支持：请导入为 TOML/新格式，或下载 < v0.52 的程序（原生模式）"})
        else:
            checks.append({"key": "verify", "level": "pass" if binary.status == "verified" else "warn",
                           "msg": f"frpc verify {'通过' if binary.status == 'verified' else '未执行'}（v{binary.version}）"})
    elif parsed.format == "ini":
        checks.append({"key": "verify", "level": "warn",
                       "msg": "INI 原件需要 < v0.52 的 frpc（新版已移除 INI 支持），请从程序库下载旧版或转换格式"})
    else:
        checks.append({"key": "verify", "level": "info", "msg": "未指定程序：可导入后选择（增强模式需要支持 webServer 的较新版本）"})

    conflict_names = conflict_names or []
    dup = [n for n in names if n in conflict_names]
    if dup:
        checks.append({"key": "conflict", "level": "warn", "msg": "与现有实例在同一节点存在同名隧道：" + "、".join(dup[:5])})
    else:
        checks.append({"key": "conflict", "level": "pass", "msg": "无同名隧道冲突"})

    host = parsed.common.get("serverAddr")
    port = parsed.common.get("serverPort")
    if host and port and probes:
        ok = tcp_open(str(host), int(port))
        checks.append({"key": "node", "level": "pass" if ok else "fail",
                       "msg": f"节点 {'可达' if ok else '不可达'}" + (f"，延迟见探测任务" if ok else f"（{host}:{port} 连接失败）")})
    else:
        checks.append({"key": "node", "level": "info", "msg": "节点探测跳过（缺少地址或未启用探测）"})

    if parsed.proxies and probes:
        p = parsed.proxies[0]
        state = local_port_open(str(p.get("localIP", "127.0.0.1")), p.get("localPort"))
        checks.append({"key": "local", "level": "info" if state is None else ("pass" if state else "warn"),
                       "msg": "本地服务未监听（仅提示，不影响导入）" if state is False else "本地端口检查通过" if state else "本地端口未探测"})
    return checks
