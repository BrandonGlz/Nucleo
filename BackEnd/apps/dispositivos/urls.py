from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .flasheo import (
    ArchivosOrganizacionView,
    ConfiguracionOrganizacionView,
    InventarioFlasheoView,
    MicropythonOrganizacionView,
)
from .views import DispositivoViewSet, SensorViewSet

router = DefaultRouter()
router.register("dispositivos", DispositivoViewSet, basename="dispositivo")
router.register("sensores", SensorViewSet, basename="sensor")

# La carga de firmware va antes del router: «flasheo» no es el número de un dispositivo.
urlpatterns = [
    path("dispositivos/flasheo/", InventarioFlasheoView.as_view(), name="flasheo"),
    path(
        "dispositivos/flasheo/micropython/<str:chip>/",
        MicropythonOrganizacionView.as_view(),
        name="flasheo-micropython",
    ),
    path(
        "dispositivos/flasheo/archivos/",
        ArchivosOrganizacionView.as_view(),
        name="flasheo-archivos",
    ),
    path(
        "dispositivos/flasheo/configuracion/",
        ConfiguracionOrganizacionView.as_view(),
        name="flasheo-configuracion",
    ),
    path("", include(router.urls)),
]
