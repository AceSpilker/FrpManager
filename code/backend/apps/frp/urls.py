from django.urls import path

from . import views
from .views import instance_delete

urlpatterns = [
    path("configs/parse/", views.parse),
    path("configs/", views.config_list),
    path("configs/<int:config_id>/", views.config_detail),
    path("configs/<int:config_id>/versions/<int:vid>/raw/", views.version_raw),
    path("configs/<int:config_id>/versions/<int:vid>/derived/", views.version_derived),
    path("configs/<int:config_id>/diff/", views.config_diff),
    path("configs/<int:config_id>/rescan/", views.config_rescan),
    path("configs/<int:config_id>/apply/", views.config_apply),
    path("instances/", views.instance_list),
    path("instances/<int:instance_id>/", views.instance_patch),
    path("instances/<int:instance_id>/delete/", views.instance_delete),
    path("instances/<int:instance_id>/start/", views.instance_start),
    path("instances/<int:instance_id>/stop/", views.instance_stop),
    path("instances/<int:instance_id>/restart/", views.instance_restart),
    path("instances/<int:instance_id>/status/", views.instance_status),
    path("instances/<int:instance_id>/events/", views.instance_events),
    # DELETE /instances/<id>/ 与 PATCH 共用视图（方法分发）
]
