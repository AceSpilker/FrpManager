"""极简 TOML 生成器：覆盖 frp 配置实际用到的类型（str/int/bool/list/dict/[[tables]]）。"""
from __future__ import annotations


def _fmt_scalar(v) -> str:
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    s = str(v).replace("\\", "\\\\").replace('"', '\\"')
    return f'"{s}"'


def _fmt_value(v) -> str:
    if isinstance(v, list):
        return "[" + ", ".join(_fmt_value(x) for x in v) + "]"
    return _fmt_scalar(v)


def dumps(tree: dict) -> str:
    out: list[str] = []

    def _has_scalar(d: dict) -> bool:
        return any(not isinstance(v, dict) for v in d.values())

    def write_table(d: dict, prefix: str) -> None:
        simple = {k: v for k, v in d.items() if not isinstance(v, dict) or k == "auth"}
        nested = {k: v for k, v in d.items() if isinstance(v, dict) and k != "auth"}
        # auth 是普通的点分小节，一起输出
        for k, v in d.items():
            if k in ("proxies", "visitors"):
                nested.pop(k, None) if k in nested else None
        first = True
        for k, v in d.items():
            if k in ("proxies", "visitors"):
                continue
            if isinstance(v, dict):
                if not _has_scalar(v):
                    # 纯嵌套小节：不输出本节头，直接递归输出子节（如 transport.tls）
                    _write_plain(v, (f"{prefix}{k}." if prefix else f"{k}."))
                    first = False
                    continue
                header = f"[{prefix}{k}]" if prefix else f"[{k}]"
                if not first:
                    out.append("")
                out.append(header)
                _write_plain(v, "")
                first = False
            else:
                out.append(f"{k} = {_fmt_value(v)}")

    def _write_plain(d: dict, prefix: str) -> None:
        for k, v in d.items():
            if isinstance(v, dict):
                if not _has_scalar(v):
                    _write_plain(v, f"{prefix}{k}.")
                    continue
                out.append("")
                out.append(f"[{prefix}{k}]")
                _write_plain(v, f"{prefix}{k}.")
            else:
                out.append(f"{k} = {_fmt_value(v)}")

    def write_arrays(d: dict) -> None:
        for k, v in d.items():
            if k in ("proxies", "visitors") and isinstance(v, list):
                for item in v:
                    out.append("")
                    out.append(f"[[{k}]]")
                    for ik, iv in item.items():
                        if isinstance(iv, dict):
                            out.append(f"{ik} = {{ " + ", ".join(f"{dk} = {_fmt_value(dv)}" for dk, dv in iv.items()) + " }")
                        else:
                            out.append(f"{ik} = {_fmt_value(iv)}")

    # 顺序：顶层标量 → 顶层子表（含 auth 等）→ [[proxies]] / [[visitors]]
    for k, v in tree.items():
        if k not in ("proxies", "visitors") and not isinstance(v, dict):
            out.append(f"{k} = {_fmt_value(v)}")
    for k, v in tree.items():
        if k not in ("proxies", "visitors") and isinstance(v, dict):
            if not any(not isinstance(x, dict) for x in v.values()):
                # 纯嵌套小节：直接输出子节，避免空的 [transport] 头
                _write_plain(v, f"{k}.")
                continue
            out.append("")
            out.append(f"[{k}]")
            _write_plain(v, f"{k}.")
    write_arrays(tree)
    return "\n".join(out).rstrip() + "\n"
