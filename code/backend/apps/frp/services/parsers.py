"""四格式解析 → 归一化结构（docs/frp-engine.html · 配置模型）。

归一化后的树采用 frp 新版（camelCase）键名；INI 走键名映射。
 tunnels 取 [[proxies]] / [[visitors]]（INI 为 [proxy.*] / [visitor.*] 段）。
"""
from __future__ import annotations

import configparser
import json
import tomllib
from dataclasses import dataclass, field

import yaml

FORMATS = ("toml", "ini", "yaml", "json")

# INI（旧版键名）→ 新版 camelCase 的映射（docs/frp-engine.html · 已核实的 frpc 事实）
INI_KEY_MAP = {
    "server_addr": "serverAddr",
    "server_port": "serverPort",
    "user": "user",
    "token": "auth.token",
    "auth_token": "auth.token",
    "tls_enable": "transport.tls.enable",
    "protocol": "protocol",
    "login_fail_exit": "loginFailExit",
    "log_level": "log.level",
    "log_file": "log.to",
    "heartbeat_interval": "transport.heartbeatInterval",
    "vhost_http_port": "vhostHTTPPort",
    "subdomain_host": "subdomainHost",
}
INI_PROXY_MAP = {
    "local_ip": "localIP",
    "local_port": "localPort",
    "remote_port": "remotePort",
    "custom_domains": "customDomains",
    "subdomain": "subdomain",
    "plugin": "plugin",
    "type": "type",
}


@dataclass
class ParsedConfig:
    format: str
    tree: dict = field(default_factory=dict)          # 归一化后的完整树（camelCase）
    errors: list = field(default_factory=list)        # [{line, msg}] 语法错误
    identity_names: list = field(default_factory=list)

    @property
    def common(self) -> dict:
        out = {
            "serverAddr": self.tree.get("serverAddr", ""),
            "serverPort": self.tree.get("serverPort"),
            "user": self.tree.get("user", ""),
            "authMethod": (self.tree.get("auth") or {}).get("method", "token"),
            "hasToken": bool((self.tree.get("auth") or {}).get("token")),
            "tls": bool(((self.tree.get("transport") or {}).get("tls") or {}).get("enable", False)),
            "protocol": self.tree.get("protocol", "tcp"),
        }
        return out

    @property
    def proxies(self) -> list[dict]:
        return self.tree.get("proxies", []) or []

    @property
    def visitors(self) -> list[dict]:
        return self.tree.get("visitors", []) or []

    @property
    def all_tunnels(self) -> list[dict]:
        return self.proxies + self.visitors


def _set_path(tree: dict, dotted: str, value):
    cur = tree
    parts = dotted.split(".")
    for p in parts[:-1]:
        cur = cur.setdefault(p, {})
    cur[parts[-1]] = value


def parse_toml(content: str) -> ParsedConfig:
    try:
        tree = tomllib.loads(content)
        # tomllib 只认 bool/int/str/list/dict，浮点统一转 int 不必要——保持原样
        return ParsedConfig(format="toml", tree=tree)
    except tomllib.TOMLDecodeError as exc:
        msg = str(exc)
        line = 0
        if " line " in msg:
            try:
                line = int(msg.split(" line ")[1].split(",")[0])
            except Exception:
                line = 0
        return ParsedConfig(format="toml", errors=[{"line": line, "msg": msg}])


def parse_json(content: str) -> ParsedConfig:
    try:
        tree = json.loads(content)
        if not isinstance(tree, dict):
            raise ValueError("顶层必须是对象")
        return ParsedConfig(format="json", tree=tree)
    except Exception as exc:
        return ParsedConfig(format="json", errors=[{"line": 0, "msg": str(exc)}])


def parse_yaml(content: str) -> ParsedConfig:
    try:
        tree = yaml.safe_load(content)
        if not isinstance(tree, dict):
            raise ValueError("顶层必须是对象")
        return ParsedConfig(format="yaml", tree=tree)
    except yaml.YAMLError as exc:
        mark = getattr(exc, "problem_mark", None)
        line = mark.line + 1 if mark else 0
        return ParsedConfig(format="yaml", errors=[{"line": line, "msg": str(getattr(exc, "problem", exc))}])


def parse_ini(content: str) -> ParsedConfig:
    """INI（旧版）：[common] + [proxy.<name>] / [visitor.<name>]，键名映射到新版。"""
    cp = configparser.ConfigParser(interpolation=None, strict=False)
    cp.optionxform = str  # 保留键名大小写（INI 键全是小写，但保险）
    try:
        cp.read_string(content)
    except configparser.Error as exc:
        return ParsedConfig(format="ini", errors=[{"line": 0, "msg": str(exc)}])

    tree: dict = {}
    if cp.has_section("common"):
        for k, v in cp.items("common"):
            nk = INI_KEY_MAP.get(k, k)
            lv: object = v
            if v.lower() in ("true", "false"):
                lv = v.lower() == "true"
            elif v.lstrip("-").isdigit():
                lv = int(v)
            _set_path(tree, nk, lv)

    def convert_section(prefix: str, kind: str) -> None:
        bucket = tree.setdefault({"proxy": "proxies", "visitor": "visitors"}[kind], [])
        for sec in cp.sections():
            if not sec.startswith(prefix + "."):
                continue
            name = sec[len(prefix) + 1:]
            item: dict = {"name": name}
            for k, v in cp.items(sec):
                nk = INI_PROXY_MAP.get(k, k)
                lv: object = v
                if v.lower() in ("true", "false"):
                    lv = v.lower() == "true"
                elif v.lstrip("-").isdigit():
                    lv = int(v)
                item[nk] = lv
            # custom_domains 逗号分隔
            if cp.has_option(sec, "custom_domains"):
                item["customDomains"] = [d.strip() for d in cp.get(sec, "custom_domains").split(",") if d.strip()]
            if cp.has_option(sec, "plugin"):
                item["plugin"] = cp.get(sec, "plugin")
                item["plugin_params"] = {kk[len("plugin_") :]: vv for kk, vv in cp.items(sec) if kk.startswith("plugin_") and kk != "plugin"}
            bucket.append(item)

    convert_section("proxy", "proxy")
    convert_section("visitor", "visitor")
    return ParsedConfig(format="ini", tree=tree)


def parse_any(filename: str, content: str) -> ParsedConfig:
    lower = (filename or "").lower()
    fmt = None
    if lower.endswith((".toml",)):
        fmt = "toml"
    elif lower.endswith((".ini", ".conf")):
        fmt = "ini"
    elif lower.endswith((".yaml", ".yml")):
        fmt = "yaml"
    elif lower.endswith(".json"):
        fmt = "json"
    if fmt is None:
        # 无扩展名时按内容嗅探
        stripped = content.strip()
        if stripped.startswith("{"):
            fmt = "json"
        elif stripped.startswith("[") or ":" in stripped.splitlines()[0] if stripped else False:
            fmt = "yaml"
        elif "[common]" in stripped or stripped.startswith("["):
            fmt = "ini"
        else:
            fmt = "toml"
    parser = {"toml": parse_toml, "ini": parse_ini, "yaml": parse_yaml, "json": parse_json}[fmt]
    parsed = parser(content)
    if not parsed.errors:
        parsed.identity_names = [f"{parsed.common.get('user') + '.' if parsed.common.get('user') else ''}{t.get('name', '')}" for t in parsed.all_tunnels]
    return parsed


def parse_content_autodetect(content: str, hint_filename: str = "") -> ParsedConfig:
    return parse_any(hint_filename, content)
