import os

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")
# WebSocket（/api/ws/）在 M2 接入 channels；当前 ASGI 仅承载 HTTP
application = get_asgi_application()
