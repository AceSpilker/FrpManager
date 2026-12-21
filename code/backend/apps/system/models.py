"""系统域模型：fm_user / fm_role / fm_user_role / fm_login_log / fm_operation_log / fm_setting。"""
import json

from django.contrib.auth.base_user import BaseUserManager
from django.contrib.auth.models import AbstractBaseUser
from django.db import models
from django.utils import timezone

from apps.common.models import BaseModel


class UserManager(BaseUserManager):
    def create_superuser(self, username, password=None, **extra):
        extra.setdefault("is_superuser", True)
        extra.setdefault("status", True)
        extra.setdefault("nickname", username)
        user = self.model(username=username, **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user


class User(BaseModel, AbstractBaseUser):
    """影子用户：账号来自基座快照，本地口令仅应急入口使用。"""

    username = models.CharField("登录名", max_length=64, unique=True)
    nickname = models.CharField("姓名", max_length=64, blank=True, default="")
    email = models.CharField("邮箱", max_length=128, blank=True, default="")
    phone = models.CharField("手机号", max_length=32, blank=True, default="")
    avatar = models.CharField("头像", max_length=255, blank=True, default="")
    status = models.BooleanField("启用", default=True)
    is_superuser = models.BooleanField("超级管理员", default=False)
    sso_user_id = models.BigIntegerField("基座用户 id", null=True, blank=True, unique=True)
    dept_id = models.BigIntegerField("部门 id", null=True, blank=True)
    dept_name = models.CharField("部门", max_length=64, blank=True, default="")
    last_login_time = models.DateTimeField("最近登录", null=True, blank=True)
    last_login_ip = models.CharField("最近登录 IP", max_length=64, blank=True, default="")

    objects = UserManager()
    USERNAME_FIELD = "username"
    REQUIRED_FIELDS: list[str] = []

    unique_rewrite_fields = ["username"]

    class Meta:
        db_table = "fm_user"

    def __str__(self):
        return self.username

    # ---- AbstractBaseUser 必需 ----
    @property
    def is_active(self):
        return self.status

    @property
    def is_staff(self):
        return self.is_superuser

    def get_full_name(self):
        return self.nickname or self.username

    # ---- 权限 ----
    @property
    def roles(self):
        return Role.objects.filter(userrole__user=self, status=True, del_flag=0)

    def role_codes(self) -> list[str]:
        return list(self.roles.values_list("code", flat=True))

    def perms(self) -> set[str]:
        if self.is_superuser:
            from .permissions import ALL_PERMS

            return set(ALL_PERMS) | {"*"}
        out: set[str] = set()
        for r in self.roles:
            out.update(r.perms_list())
        return out

    def has_perm(self, perm: str) -> bool:
        if not self.status:
            return False
        granted = self.perms()
        return "*" in granted or perm in granted


class Role(BaseModel):
    name = models.CharField("角色名", max_length=64, unique=True)
    code = models.CharField("角色编码", max_length=32, unique=True)
    perms = models.TextField("权限串(json)", default="[]")
    status = models.BooleanField("启用", default=True)
    sort = models.IntegerField("排序", default=0)
    remark = models.CharField("备注", max_length=255, blank=True, default="")

    unique_rewrite_fields = ["name", "code"]

    class Meta:
        db_table = "fm_role"
        ordering = ["sort", "id"]

    def perms_list(self) -> list[str]:
        try:
            return json.loads(self.perms)
        except Exception:
            return []

    def __str__(self):
        return self.code


class UserRole(BaseModel):
    user = models.ForeignKey(User, on_delete=models.CASCADE, db_column="user_id")
    role = models.ForeignKey(Role, on_delete=models.CASCADE, db_column="role_id")

    class Meta:
        db_table = "fm_user_role"
        unique_together = ("user", "role")


class LoginLog(models.Model):
    username = models.CharField(max_length=64)
    way = models.CharField(max_length=8)            # sso / local
    ok = models.BooleanField()
    msg_code = models.CharField(max_length=64, blank=True, default="")
    ip = models.CharField(max_length=64, blank=True, default="")
    ip_location = models.CharField(max_length=64, blank=True, default="")
    user_agent = models.CharField(max_length=250, blank=True, default="")
    create_time = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "fm_login_log"


class OperationLog(models.Model):
    user_id = models.BigIntegerField(null=True)
    username = models.CharField(max_length=64, blank=True, default="")
    module = models.CharField(max_length=32, blank=True, default="")
    action = models.CharField(max_length=64, blank=True, default="")
    method = models.CharField(max_length=8)
    path = models.CharField(max_length=255)
    target = models.CharField(max_length=128, blank=True, default="")
    ok = models.BooleanField(default=True)
    code = models.IntegerField(default=0)
    msg_code = models.CharField(max_length=64, blank=True, default="")
    params = models.TextField(blank=True, default="")          # 已打码，≤2000
    ip = models.CharField(max_length=64, blank=True, default="")
    cost_ms = models.IntegerField(default=0)
    trace_id = models.CharField(max_length=16, blank=True, default="")
    create_time = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "fm_operation_log"

    @classmethod
    def record(cls, *, user=None, method, path, ok, code, msg_code="", params=None,
               ip="", cost_ms=0, trace_id="", target=""):
        params = params or {}
        text = json.dumps(params, ensure_ascii=False)[:2000]
        user = user or None
        return cls.objects.create(
            user_id=getattr(user, "id", None),
            username=getattr(user, "username", "") or "anonymous",
            module=".".join(path.strip("/").split("/")[2:3]) or "common",
            action=path.rsplit("/", 2)[-1] or path,
            method=method, path=path, target=target[:128], ok=ok, code=code,
            msg_code=msg_code[:64], params=text, ip=ip[:64], cost_ms=cost_ms, trace_id=trace_id[:16],
        )


class Setting(BaseModel):
    key = models.CharField(max_length=64, unique=True)       # 点分命名，如 engine.defaultRunMode
    value = models.TextField("值(json)")
    kind = models.CharField(max_length=8, default="string")   # string/int/bool/json
    name = models.CharField(max_length=64, blank=True, default="")
    remark = models.CharField(max_length=255, blank=True, default="")
    is_public = models.BooleanField("允许匿名读取", default=False)

    unique_rewrite_fields = ["key"]

    class Meta:
        db_table = "fm_setting"

    def typed(self):
        try:
            return json.loads(self.value)
        except Exception:
            return self.value
