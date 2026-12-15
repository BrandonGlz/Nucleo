"""Carga de firmware por USB desde la web de la organización (página «Cargar firmware»).

Es la versión para el administrador de una organización de lo que la consola de administración
ofrece al administrador de plataforma (``apps/consola/flasheo.py``): mismo inventario, mismas
imágenes y misma configuración, pero la contraseña MQTT solo se genera para dispositivos de su
organización.

- ``GET  dispositivos/flasheo/``: qué hay (MicroPython por chip y archivos de Núcleo).
- ``GET  dispositivos/flasheo/micropython/<chip>/``: la imagen de MicroPython (binaria) del chip.
- ``GET  dispositivos/flasheo/archivos/``: los archivos de Núcleo en base64 (sin secrets.py).
- ``POST dispositivos/flasheo/configuracion/``: arma el ``secrets.py`` de un dispositivo suyo;
  crea una contraseña MQTT nueva, la da de alta en Mosquitto y recarga el broker.

Solo el rol ADMIN. Las imágenes y el código son los mismos para todas las organizaciones (salen
del repositorio desplegado); lo que se acota por organización es el dispositivo que se configura:
uno ajeno responde 404, igual que en el resto de la API.
"""

from rest_framework.exceptions import NotFound
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.consola.flasheo import (
    ArchivosView,
    ConfiguracionSerializer,
    FlasheoView,
    MicropythonView,
    armar_configuracion,
    dispositivo_activo,
)
from common import roles
from common.permissions import PermisoPorRol
from common.scoping import dispositivos_visibles


class SoloAdministrador:
    """Sustituye el permiso de superusuario de la consola por el rol ADMIN de la organización."""

    permission_classes = [PermisoPorRol]
    roles_lectura = (roles.ADMIN,)
    roles_escritura = (roles.ADMIN,)


class InventarioFlasheoView(SoloAdministrador, FlasheoView):
    pass


class MicropythonOrganizacionView(SoloAdministrador, MicropythonView):
    pass


class ArchivosOrganizacionView(SoloAdministrador, ArchivosView):
    pass


class ConfiguracionOrganizacionView(SoloAdministrador, APIView):
    def post(self, request):
        datos = ConfiguracionSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        d = datos.validated_data
        propios = dispositivos_visibles(request.user)
        # Uno de otra organización no se distingue de uno inexistente.
        if not propios.filter(pk=d["dispositivo"]).exists():
            raise NotFound("Ese dispositivo no existe.")
        dispositivo = dispositivo_activo(propios, d["dispositivo"])
        return Response(armar_configuracion(request, dispositivo, d, "la web de Núcleo"))
