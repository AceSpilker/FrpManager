from django.urls import path

from . import views

urlpatterns = [
    path("captcha/", views.captcha),
    path("login/", views.login),
    path("refresh/", views.refresh),
    path("logout/", views.logout),
    path("userinfo/", views.userinfo),
    path("menus/", views.menus),
    path("ws-ticket/", views.ws_ticket),
]
