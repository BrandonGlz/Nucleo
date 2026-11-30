"""Reglas de negocio de los dispositivos."""

import logging
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import ExpressionWrapper, F, fields
from django.db.models.functions import Coalesce, Greatest
from django.utils import timezone

from apps.avisos import servicios as avisos
from apps.dispositivos.models import (
    DIAS_AVISO_SENSOR,
    DIAS_VIDA_SENSOR,
    AvisoVidaSensor,
    Dispositivo,
    Sensor,
)
from apps.tiempo_real import eventos
from common import roles

logger = logging.getLogger(__name__)

ESTADOS_SIN_SEGUIMIENTO = (
    roles.DISPOSITIVO_MANTENIMIENTO,
    roles.DISPOSITIVO_BAJA,
    roles.DISPOSITIVO_SIN_CONEXION,
)


def marcar_sin_conexion(ahora=None):
    """Marca como "Sin conexión" los dispositivos que dejaron de enviar lecturas.

    Un dispositivo se considera sin conexión cuando pasan más de
    ``NUCLEO_SIN_CONEXION_FACTOR`` intervalos de muestreo sin recibir datos.
    Cada uno avisa en la campana a sus responsables (``apps.avisos``). Devuelve los
    dispositivos marcados.
    """

    ahora = ahora or timezone.now()
    factor = settings.NUCLEO_SIN_CONEXION_FACTOR
    vencidos = (
        Dispositivo.objects.exclude(estado_dispositivo_id__in=ESTADOS_SIN_SEGUIMIENTO)
        .select_related("area")
        .filter(ultima_conexion__isnull=False)
        .annotate(
            # Si el ESP informa otro intervalo (no le llegó la configuración), se usa el más
            # largo de los dos: así no se marca sin conexión a uno que sí está enviando.
            limite=ExpressionWrapper(
                Greatest(
                    F("intervalo_muestreo_seg"),
                    Coalesce(F("intervalo_reportado_seg"), F("intervalo_muestreo_seg")),
                )
                * factor
                * timedelta(seconds=1),
                output_field=fields.DurationField(),
            )
        )
        .filter(ultima_conexion__lt=ahora - F("limite"))
    )
    marcados = list(vencidos)
    if marcados:
        Dispositivo.objects.filter(pk__in=[d.pk for d in marcados]).update(
            estado_dispositivo_id=roles.DISPOSITIVO_SIN_CONEXION
        )
        for dispositivo in marcados:
            dispositivo.estado_dispositivo_id = roles.DISPOSITIVO_SIN_CONEXION
            eventos.estado_dispositivo(dispositivo)
            avisos.dispositivo_sin_conexion(dispositivo)
        logger.warning("Dispositivos sin conexión: %s", [d.codigo_mqtt for d in marcados])
    return marcados


def revisar_vida_sensores(hoy=None):
    """Avisa el cambio preventivo de los sensores a las 20 000 h de servicio (SRS 3.3.5).

    Se corre a diario: 30 días antes del vencimiento avisa una vez a los ADMIN de la
    organización y a los SUPER del área, y otra vez al cumplirse las horas. La puesta en servicio
    forma parte de la marca de cada aviso: al registrar un cambio (fecha nueva) la cuenta empieza
    de cero y los avisos se envían otra vez. Los sensores de equipos dados de baja no avisan.
    Devuelve los avisos creados.
    """

    hoy = hoy or timezone.localdate()
    sensores = (
        Sensor.objects.filter(fecha_puesta_servicio__isnull=False)
        .exclude(dispositivo__estado_dispositivo_id=roles.DISPOSITIVO_BAJA)
        .select_related("dispositivo__area")
    )
    creados = []
    for sensor in sensores:
        limite = sensor.fecha_puesta_servicio + timedelta(days=DIAS_VIDA_SENSOR)
        if hoy >= limite:
            tipo = AvisoVidaSensor.Tipo.CUMPLIDO
        elif hoy >= limite - timedelta(days=DIAS_AVISO_SENSOR):
            tipo = AvisoVidaSensor.Tipo.PROXIMO
        else:
            continue
        nuevos = avisos.sensor_cambio(sensor, tipo, limite, hoy)
        if nuevos:
            AvisoVidaSensor.objects.get_or_create(
                sensor=sensor,
                fecha_puesta_servicio=sensor.fecha_puesta_servicio,
                tipo=tipo,
            )
            creados.extend(nuevos)
    return creados


def publicar_configuracion_al_confirmar(dispositivo):
    """Envía al dispositivo su intervalo y umbrales cuando la transacción se confirma."""
    if not settings.MQTT_PUBLICAR_CONFIG:
        return

    def _publicar():
        from apps.mediciones.mqtt import publicar_configuracion

        publicar_configuracion(dispositivo)

    transaction.on_commit(_publicar)
