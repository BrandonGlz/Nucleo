"""Acciones sobre dispositivos que comparten la edición individual y las acciones por lote.

Van aparte de ``services`` porque la herencia de umbrales ya depende de ese módulo.
"""

from django.db import transaction

from apps.dispositivos.models import DispositivoEncargado
from apps.dispositivos.services import publicar_configuracion_al_confirmar
from apps.organizaciones.models import Area
from apps.umbrales import herencia
from common import roles


def olvidar_encargados_precargados(dispositivo):
    """Quita la copia de los encargados que precarga la vista: después de un cambio ya no sirve."""
    if hasattr(dispositivo, "_asignaciones_para_api"):
        delattr(dispositivo, "_asignaciones_para_api")


def error_de_encargado(usuario, area, organizacion_id):
    """Mensaje de error si el usuario no puede ser encargado del área, o ``None``."""
    if usuario.rol_id not in (roles.OPERADOR, roles.SUPERVISOR):
        return "El usuario debe ser operador o supervisor."
    if usuario.estado_usuario_id != roles.USUARIO_ACTIVO:
        return "El encargado no está activo."
    if usuario.organizacion_id != organizacion_id:
        return "El encargado no pertenece a la organización."
    if area is not None and usuario.area_id != area.pk:
        return "El encargado no pertenece al área del dispositivo."
    return None


def guardar_encargados(dispositivo, usuarios, *, reemplazar=True):
    """Deja a ``usuarios`` como encargados; sin ``reemplazar`` los suma a los que ya están."""
    if reemplazar:
        dispositivo.asignaciones_encargado.all().delete()
        actuales = set()
    else:
        actuales = set(dispositivo.asignaciones_encargado.values_list("usuario_id", flat=True))
    for usuario in usuarios:
        if usuario.pk not in actuales:
            DispositivoEncargado.objects.create(dispositivo=dispositivo, usuario=usuario)
    olvidar_encargados_precargados(dispositivo)


def completar_cambio_de_area(dispositivo, area_anterior, actor):
    """Efectos de guardar un dispositivo en su área (haya cambiado o no).

    Quita a los encargados que no son del área, libera el ESP de Nico del área anterior, aplica los
    umbrales del tipo de área y publica la configuración del equipo.
    """
    dispositivo.asignaciones_encargado.exclude(usuario__area_id=dispositivo.area_id).delete()
    olvidar_encargados_precargados(dispositivo)
    if dispositivo.area_id != area_anterior:
        Area.objects.filter(pk=area_anterior, puente_nico_id=dispositivo.pk).update(
            puente_nico=None
        )
    aplicado = {"umbrales": 0}
    if dispositivo.area.tipo_id:
        aplicado = herencia.aplicar_tipo_area(dispositivo.area, actor, dispositivos=[dispositivo])
    if not aplicado["umbrales"]:
        publicar_configuracion_al_confirmar(dispositivo)


@transaction.atomic
def mover_a_area(dispositivo, area, actor):
    """Pasa el dispositivo al área con todos sus efectos."""
    anterior = dispositivo.area_id
    if anterior != area.pk:
        dispositivo.area = area
        dispositivo.save(update_fields=["area"])
    completar_cambio_de_area(dispositivo, anterior, actor)
