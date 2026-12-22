"""frp 业务域模型（docs/database.html · frp 域 / 观测域）。"""
import json

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.common.models import BaseModel


class Node(BaseModel):
    """fm_node：frps 服务端（由配置的 serverAddr:serverPort 自动归并）。"""

    name = models.CharField(max_length=64, blank=True, default="")
    host = models.CharField(max_length=255)
    port = models.IntegerField()
    provider_name = models.CharField(max_length=64, blank=True, default="")
    provider_type = models.CharField(max_length=16, default="self")       # self / purchased
    region = models.CharField(max_length=32, blank=True, default="")
    protocol = models.CharField(max_length=16, default="tcp")
    tls_enabled = models.BooleanField(default=False)
    dashboard_url = models.CharField(max_length=255, blank=True, default="")
    dashboard_user = models.CharField(max_length=64, blank=True, default="")
    dashboard_pass_enc = models.TextField(blank=True, default="")
    status = models.CharField(max_length=16, default="unknown")           # reachable/unreachable/unknown
    latency_ms = models.IntegerField(null=True)
    last_probe_at = models.DateTimeField(null=True)
    geo = models.TextField(default="{}")
    expire_at = models.DateField(null=True, blank=True)
    note = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "fm_node"
        unique_together = ("host", "port")

    def __str__(self):
        return f"{self.name or self.host}:{self.port}"


class Binary(BaseModel):
    """fm_binary：frpc 程序库，多版本并存。"""

    version = models.CharField(max_length=32)
    platform = models.CharField(max_length=16)
    arch = models.CharField(max_length=16)
    source = models.CharField(max_length=16, default="upload")            # github/upload/provider
    provider = models.CharField(max_length=64, blank=True, default="")
    size = models.BigIntegerField(default=0)
    sha256 = models.CharField(max_length=64, blank=True, default="")
    path = models.CharField(max_length=255, blank=True, default="")
    status = models.CharField(max_length=16, default="unchecked")         # verified/unchecked/damaged
    is_default = models.BooleanField(default=False)
    note = models.CharField(max_length=255, blank=True, default="")
    added_time = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "fm_binary"

    def __str__(self):
        return f"v{self.version} {self.platform}/{self.arch}"


class Config(BaseModel):
    """fm_config：配置文件家族。"""

    name = models.CharField(max_length=128, unique=True)
    format = models.CharField(max_length=8)                                # toml/ini/yaml/json
    current_version_id = models.BigIntegerField(null=True)
    node = models.ForeignKey(Node, null=True, on_delete=models.SET_NULL, db_column="node_id")
    status = models.CharField(max_length=16, default="draft")              # active/draft/archived/invalid

    unique_rewrite_fields = ["name"]

    class Meta:
        db_table = "fm_config"

    def __str__(self):
        return self.name


class ConfigVersion(BaseModel):
    """fm_config_version：每个版本的原件（逐字节保存，永不修改）。"""

    config = models.ForeignKey(Config, on_delete=models.CASCADE, db_column="config_id")
    version_no = models.IntegerField()
    sha256 = models.CharField(max_length=64)
    size = models.IntegerField(default=0)
    path = models.CharField(max_length=255)                                # 相对数据目录
    source = models.CharField(max_length=8, default="paste")               # upload/paste/url/zip
    summary = models.TextField(default="{}")                               # 解析摘要 json
    token_enc = models.TextField(blank=True, default="")                   # M1 存明文占位，M1.1 接主密钥加密
    has_token = models.BooleanField(default=False)
    diff_summary = models.TextField(default="{}")
    drift = models.BooleanField(default=False)
    checked_at = models.DateTimeField(null=True)

    class Meta:
        db_table = "fm_config_version"
        unique_together = ("config", "version_no", "del_flag")

    @property
    def summary_dict(self) -> dict:
        try:
            return json.loads(self.summary)
        except Exception:
            return {}


