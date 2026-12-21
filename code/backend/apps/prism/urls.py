from django.urls import path

from . import views

urlpatterns = [
    path("login/", views.sso_login),
    path("webhook/", views.webhook),
]
