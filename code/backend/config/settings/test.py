"""测试设置：sqlite 内存库 + 快速哈希，不触 NAS。"""
from .base import *  # noqa: F401,F403

DEBUG = False
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
# 测试的数据目录独立于开发（var/test），避免测试写入覆盖开发原件
FRPM_DATA_DIR = BASE_DIR / "var" / "test"
(LOG_DIR := FRPM_DATA_DIR / "logs").mkdir(parents=True, exist_ok=True)
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "test"}}
CELERY_BROKER_URL = "memory://"
LOGGING = {"version": 1, "disable_existing_loggers": False, "root": {"handlers": [], "level": "CRITICAL"}}
PRISM_OPEN_APP_SECRET = "test-secret"
PRISM_OPEN_BASE_URL = ""   # 测试里不连基座；需要基座行为的用例自行覆盖
