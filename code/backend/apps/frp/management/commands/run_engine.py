"""frp-engine 守护进程：唯一的 frpc 进程所有者（docs/frp-engine.html · 进程模型）。

用法：
    python manage.py run_engine                 # 前台运行（Ctrl-C 优雅退出）
    python manage.py run_engine --once          # 跑一轮对齐就退出（调试 / 单元验收）
    python manage.py run_engine --instance 3    # 只对齐某实例（调试）
"""
from django.core.management.base import BaseCommand

from apps.frp.engine import Engine


class Command(BaseCommand):
    help = "frpc 进程唯一所有者：对齐循环 / 日志采集 / 管理 API 轮询 / 崩溃退避"

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="跑一轮对齐后退出（调试）")
        parser.add_argument("--instance", type=int, default=None, help="只对齐指定实例（调试）")

    def handle(self, *args, **options):
        engine = Engine(poll_interval=1.0)
        if options["instance"]:
            self.stdout.write(f"单实例对齐模式：{options['instance']}")
            from apps.frp.models import Instance

            inst = Instance.objects.filter(id=options["instance"], del_flag=0).first()
            if inst is None:
                self.stdout.write(self.style.ERROR("实例不存在"))
                return
            engine.supervise(inst)
            self.stdout.write(self.style.SUCCESS(f"完成一轮：{inst.name} → {inst.state}"))
            return
        if options["once"]:
            engine.heartbeat()
            self.stdout.write(self.style.SUCCESS("完成一轮对齐（--once）"))
            return
        self.stdout.write(self.style.SUCCESS("frp-engine 运行中（Ctrl-C 退出）"))
        engine.run()
