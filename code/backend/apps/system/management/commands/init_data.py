"""种子数据：三个内置角色（不可删）+ 权限串 + 默认参数。幂等，可重复执行。"""
import json

from django.core.management.base import BaseCommand

from apps.frp.services.alerts import BUILTIN_RULES
from apps.frp.models import AlertRule
from apps.system.models import Role, Setting
from apps.system.permissions import BUILTIN_ROLES


DEFAULT_SETTINGS = [
    # key / value / kind / name / is_public
    ("common.systemName", '"FrpManager"', "string", "系统名称", True),
    ("common.publicUrl", '""', "string", "对外访问地址", False),
    ("engine.defaultRunMode", '"enhanced"', "string", "默认运行模式", False),
    ("engine.expectKeepRunning", "true", "bool", "期望保持运行", False),
    ("engine.backoffMaxMinutes", "30", "int", "退避上限（分钟）", False),
    ("engine.adminPortPool", '"7401-7499"', "string", "管理端口池", False),
    ("monitor.nodeProbeSeconds", "30", "int", "节点探测间隔（秒）", False),
    ("monitor.localProbeEnabled", "true", "bool", "本地服务探测", False),
    ("monitor.publicProbeEnabled", "true", "bool", "公网入口探测", False),
    ("monitor.keepRawHours", "48", "int", "原始指标保留（小时）", False),
    ("monitor.keepHourlyDays", "90", "int", "小时聚合保留（天）", False),
    ("monitor.keepDailyDays", "365", "int", "日聚合保留（天）", False),
    ("notify.minGapMinutes", "5", "int", "最小通知间隔（分钟）", False),
    ("notify.aggregateWindowSeconds", "60", "int", "聚合窗口（秒）", False),
    ("security.sessionHours", "2", "int", "会话时长（小时）", False),
    ("security.localLoginEnabled", "true", "bool", "允许本地账号登录", False),
    ("security.lockThreshold", "5", "int", "登录失败锁定阈值", False),
    ("security.auditKeepDays", "180", "int", "审计保留（天）", False),
    ("security.revealRoles", '["R_ADMIN"]', "json", "允许显示凭证的角色", False),
    ("binary.mirrorEnabled", "false", "bool", "下载镜像加速", False),
    ("binary.latestStable", "null", "json", "frp 最新稳定版（check_update 写入）", False),
]


class Command(BaseCommand):
    help = "种子数据：内置角色、默认参数（幂等）"

    def handle(self, *args, **options):
        created_roles = 0
        for code, name, remark, perms in BUILTIN_ROLES:
            obj, created = Role.objects.get_or_create(
                code=code, defaults={"name": name, "remark": remark, "perms": json.dumps(perms), "sort": 0},
            )
            if created:
                created_roles += 1
            else:
                # 升级时按 code 对齐权限串（docs/monitoring.html · 规则的边界 同思路）
                obj.perms = json.dumps(perms)
                obj.name, obj.remark = name, remark
                obj.save(update_fields=["perms", "name", "remark", "update_time"])
        created_settings = 0
        for key, value, kind, name, is_public in DEFAULT_SETTINGS:
            _, created = Setting.objects.get_or_create(
                key=key, defaults={"value": value, "kind": kind, "name": name, "is_public": is_public},
            )
            created_settings += int(created)
        created_rules = 0
        for code, name, sev, desc in BUILTIN_RULES:
            _, created_ = AlertRule.objects.get_or_create(
                code=code, defaults={"name": name, "severity": sev, "cond": desc, "enabled": True})
            created_rules += int(created_)
        self.stdout.write(self.style.SUCCESS(
            f"内置角色 {len(BUILTIN_ROLES)} 个（新建 {created_roles}），参数 {created_settings} 条新建，"
            f"告警规则 {created_rules} 条新建"
        ))
