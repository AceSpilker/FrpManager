"""公共设置：所有取值来自环境变量 / .env（见 code/backend/.env.example）。"""
import os
from pathlib import Path

from config.env import ENV, PROJECT_ROOT

BASE_DIR = PROJECT_ROOT


def env(key: str, default: str = "") -> str:
    val = ENV.get(key, "") or os.environ.get(key, "")
    return val if val else default


SECRET_KEY = env("SECRET_KEY", "dev-insecure-key-change-me")  # 生产必须显式设置
DEBUG = env("DEBUG", "True").lower() in ("1", "true", "yes")
ALLOWED_HOSTS = [h.strip() for h in env("ALLOWED_HOSTS", "127.0.0.1,localhost").split(",") if h.strip()]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "corsheaders",
    # 业务
    "apps.common",
    "apps.system",
    "apps.prism",
    "apps.frp",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    # FrpManager 自有中间件（顺序重要：trace 在最前，审计在最后）
    "apps.common.middleware.TraceMiddleware",
    "apps.common.prism_auth.PrismSidCheckMiddleware",
    "apps.common.middleware.OperationLogMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
TEMPLATES = [{"BACKEND": "django.template.backends.django.DjangoTemplates", "DIRS": [], "APP_DIRS": True,
              "OPTIONS": {"context_processors": [
                  "django.template.context_processors.request",
                  "django.contrib.auth.context_processors.auth",
                  "django.contrib.messages.context_processors.messages"]}}]

AUTH_USER_MODEL = "system.User"
PASSWORD_HASHERS = ["django.contrib.auth.hashers.PBKDF2PasswordHasher"]

# ==== 国际化 ====
LANGUAGE_CODE = "zh-hans"
TIME_ZONE = "Asia/Shanghai"
USE_I18N = True
USE_TZ = False          # 时间存本地秒级（docs/database.html 建表规范）

STATIC_URL = "static/"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ==== 数据目录 ====
FRPM_DATA_DIR = Path(env("FRPM_DATA_DIR", "./var"))
# 数据目录 / 日志目录自动创建（sqlite 回退与文件日志都依赖它）
try:
    (FRPM_DATA_DIR / "logs").mkdir(parents=True, exist_ok=True)
except OSError:
    pass
FRPM_MASTER_KEY_FILE = Path(env("FRPM_MASTER_KEY_FILE", str(FRPM_DATA_DIR / "keys" / "master.key")))
FRPM_PUBLIC_URL = env("FRPM_PUBLIC_URL", "http://127.0.0.1:3008")

# ==== Redis / 缓存 ====
REDIS_URL = env("REDIS_URL")
if REDIS_URL:
    CACHES = {"default": {
        "BACKEND": "django_redis.cache.RedisCache",
        "LOCATION": REDIS_URL,
        "OPTIONS": {"CLIENT_CLASS": "django_redis.client.DefaultClient"},
        "KEY_PREFIX": "frpmgr",
    }}
    CELERY_BROKER_URL = REDIS_URL
else:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "frpmgr"}}
    CELERY_BROKER_URL = "memory://"
CELERY_CACHE_BACKEND = "default"
CELERY_RESULT_BACKEND = CELERY_BROKER_URL
CELERY_TIMEZONE = TIME_ZONE
CELERY_TASK_DEFAULT_QUEUE = "default"

# ==== 数据库（连接参数由 dev/prod 设置拼装）====
MYSQL_HOST = env("MYSQL_HOST")
MYSQL_PORT = env("MYSQL_PORT", "3306")
MYSQL_DATABASE = env("MYSQL_DATABASE", "frpmanager_dev")
MYSQL_USER = env("MYSQL_USER", "frpmanager")
MYSQL_PASSWORD = env("MYSQL_PASSWORD")

# ==== PRISM 基座 ====
PRISM_OPEN_BASE_URL = env("PRISM_OPEN_BASE_URL", "http://127.0.0.1:8000")
PRISM_OPEN_APP_KEY = env("PRISM_OPEN_APP_KEY", "frpmanager")
PRISM_OPEN_APP_SECRET = env("PRISM_OPEN_APP_SECRET")
PRISM_OPEN_LOG_MODE = env("PRISM_OPEN_LOG_MODE", "failed_only")
PRISM_OPEN_CURSOR_KEY = env("PRISM_OPEN_CURSOR_KEY", "frpmgr:prism:cursor")
PRISM_SSO_ENABLED = env("PRISM_SSO_ENABLED", "true").lower() in ("1", "true", "yes")

# ==== JWT ====
from datetime import timedelta  # noqa: E402

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(hours=2),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": False,   # 黑名单表 M0 用缓存实现，见 apps.system.services
    "AUTH_HEADER_TYPES": ("Bearer",),
    "USER_ID_FIELD": "id",
}

# ==== DRF ====
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["apps.common.prism_auth.PrismSidAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_PAGINATION_CLASS": "apps.common.pagination.EnvelopePagination",
    "PAGE_SIZE": 20,
    "EXCEPTION_HANDLER": "apps.common.exceptions.envelope_exception_handler",
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "UNAUTHENTICATED_USER": None,
}

# ==== CORS（本地前端 3008）====
CORS_ALLOWED_ORIGINS = ["http://127.0.0.1:3008", "http://localhost:3008", FRPM_PUBLIC_URL]
CORS_ALLOW_CREDENTIALS = True

# ==== 登录安全（docs/security.html）====
LOGIN_MAX_FAILS = 5          # 连续失败锁定阈值
LOGIN_LOCK_MINUTES = 15      # 锁定时长
CAPTCHA_TTL_SECONDS = 300

# ==== 日志 ====
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {"trace": {"()": "apps.common.middleware.TraceLogFilter"}},
    "formatters": {"std": {"format": "{levelname} {asctime} [{trace_id}] {name} {message}", "style": "{"}},
    "handlers": {
        "console": {"class": "logging.StreamHandler", "filters": ["trace"], "formatter": "std"},
        "app_file": {"class": "logging.handlers.RotatingFileHandler",
                     "filename": str(FRPM_DATA_DIR / "logs" / "app.log"),
                     "maxBytes": 10 * 1024 * 1024, "backupCount": 5,
                     "filters": ["trace"], "formatter": "std", "delay": True},
    },
    "root": {"handlers": ["console", "app_file"], "level": "INFO"},
}
