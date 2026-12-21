"""frp 官方发布下载（GitHub Releases）+ frpc 解包 + 程序执行（-v / verify）。"""
from __future__ import annotations

import os
import re
import subprocess
import tarfile
import tempfile
import zipfile
from pathlib import Path

REPO = "fatedier/frp"


def release_url(version: str, platform: str, arch: str, mirror: str = "") -> str:
    """frp_<ver>_<os>_<arch>：linux/darwin 为 tar.gz，windows 为 zip。"""
    name = f"frp_{version}_{platform}_{arch}" + (".zip" if platform == "windows" else ".tar.gz")
    base = f"https://github.com/{REPO}/releases/download/v{version}/{name}"
    return f"{mirror.rstrip('/')}/{base}" if mirror else base


def download(url: str, dest: Path, *, on_progress=None, timeout: int = 120) -> Path:
    """流式下载（无 2MB 限制——这是程序包，不是配置）；on_progress(已下载字节)。"""
    import urllib.request

    req = urllib.request.Request(url, headers={"User-Agent": "FrpManager/0.1"})
    with urllib.request.urlopen(req, timeout=timeout) as resp, open(dest, "wb") as f:
        total = int(resp.headers.get("Content-Length") or 0)
        got = 0
        while True:
            chunk = resp.read(256 * 1024)
            if not chunk:
                break
            f.write(chunk)
            got += len(chunk)
            if on_progress:
                on_progress(got, total)
    return dest


def extract_frpc(archive: Path, dest: Path) -> None:
    """从压缩包里解出 frpc 可执行文件（tar.gz 找 frp_*/frpc；zip 找 frp_*/frpc.exe）。"""
    dest.parent.mkdir(parents=True, exist_ok=True)
    if archive.name.endswith(".zip"):
        with zipfile.ZipFile(archive) as z:
            member = next((m for m in z.namelist() if m.split("/")[-1] == "frpc.exe"), None)
            if member is None:
                raise FileNotFoundError("压缩包里没有 frpc.exe")
            dest.write_bytes(z.read(member))
    else:
        with tarfile.open(archive, "r:gz") as t:
            member = next((m for m in t.getmembers() if m.name.split("/")[-1] == "frpc" and m.isfile()), None)
            if member is None:
                raise FileNotFoundError("压缩包里没有 frpc")
            with t.extractfile(member) as src, open(dest, "wb") as f:
                f.write(src.read())
    os.chmod(dest, 0o755)


def run_frpc(binary_path: str, args: list[str], timeout: int = 15) -> tuple[int, str]:
    proc = subprocess.run([binary_path, *args], capture_output=True, text=True, timeout=timeout)
    return proc.returncode, (proc.stdout + proc.stderr).strip()


def frpc_version(binary_path: str) -> str | None:
    """`frpc -v` 输出形如 0.72.1；失败返回 None。"""
    try:
        code, out = run_frpc(binary_path, ["-v"])
        if code != 0:
            return None
        m = re.search(r"(\d+\.\d+\.\d+)", out)
        return m.group(1) if m else None
    except (OSError, subprocess.TimeoutExpired):
        return None


def frpc_verify(binary_path: str, config_path: str) -> tuple[bool, str]:
    """`frpc verify -c <文件>`：退出码 0 即通过（零副作用，docs/frp-engine.html 已核实）。"""
    try:
        code, out = run_frpc(binary_path, ["verify", "-c", config_path])
        return code == 0, out[:2000]
    except (OSError, subprocess.TimeoutExpired) as exc:
        return False, f"执行失败：{exc}"


def latest_stable() -> dict:
    """查询 GitHub 最新稳定版（releases/latest 不含 prerelease）。"""
    import json
    import urllib.request

    req = urllib.request.Request(f"https://api.github.com/repos/{REPO}/releases/latest",
                                 headers={"User-Agent": "FrpManager/0.1"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode())
    return {"version": data["tag_name"].lstrip("v"), "publishedAt": data["published_at"][:10], "name": data.get("name", "")}


def tmp_dir() -> Path:
    from django.conf import settings

    p = Path(settings.FRPM_DATA_DIR) / "tmp"
    p.mkdir(parents=True, exist_ok=True)
    return p


def keep_tmp(p: Path) -> None:  # pragma: no cover
    tempfile.NamedTemporaryFile  # 保留 import 以防后续使用
    del p
