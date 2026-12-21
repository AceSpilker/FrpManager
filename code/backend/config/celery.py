import os

from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")

app = Celery("frpmanager")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()

# 队列划分见 docs/architecture.html：default（业务）/ heavy（导入解析）/ io（探测与回传）
app.conf.task_routes = {
    "frp.tasks.*": {"queue": "default"},
    "*.probe_*": {"queue": "io"},
    "*.parse_*": {"queue": "heavy"},
    "prism.tasks.*": {"queue": "io"},
}
