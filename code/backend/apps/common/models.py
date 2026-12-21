"""模型基类：五个基础字段 + 逻辑删除（docs/database.html · 建表规范）。

唯一键与逻辑删除共存：MySQL 没有部分唯一索引，软删时按 `unique_rewrite_fields`
把唯一列改写为 `原值#del<主键>`，读侧永远过滤 del_flag=0，展示不受影响。
"""
from django.db import models, transaction
from django.utils import timezone


class SoftDeleteQuerySet(models.QuerySet):
    def alive(self):
        return self.filter(del_flag=0)


class BaseModel(models.Model):
    del_flag = models.IntegerField("逻辑删除", default=0)
    create_by = models.CharField("创建人", max_length=32, blank=True, default="")
    create_time = models.DateTimeField("创建时间", default=timezone.now, editable=False)
    update_by = models.CharField("更新人", max_length=32, blank=True, default="")
    update_time = models.DateTimeField("更新时间", auto_now=True)

    # 子类声明需要“删除时改写”的唯一列名，如 ["username"] / ["host", "port"]
    unique_rewrite_fields: list[str] = []

    objects = SoftDeleteQuerySet.as_manager()
    all_objects = models.Manager()

    class Meta:
        abstract = True

    def delete(self, using=None, keep_parents=False):
        """逻辑删除；按需改写唯一列，保证同名可重建。"""
        with transaction.atomic(using=using):
            if self.unique_rewrite_fields:
                for name in self.unique_rewrite_fields:
                    val = getattr(self, name, None)
                    if val is not None:
                        setattr(self, name, f"{val}#del{self.pk}")
            self.del_flag = 1
            self.save(update_fields=[*self.unique_rewrite_fields, "del_flag", "update_time"])
        return 1


class KeyValueSetting(models.Model):
    """fm_setting 的通用形态（json 值 + kind），供参数表模型复用。"""

    class Meta:
        abstract = True
