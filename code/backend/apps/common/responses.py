"""统一响应体：{"code": 0, "msgCode": "COMMON.SUCCESS", "data": …}（docs/api.html · 通用约定）。"""
import json

from django.http import JsonResponse
from rest_framework import status

SUCCESS = ("COMMON.SUCCESS", 0)


def json_ok(data=None, msg_code: str = "COMMON.SUCCESS", http: int = 200):
    """普通 Django 视图 / 404 处理器用的信封（DRF Response 需要 accepted_renderer）。"""
    return JsonResponse({"code": 0, "msgCode": msg_code, "data": data}, status=http, json_dumps_params={"ensure_ascii": False})


def json_fail(msg_code: str, code: int, data=None, http: int = 200):
    return JsonResponse({"code": code, "msgCode": msg_code, "data": data}, status=http, json_dumps_params={"ensure_ascii": False})


def ok(data=None, msg_code: str = "COMMON.SUCCESS", http: int = status.HTTP_200_OK):
    from rest_framework.response import Response

    return Response({"code": 0, "msgCode": msg_code, "data": data}, status=http)


def fail(msg_code: str, code: int, data=None, http: int = status.HTTP_200_OK):
    from rest_framework.response import Response

    return Response({"code": code, "msgCode": msg_code, "data": data}, status=http)
