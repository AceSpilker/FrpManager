"""极简 .env 加载器：不引入 python-dotenv，键值对按行解析，# 后为注释。"""
from pathlib import Path


def load_env(*paths: str) -> dict[str, str]:
    loaded: dict[str, str] = {}
    for p in paths:
        f = Path(p)
        if not f.exists():
            continue
        for raw in f.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, val = line.partition("=")
            key, val = key.strip(), val.strip()
            # 行内注释（值里不包含 # 的情况）
            if val and " #" in val and not val.startswith("#"):
                val = val.split(" #", 1)[0].strip()
            loaded.setdefault(key, val)
    return loaded


PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV = load_env(str(PROJECT_ROOT / ".env"), str(PROJECT_ROOT.parent.parent / ".env"))
