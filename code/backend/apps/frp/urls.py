from django.urls import path

from . import views

urlpatterns = [
    path("configs/parse/", views.parse),
    path("configs/", views.config_list),
    path("configs/<int:config_id>/", views.config_detail),
    path("configs/<int:config_id>/versions/<int:vid>/raw/", views.version_raw),
    path("configs/<int:config_id>/versions/<int:vid>/derived/", views.version_derived),
    path("configs/<int:config_id>/versions/<int:vid>/verify/", views.version_verify),
    path("configs/<int:config_id>/diff/", views.config_diff),
    path("configs/<int:config_id>/rescan/", views.config_rescan),
    path("configs/<int:config_id>/apply/", views.config_apply),
    path("instances/", views.instance_list),
    path("instances/<int:instance_id>/", views.instance_patch),
    path("instances/<int:instance_id>/start/", views.instance_start),
    path("instances/<int:instance_id>/stop/", views.instance_stop),
    path("instances/<int:instance_id>/restart/", views.instance_restart),
    path("instances/<int:instance_id>/status/", views.instance_status),
    path("instances/<int:instance_id>/events/", views.instance_events),
    path("instances/<int:instance_id>/logs/", views.instance_logs),
    path("instances/<int:instance_id>/reload/", views.instance_reload),
    path("instances/<int:instance_id>/delete/", views.instance_delete),
    path("binaries/", views.binary_list),
    path("binaries/upload/", views.binary_upload),
    path("binaries/download/", views.binary_download),
    path("binaries/task/<str:task_id>/", views.binary_task),
    path("binaries/check-update/", views.binary_check_update),
    path("binaries/latest/", views.binary_latest),
    path("binaries/<int:binary_id>/", views.binary_delete),
    path("binaries/<int:binary_id>/verify/", views.binary_verify),
    path("binaries/<int:binary_id>/set-default/", views.binary_set_default),
]
