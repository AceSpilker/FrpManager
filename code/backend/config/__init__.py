import pymysql

# NAS 的 MySQL 用纯 Python 驱动，免编译；必须在读取数据库配置前安装为 MySQLdb
pymysql.install_as_MySQLdb()

from .celery import app as celery_app  # noqa: E402,F401

__all__ = ("celery_app",)
