from django.contrib import admin
from django.http import JsonResponse
from django.shortcuts import redirect
from django.urls import include, path


def root(request):
    return redirect("admin:login")


def health(request):
    return JsonResponse({"ok": True})


urlpatterns = [
    path("", root),
    path("admin/", admin.site.urls),
    path("api/health", health),
    path("api/", include("core.urls")),
]
