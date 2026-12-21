"""派生配置：叠加白名单（[webServer] / [log] / loginFailExit）+ 不变量断言 + 行差异。

不变量：从派生树里剥掉叠加键后，与服务端可见投影必须与原件深度相等
（docs/frp-engine.html · 隧道身份不变量 / 三道校验的第一道）。
"""
from __future__ import annotations

import difflib
import secrets
import string

from .toml_writer import dumps

OVERLAY_TOP_KEYS = ("webServer", "log")          # 可整体覆盖的本地小节
OVERLAY_SCALARS = ("loginFailExit",)             # 顶层标量


def _strip_overlay(tree: dict) -> dict:
    return {k: v for k, v in tree.items() if k not in OVERLAY_TOP_KEYS and k not in OVERLAY_SCALARS}


def projection_invariant_ok(original_tree: dict, derived_tree: dict) -> bool:
    return _strip_overlay(original_tree) == _strip_overlay(derived_tree)


def _rand_password(n: int = 16) -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(n))


def build_derived(original_tree: dict, overlay: dict | None, admin_port: int, admin_user: str = "fm") -> tuple[str, dict]:
    """生成派生树。返回 (toml_text, derived_tree)。先断言不变量，失败抛 ValueError。"""
    import copy

    tree = copy.deepcopy(original_tree)
    overlay = overlay or {}
    ws = {
        "addr": overlay.get("webServerAddr", "127.0.0.1"),
        "port": int(admin_port),
        "user": admin_user,
        "password": overlay.get("webServerPassword") or _rand_password(),
    }
    log = {
        "to": overlay.get("logTo", "console"),
        "level": overlay.get("logLevel") or "info",
        "disablePrintColor": True,
    }
    tree["webServer"] = ws
    tree["log"] = log
    tree["loginFailExit"] = bool(overlay.get("loginFailExit", False))

    if not projection_invariant_ok(original_tree, tree):
        raise ValueError("不变量校验失败：叠加后服务端可见投影发生变化")
    text = dumps(tree)
    import tomllib

    if tomllib.loads(text) != tree:
        raise ValueError("无损转换断言失败：TOML 写出后 round-trip 与内存树不一致")
    return text, tree


def diff_lines(original_text: str, derived_text: str) -> list[dict]:
    """行差异：kind = ctx/add/del/note。

    note = 被丢弃的注释 / 空行：tomllib 不保留注释，派生是重写件，注释不参与
    「服务端可见差异」（docs/frp-engine.html · 三道校验只比对服务端可见投影）。
    """
    out = []
    for line in difflib.ndiff(original_text.splitlines(), derived_text.splitlines()):
        if line.startswith("+ "):
            out.append({"kind": "add", "text": line[2:]})
        elif line.startswith("- "):
            text = line[2:]
            if not text.strip() or text.strip().startswith("#"):
                out.append({"kind": "note", "text": text})
            else:
                out.append({"kind": "del", "text": text})
        elif line.startswith("? "):
            continue
        else:
            out.append({"kind": "ctx", "text": line[2:] if line.startswith("  ") else line})
    return out
