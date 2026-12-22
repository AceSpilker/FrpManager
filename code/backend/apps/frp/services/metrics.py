"""指标采样（30s）与小时聚合（docs/monitoring.html · 指标存储与查询）。"""
from __future__ import annotations

from django.utils import timezone

from apps.frp.models import Instance, MetricHourly, MetricSample, Tunnel

_hourly_done: dict[str, bool] = {}
# psutil.Process 按 (instance_id, pid) 缓存：cpu_percent(interval=None) 需要跨采样点的基线
_proc_cache: dict[tuple[int, int], object] = {}


def sample() -> int:
    """30 秒采样：tunnel_up / inst_up / proc_cpu / proc_mem → fm_metric_sample。"""
    n = 0
    now = timezone.now()
    for t in Tunnel.objects.filter(del_flag=0, enabled_in_config=True):
        MetricSample.objects.create(target_type="tunnel", target_id=str(t.id), metric="tunnel_up",
                                    val=1.0 if t.status == "ONLINE" else 0.0, sampled_at=now)
        n += 1
    for i in Instance.objects.filter(del_flag=0):
        MetricSample.objects.create(target_type="instance", target_id=str(i.id), metric="inst_up",
                                    val=1.0 if i.state in ("RUNNING", "RECONNECTING") else 0.0, sampled_at=now)
        n += 1
        if i.pid and i.state in ("RUNNING", "RECONNECTING"):
            try:
                import psutil

                key = (i.id, i.pid)
                p = _proc_cache.get(key)
                if p is None:
                    p = psutil.Process(i.pid)
                    p.cpu_percent(interval=None)   # 首次调用置基线，本轮 cpu 记 0
                    _proc_cache[key] = p
                cpu = p.cpu_percent(interval=None)
                mem = p.memory_info().rss / 1048576.0
                MetricSample.objects.create(target_type="instance", target_id=str(i.id), metric="proc_cpu",
                                            val=round(cpu, 1), sampled_at=now)
                MetricSample.objects.create(target_type="instance", target_id=str(i.id), metric="proc_mem",
                                            val=round(mem, 1), sampled_at=now)
                n += 2
            except Exception:
                _proc_cache.pop((i.id, i.pid), None)   # 进程已退出或不可见：下轮重建
    # 保留 48 小时内的采样，之外删除
    cutoff = now - timezone.timedelta(hours=48)
    MetricSample.objects.filter(sampled_at__lt=cutoff).delete()
    return n


def aggregate_hourly() -> int:
    """上一小时的采样 → fm_metric_hourly（每小时第 5 分钟由 engine 调度）。"""
    from django.db.models import Avg, Max, Min, Count

    now = timezone.now()
    hour_start = now.replace(minute=0, second=0, microsecond=0) - timezone.timedelta(hours=1)
    rows = (MetricSample.objects.filter(sampled_at__gte=hour_start, sampled_at__lt=now)
            .values("target_type", "target_id", "metric")
            .annotate(avg=Avg("val"), mx=Max("val"), mn=Min("val"), cnt=Count("id")))
    n = 0
    for r in rows:
        MetricHourly.objects.update_or_create(
            target_type=r["target_type"], target_id=r["target_id"], metric=r["metric"], t=hour_start,
            defaults={"val_avg": r["avg"], "val_max": r["mx"], "val_min": r["mn"], "sample_count": r["cnt"]})
        n += 1
    return n


def availability_by_tunnel(days: int = 1) -> list[dict]:
    """按隧道算可用率（最近 N 小时采样中 tunnel_up=1 的占比）。"""
    from django.db.models import Avg, Count

    since = timezone.now() - timezone.timedelta(hours=days * 24)
    rows = (MetricSample.objects.filter(target_type="tunnel", metric="tunnel_up", sampled_at__gte=since)
            .values("target_id").annotate(avg=Avg("val"), cnt=Count("id")))
    names = {str(t.id): t for t in Tunnel.objects.filter(del_flag=0)}
    out = []
    for r in rows:
        t = names.get(r["target_id"])
        if t:
            out.append({"tunnelId": t.id, "name": t.name, "instance": t.instance.name,
                        "availability": round(r["avg"] * 100, 2), "samples": r["cnt"]})
    return sorted(out, key=lambda x: -x["availability"])
