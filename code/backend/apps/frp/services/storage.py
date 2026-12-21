"""配置原件存储：var/configs/<config_id>/v<no>/original.<ext>，0600。"""
from __future__ import annotations

import os
from pathlib import Path

from django.conf import settings


def save_original(config_id: int, version_no: int, filename: str, content: bytes) -> str:
    ext = (filename.rsplit(".", 1)[-1] if "." in filename else "toml").lower()
    rel = Path("configs") / str(config_id) / f"v{version_no}" / f"original.{ext}"
    full = Path(settings.FRPM_DATA_DIR) / rel
    full.parent.mkdir(parents=True, exist_ok=True)
    full.write_bytes(content)
    os.chmod(full, 0o600)
    return str(rel)


def read_original(rel_path: str) -> bytes:
    return (Path(settings.FRPM_DATA_DIR) / rel_path).read_bytes()