class Instance(BaseModel):
    """fm_instance：一个 frpc 进程。"""

    name = models.CharField(max_length=64, unique=True)
    config = models.ForeignKey(Config, on_delete=models.PROTECT, db_column="config_id")
    config_version = models.ForeignKey(ConfigVersion, null=True, on_delete=models.PROTECT, db_column="config_version_id")
    binary = models.ForeignKey(Binary, null=True, on_delete=models.PROTECT, db_column="binary_id")
    node = models.ForeignKey(Node, null=True, on_delete=models.PROTECT, db_column="node_id")
    run_mode = models.CharField(max_length=16, default="enhanced")          # native/enhanced
    enabled = models.BooleanField(default=False)                           # 期望状态，唯一启停开关
    state = models.CharField(max_length=16, default="STOPPED")
    login_state = models.CharField(max_length=16, default="NOT_LOGGED_IN")
    pid = models.IntegerField(null=True)
    started_at = models.DateTimeField(null=True)
    exit_code = models.IntegerField(null=True)
    restart_count = models.IntegerField(default=0)
    last_error_code = models.CharField(max_length=32, blank=True, default="")
    last_error_msg = models.CharField(max_length=512, blank=True, default="")
    admin_port = models.IntegerField(null=True)
    admin_user = models.CharField(max_length=32, blank=True, default="")
    admin_pass_enc = models.TextField(blank=True, default="")
    overlay = models.TextField(default="{}")                               # {"logLevel":"","loginFailExit":null}
    tags = models.TextField(default="[]")
    note = models.CharField(max_length=255, blank=True, default="")
    rev = models.IntegerField(default=1)                                   # 行版本号（并发保护）
    runner = models.CharField(max_length=32, blank=True, default="")       # 空 = 本机（多主机预留）
    restart_seq = models.IntegerField(default=0)                           # 重启指令序号：web +1，engine 变更后对齐
    next_retry_at = models.DateTimeField("下次重试", null=True, blank=True)  # 退避中的实例
    consec_fails = models.IntegerField(default=0)                          # 连续失败次数（同一处失败 ≥5 → ERROR）

    unique_rewrite_fields = ["name"]

    class Meta:
        db_table = "fm_instance"

    @property
    def tags_list(self) -> list:
        try:
            return json.loads(self.tags)
        except Exception:
            return []

    @property
    def overlay_dict(self) -> dict:
        try:
            return json.loads(self.overlay)
        except Exception:
            return {}


class Tunnel(BaseModel):
    """fm_tunnel：代理 / visitor。切换配置版本时按新版本整体重建。"""

    instance = models.ForeignKey(Instance, on_delete=models.CASCADE, db_column="instance_id")
    config_version = models.ForeignKey(ConfigVersion, null=True, on_delete=models.CASCADE, db_column="config_version_id")
    name = models.CharField(max_length=128)
    full_name = models.CharField(max_length=140, blank=True, default="")
    kind = models.CharField(max_length=8, default="proxy")                 # proxy/visitor
    type = models.CharField(max_length=16, default="tcp")
    local_ip = models.CharField(max_length=64, blank=True, default="")
    local_port = models.IntegerField(null=True)
    remote_port = models.IntegerField(null=True)
    custom_domains = models.TextField(default="[]")
    subdomain = models.CharField(max_length=128, blank=True, default="")
    plugin_type = models.CharField(max_length=32, blank=True, default="")
    enabled_in_config = models.BooleanField(default=True)
    status = models.CharField(max_length=16, default="UNKNOWN")            # ONLINE/OFFLINE/START_ERROR/CHECK_FAILED/UNKNOWN/DISABLED
    status_err = models.CharField(max_length=512, blank=True, default="")
    remote_addr = models.CharField(max_length=255, blank=True, default="")
    health = models.TextField(default="{}")

    class Meta:
        db_table = "fm_tunnel"
        unique_together = ("instance", "kind", "name", "del_flag")

    @property
    def domains_list(self) -> list:
        try:
            return json.loads(self.custom_domains)
        except Exception:
            return []


class AlertRule(BaseModel):
    """fm_alert_rule：内置规则（code 对齐 docs/monitoring.html），可停用可改阈值，不可删除。"""

    code = models.CharField(max_length=32, unique=True)
    name = models.CharField(max_length=64)
    severity = models.CharField(max_length=8, default="warn")            # critical/warn/info
    cond = models.CharField(max_length=128, blank=True, default="")      # 人类可读的条件描述
    scope = models.CharField(max_length=16, default="全部")               # 全部实例/隧道/节点/配置/系统
    enabled = models.BooleanField(default=True)

    class Meta:
        db_table = "fm_alert_rule"

    def __str__(self):
        return self.code


class AlertEvent(models.Model):
    """fm_alert_event：触发即写；恢复自动判定；确认只记录。"""

    rule = models.ForeignKey(AlertRule, on_delete=models.CASCADE, db_column="rule_id")
    fingerprint = models.CharField(max_length=128, db_index=True)
    severity = models.CharField(max_length=8)
    state = models.CharField(max_length=16, default="firing")            # firing/acknowledged/resolved
    title = models.CharField(max_length=64)
    detail = models.CharField(max_length=512, blank=True, default="")
    target_type = models.CharField(max_length=16, default="instance")
    target_id = models.CharField(max_length=64, blank=True, default="")
    first_fired_at = models.DateTimeField(default=timezone.now)
    last_fired_at = models.DateTimeField(default=timezone.now)
    resolved_at = models.DateTimeField(null=True)
    ack_by = models.CharField(max_length=64, blank=True, default="")
    ack_at = models.DateTimeField(null=True)
    ack_note = models.CharField(max_length=255, blank=True, default="")
    notify_count = models.IntegerField(default=0)

    class Meta:
        db_table = "fm_alert_event"
        indexes = [models.Index(fields=["state", "severity"])]

    def open(cls_=None):
        return cls.objects == None  # placeholder removed below


