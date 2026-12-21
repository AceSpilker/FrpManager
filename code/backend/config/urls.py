from django.contrib import admin
from django.urls import include, path

from apps.common.responses import json_fail


def json_404(request, exception=None):
    return json_fail("COMMON.NOT_FOUND", 404, http=404)


def json_500(request):
    return json_fail("COMMON.SERVER_ERROR", 500, http=500)


handler404 = "config.urls.json_404"
handler500 = "config.urls.json_500"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/auth/", include("apps.system.urls")),
    path("api/v1/sso/", include("apps.prism.urls")),
    path("api/v1/", include("apps.common.urls")),   # healthz / readyz
    path("api/v1/", include("apps.frp.urls")),
]
