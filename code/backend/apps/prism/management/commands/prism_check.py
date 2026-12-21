"""基座连通自检：优先用 SDK 自带的 check()；未装 SDK 时退化为 HTTP 探测。"""
from django.core.management.base import BaseCommand

from apps.common.prism_auth import sdk_available


class Command(BaseCommand):
    help = "基座连通自检（配置、可达性、SSO 登记）"

    def handle(self, *args, **options):
        if sdk_available():
            from prism_open.management import check

            result = check(verbose=True)
            ok = all(bool(v) for v in result.values()) if isinstance(result, dict) else bool(result)
            self.stdout.write(self.style.SUCCESS("prism_check 通过") if ok else self.style.ERROR("prism_check 未全部通过，见上方分步结果"))
            return
        # 无 SDK：退化探测
        from django.conf import settings

        import urllib.request

        base = settings.PRISM_OPEN_BASE_URL.rstrip("/")
        url = f"{base}/api/v1/open/sso/authorize/"
        self.stdout.write(f"prism-open SDK 未安装（pip install -e BasicFramework/sdk/python），退化探测：\n  GET {url}")
        try:
            with urllib.request.urlopen(url, timeout=5) as resp:
                self.stdout.write(self.style.SUCCESS(f"  基座可达：HTTP {resp.status}"))
        except Exception as exc:
            self.stdout.write(self.style.ERROR(f"  基座不可达：{exc}"))
