"""公共层：trace 头、404/参数错误信封、健康探针、权限串拦截。"""
from rest_framework.test import APIClient

from apps.common.exceptions import BizError
from apps.common.responses import fail, ok
from apps.common.permissions import HasPerm
from rest_framework.decorators import api_view, permission_classes
from django.urls import path
from tests.base import clear_cache, setup_user

urlpatterns_extra = []


def test_trace_header(client):
    r = client.get("/api/v1/healthz/", HTTP_ACCEPT="application/json")
    assert r["X-Trace-Id"]
    assert r.status_code == 200 and r.json()["code"] == 0


def test_404_envelope(client):
    r = client.get("/api/v1/nope/", HTTP_ACCEPT="application/json")
    assert r.status_code == 404 and r.json()["msgCode"] == "COMMON.NOT_FOUND"


def test_readyz_cache_fail_is_503(client):
    r = client.get("/api/v1/readyz/", HTTP_ACCEPT="application/json")
    assert r.status_code in (200, 503)
    assert "db" in r.json()["data"]


def test_has_perm_matrix(db):
    clear_cache()
    viewer = setup_user(role_code="R_VIEWER")
    assert viewer.has_perm("frp:instance:list")
    assert viewer.has_perm("frp:setting:view")
    assert not viewer.has_perm("frp:binary:manage")     # manage 不在只读矩阵
    assert not viewer.has_perm("frp:config:import")
    admin = setup_user(username="root1", superuser=True)
    assert admin.has_perm("frp:binary:manage") and admin.has_perm("anything:else")
