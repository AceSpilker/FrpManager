"""生成凭证加密主密钥（AES-256-GCM 用的 32 字节），0600 权限，已存在时不覆盖。"""
import os
import secrets
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from config.settings.base import FRPM_MASTER_KEY_FILE


class Command(BaseCommand):
    help = "生成主密钥文件（0600），已存在则跳过；请离线备份"

    def handle(self, *args, **options):
        path = Path(FRPM_MASTER_KEY_FILE)
        if path.exists():
            self.stdout.write(self.style.WARNING(f"主密钥已存在，跳过：{path}"))
            return
        path.parent.mkdir(parents=True, exist_ok=True)
        key = secrets.token_bytes(32)
        path.write_bytes(key)
        os.chmod(path, 0o600)
        self.stdout.write(self.style.SUCCESS(f"主密钥已写入 {path}（0600）。请立即离线备份；丢失后密文不可解。"))
