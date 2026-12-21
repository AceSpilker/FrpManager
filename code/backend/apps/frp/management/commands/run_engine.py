"""frp-engine 守护进程（M2 实现，见 docs/frp-engine.html · 进程模型）。

对齐循环：扫描实例期望状态 → 拉起 / 终止 frpc 子进程 → 日志采集 → 管理 API 轮询 →
Redis 心跳与状态发布。M0 阶段此命令仅占位，避免误启动。
"""
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "frpc 进程唯一所有者（M2 实现，当前占位）"

    def handle(self, *args, **options):
        self.stdout.write(self.style.WARNING(
            "run_engine 属于 M2 · 进程引擎 的范围，当前尚未实现。\n"
            "实现内容见 docs/plan.html M2 与 docs/frp-engine.html；在此之前请勿在生产使用。"
        ))