class AlertSilence(BaseModel):
    match = models.TextField(default="{}")                                # {targetType, targetId}
    until = models.DateTimeField()
    created_by = models.CharField(max_length=64, blank=True, default="")
    note = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "fm_alert_silence"


class NodeProbeLog(models.Model):
    """节点探测记录（最近 N 次用于延迟曲线）。"""

    node = models.ForeignKey(Node, on_delete=models.CASCADE, db_column="node_id")
    ok = models.BooleanField()
    latency_ms = models.IntegerField(null=True)
    probed_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "fm_node_probe"


class NotifyChannel(BaseModel):
    """fm_notify_channel：通知渠道；配置字段全部加密存储（M1.1 接主密钥，暂明文占位）。"""

    name = models.CharField(max_length=64, unique=True)
    type = models.CharField(max_length=16, default="webhook")       # email/webhook/wecom/dingtalk/feishu/bark/telegram
    config = models.TextField(default="{}")                          # URL / SMTP 等配置
    enabled = models.BooleanField(default=True)
    last_status = models.CharField(max_length=16, blank=True, default="")
    last_error = models.CharField(max_length=255, blank=True, default="")
    last_sent_at = models.DateTimeField(null=True)

    unique_rewrite_fields = ["name"]

    class Meta:
        db_table = "fm_notify_channel"


class NotifyLog(models.Model):
    channel = models.ForeignKey(NotifyChannel, on_delete=models.CASCADE, db_column="channel_id")
    event_key = models.CharField(max_length=64, blank=True, default="")
    status = models.CharField(max_length=8, default="ok")
    error = models.CharField(max_length=255, blank=True, default="")
    cost_ms = models.IntegerField(default=0)
    create_time = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "fm_notify_log"


class MetricSample(BaseModel):
    """指标环形缓冲的落盘形态（48h 保留，每日清理）。"""

    target_type = models.CharField(max_length=16)   # node/instance/tunnel
    target_id = models.CharField(max_length=64)
    metric = models.CharField(max_length=32)
    val = models.FloatField()
    sampled_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "fm_metric_sample"
        indexes = [models.Index(fields=["target_type", "target_id", "metric", "-sampled_at"])]


class MetricHourly(BaseModel):
    target_type = models.CharField(max_length=16)
    target_id = models.CharField(max_length=64)
    metric = models.CharField(max_length=32)
    t = models.DateTimeField()
    val_avg = models.FloatField(default=0)
    val_max = models.FloatField(default=0)
    val_min = models.FloatField(default=0)
    sample_count = models.IntegerField(default=0)

    class Meta:
        db_table = "fm_metric_hourly"
        unique_together = ("target_type", "target_id", "metric", "t")


class EngineHeartbeat(models.Model):
    """engine 心跳单例（无 Redis 的开发回退通道；生产同时写 frpmgr:engine:hb）。"""

    id = models.IntegerField(primary_key=True, default=1)
    hb_at = models.DateTimeField(default=timezone.now)
    pid = models.IntegerField(null=True)
    version = models.CharField(max_length=32, blank=True, default="")

    class Meta:
        db_table = "fm_engine_hb"

    @classmethod
    def beat(cls, pid: int, version: str = "0.1.0") -> None:
        cls.objects.update_or_create(id=1, defaults={"hb_at": timezone.now(), "pid": pid, "version": version})

    @classmethod
    def alive_within(cls, seconds: int = 10) -> bool:
        row = cls.objects.filter(id=1).first()
        return bool(row and (timezone.now() - row.hb_at).total_seconds() <= seconds)


class InstanceEvent(models.Model):
    """fm_instance_event：事件流（运行时态，按保留期清理）。"""

    instance = models.ForeignKey(Instance, on_delete=models.CASCADE, db_column="instance_id")
    tunnel_id = models.BigIntegerField(null=True)
    level = models.CharField(max_length=8, default="info")                 # info/warn/error
    kind = models.CharField(max_length=16, default="system")               # lifecycle/login/proxy/config/alert/system
    code = models.CharField(max_length=32, blank=True, default="")
    message = models.CharField(max_length=512, blank=True, default="")
    raw = models.TextField(blank=True, default="")
    occurred_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "fm_instance_event"

    @classmethod
    def log(cls, instance, level="info", kind="system", code="", message=""):
        return cls.objects.create(instance=instance, level=level, kind=kind, code=code[:32], message=message[:512])


class OperationTask(BaseModel):
    """后台任务执行记录（binaries 下载 / 解析等；M3 起对齐 fm_job_run）。"""

    name = models.CharField(max_length=64)
    started_at = models.DateTimeField(default=timezone.now)
    finished_at = models.DateTimeField(null=True)
    status = models.CharField(max_length=8, default="running")             # running/success/failed
    duration_ms = models.IntegerField(default=0)
    summary = models.TextField(default="{}")

    class Meta:
        db_table = "fm_job_run"


User = settings.AUTH_USER_MODEL
