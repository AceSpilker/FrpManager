"""开发设置：NAS 共享 MySQL（192.168.5.88 / frpmanager_dev）；未填凭据时回退本地 sqlite。"""
from .base import *  # noqa: F401,F403
from .base import MYSQL_DATABASE, MYSQL_HOST, MYSQL_PASSWORD, MYSQL_PORT, MYSQL_USER

if MYSQL_HOST:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.mysql",
            "NAME": MYSQL_DATABASE,
            "USER": MYSQL_USER,
            "PASSWORD": MYSQL_PASSWORD,
            "HOST": MYSQL_HOST,
            "PORT": MYSQL_PORT,
            "OPTIONS": {"charset": "utf8mb4"},
            "ATOMIC_REQUESTS": False,
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": str(FRPM_DATA_DIR / "dev.sqlite3"),
            # engine 的日志泵线程与主循环并发写库：WAL 避免互锁
            "OPTIONS": {"init_command": "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;"},
        }
    }
