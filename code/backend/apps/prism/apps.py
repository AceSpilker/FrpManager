from django.apps import AppConfig


class PrismConfig(AppConfig):
    name = "apps.prism"
    verbose_name = "基座接入"

    def ready(self):
        # SDK 心跳线程：仅 web 进程启动（Celery / 管理命令不启），docs/prism-integration.html
        import os

        if os.environ.get("RUN_MAIN") == "true" or os.environ.get("FRPM_WEB_HEARTBEAT") == "1":
            self._start_heartbeat()

    def _start_heartbeat(self):
        from apps.common.prism_auth import get_shipper

        shipper = get_shipper()
        if shipper is None:
            return
        try:
            from prism_open.heartbeat import Heartbeat

            Heartbeat(shipper.client).start(version="0.1.0", status="ok", interval=60)
        except Exception:
            import logging

            logging.getLogger("frpmgr.prism").warning("prism heartbeat not started", exc_info=True)
