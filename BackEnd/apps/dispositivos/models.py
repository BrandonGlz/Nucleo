"""Dispositivos IoT (ESP32) y los sensores que llevan montados."""

from django.db import models
from django.db.models import Q
from django.db.models.functions import Now

from common import roles

# Cambio preventivo de cada sensor a las 20 000 horas de uso (SRS 3.3.5): 20 000 h ≈ 833 días.
HORAS_VIDA_SENSOR = 20_000
DIAS_VIDA_SENSOR = 833
DIAS_AVISO_SENSOR = 30


_SIN_TOCAR = object()


class DispositivoManager(models.Manager):
    """Crea dispositivos aceptando ``operador`` por compatibilidad con el código existente.

    El campo antiguo ya no existe: el operador se guarda como el primer encargado. Este
    puente evita romper pruebas y llamadas internas que aún usan ``operador=`` al crear.
    """

    def create(self, **kwargs):
        operador = kwargs.pop("operador", _SIN_TOCAR)
        operador_id = kwargs.pop("operador_id", _SIN_TOCAR)
        dispositivo = super().create(**kwargs)
        if operador is not _SIN_TOCAR:
            dispositivo.operador = operador
        elif operador_id is not _SIN_TOCAR:
            dispositivo._asignar_operador_legacy(operador_id)
        return dispositivo


class Dispositivo(models.Model):
    """Dispositivo instalado en un área.

    Guarda su código MQTT (client id y tópico), su intervalo de muestreo y los estados que
    se derivan de sus lecturas: última conexión, batería y último arranque (inicio de los
    20 minutos de calentamiento del CCS811). Los encargados son usuarios OPER o SUPER del
    área; el primero conserva la compatibilidad con los campos antiguos ``operador``.
    """

    num = models.AutoField(primary_key=True)
    area = models.ForeignKey(
        "organizaciones.Area",
        on_delete=models.PROTECT,
        db_column="area_num",
        related_name="dispositivos",
        db_index=False,
    )
    estado_dispositivo = models.ForeignKey(
        "catalogos.EstadoDispositivo",
        on_delete=models.PROTECT,
        db_column="estado_dispositivo_codigo",
        related_name="dispositivos",
        default=roles.DISPOSITIVO_SIN_CONEXION,
    )
    encargados = models.ManyToManyField(
        "usuarios.Usuario",
        through="DispositivoEncargado",
        related_name="dispositivos_asignados",
        blank=True,
    )
    registrado_por = models.ForeignKey(
        "usuarios.Usuario",
        on_delete=models.PROTECT,
        db_column="registrado_por",
        related_name="dispositivos_registrados",
    )
    nombre = models.CharField(max_length=60)
    codigo_mqtt = models.CharField(max_length=40, unique=True)
    intervalo_muestreo_seg = models.SmallIntegerField(db_default=60)
    nivel_bateria = models.SmallIntegerField(null=True, blank=True)
    # Voltaje de la celda que informa el ESP32 (MAX17048) con cada lectura; vacío sin medidor.
    voltaje_bateria = models.DecimalField(max_digits=4, decimal_places=3, null=True, blank=True)
    # Intervalo con el que el ESP32 mide de verdad (lo manda en cada lectura desde el firmware
    # 1.1.5). Distinto de intervalo_muestreo_seg: aún no le llega la configuración.
    intervalo_reportado_seg = models.SmallIntegerField(null=True, blank=True)
    ultima_conexion = models.DateTimeField(null=True, blank=True)
    ultimo_arranque = models.DateTimeField(null=True, blank=True)
    # La consola de administración elige qué equipos reciben la actualización remota (OTA).
    recibe_ota = models.BooleanField(db_default=False, default=False)
    # ESP32 físico que es la llave de Nico AI (se marca al cargarle firmware desde la consola);
    # se suma a IA_PUENTE_DISPOSITIVOS.
    puente_ia = models.BooleanField(db_default=False, default=False)
    # Versión de firmware que trae el ESP32: la informa al revisar si hay actualización (OTA,
    # /puente/firmware/?version=), dos minutos después de arrancar y luego cada 6 horas.
    version_firmware = models.CharField(max_length=20, null=True, blank=True)
    version_reportada_en = models.DateTimeField(null=True, blank=True)
    fecha_alta = models.DateTimeField(db_default=Now(), editable=False)

    class Meta:
        db_table = "dispositivo"
        ordering = ["area", "nombre"]
        verbose_name = "dispositivo"
        verbose_name_plural = "dispositivos"
        indexes = [models.Index(fields=["area"], name="idx_dispositivo_area")]
        constraints = [
            models.CheckConstraint(
                condition=Q(intervalo_muestreo_seg__gte=5, intervalo_muestreo_seg__lte=120),
                name="ck_dispositivo_intervalo",
            ),
            models.CheckConstraint(
                condition=Q(nivel_bateria__isnull=True)
                | Q(nivel_bateria__gte=0, nivel_bateria__lte=100),
                name="ck_dispositivo_bateria",
            ),
        ]

    objects = DispositivoManager()

    def __str__(self):
        return f"{self.nombre} [{self.codigo_mqtt}]"

    @property
    def organizacion_id(self):
        return self.area.organizacion_id

    def _asignar_operador_legacy(self, usuario):
        """Deja a una sola persona como encargada (equivalente al antiguo operador)."""
        pk = getattr(usuario, "pk", usuario)
        if self.pk is None:
            self._operador_pendiente = None if isinstance(pk, int) else usuario
            self._operador_pendiente_id = pk
            return
        DispositivoEncargado.objects.filter(dispositivo_id=self.pk).delete()
        if pk is not None:
            DispositivoEncargado.objects.create(dispositivo_id=self.pk, usuario_id=pk)

    @property
    def operador(self):
        """Primer encargado (compatibilidad con la API y el código anterior)."""
        if self.pk is None:
            return self.__dict__.get("_operador_pendiente")
        fila = (
            DispositivoEncargado.objects.filter(dispositivo_id=self.pk)
            .select_related("usuario")
            .order_by("fecha_asignacion", "num")
            .first()
        )
        return fila.usuario if fila is not None else None

    @operador.setter
    def operador(self, usuario):
        self._asignar_operador_legacy(usuario)

    @property
    def operador_id(self):
        if self.pk is None:
            return self.__dict__.get("_operador_pendiente_id")
        return (
            DispositivoEncargado.objects.filter(dispositivo_id=self.pk)
            .order_by("fecha_asignacion", "num")
            .values_list("usuario_id", flat=True)
            .first()
        )

    def save(self, *args, **kwargs):
        # Soportar save(update_fields=["operador"]) de código legado sin tocar un campo inexistente.
        update_fields = kwargs.get("update_fields")
        if update_fields is not None and "operador" in update_fields:
            kwargs["update_fields"] = [campo for campo in update_fields if campo != "operador"]
            if not kwargs["update_fields"]:
                self._aplicar_operador_pendiente()
                return
        super().save(*args, **kwargs)
        self._aplicar_operador_pendiente()

    def _aplicar_operador_pendiente(self):
        if self.pk is None or "_operador_pendiente_id" not in self.__dict__:
            return
        pendiente_id = self.__dict__.pop("_operador_pendiente_id", None)
        self.__dict__.pop("_operador_pendiente", None)
        if pendiente_id is not None:
            DispositivoEncargado.objects.get_or_create(
                dispositivo_id=self.pk, usuario_id=pendiente_id
            )


class DispositivoEncargado(models.Model):
    """Asignación de una persona como encargada de un dispositivo (tabla propia de la M2M)."""

    num = models.AutoField(primary_key=True)
    dispositivo = models.ForeignKey(
        Dispositivo,
        on_delete=models.CASCADE,
        db_column="dispositivo_num",
        related_name="asignaciones_encargado",
    )
    usuario = models.ForeignKey(
        "usuarios.Usuario",
        on_delete=models.PROTECT,
        db_column="usuario_num",
        related_name="asignaciones_dispositivo",
    )
    fecha_asignacion = models.DateTimeField(db_default=Now(), editable=False)

    class Meta:
        db_table = "dispositivo_encargado"
        ordering = ["dispositivo", "fecha_asignacion", "num"]
        verbose_name = "encargado de dispositivo"
        verbose_name_plural = "encargados de dispositivo"
        constraints = [
            models.UniqueConstraint(
                fields=["dispositivo", "usuario"],
                name="uq_dispositivo_encargado",
            ),
        ]

    def __str__(self):
        return f"{self.dispositivo} · {self.usuario}"


class Sensor(models.Model):
    """Sensor físico montado en un dispositivo (DHT22 y CCS811).

    Registra su estado, el inicio y el fin del acondicionamiento de 48 horas del CCS811 antes de
    su primera puesta en servicio, su última calibración y la puesta en servicio desde la que se
    cuentan las 20 000 horas de su cambio preventivo.
    """

    num = models.AutoField(primary_key=True)
    dispositivo = models.ForeignKey(
        Dispositivo,
        on_delete=models.PROTECT,
        db_column="dispositivo_num",
        related_name="sensores",
    )
    estado_sensor = models.ForeignKey(
        "catalogos.EstadoSensor",
        on_delete=models.PROTECT,
        db_column="estado_sensor_codigo",
        related_name="sensores",
        default=roles.SENSOR_OPERANDO,
    )
    modelo = models.CharField(max_length=30)
    funcion = models.CharField(max_length=100, null=True, blank=True)
    inicio_acondicionamiento = models.DateField(null=True, blank=True)
    fecha_acondicionamiento = models.DateField(null=True, blank=True)  # fin de las 48 h
    fecha_calibracion = models.DateField(null=True, blank=True)
    # Puesta en servicio actual: las 20 000 h del cambio preventivo se cuentan desde aquí y al
    # registrar un cambio se pone la fecha nueva (la cuenta vuelve a cero).
    fecha_puesta_servicio = models.DateField(null=True, blank=True)

    class Meta:
        db_table = "sensor"
        ordering = ["dispositivo", "modelo"]
        verbose_name = "sensor"
        verbose_name_plural = "sensores"
        constraints = [
            models.UniqueConstraint(
                fields=["dispositivo", "modelo"],
                name="uq_sensor_dispositivo_modelo",
            ),
        ]

    def __str__(self):
        return f"{self.modelo} · {self.dispositivo.codigo_mqtt}"


class AvisoVidaSensor(models.Model):
    """Aviso ya enviado por el cambio preventivo de un sensor (SRS 3.3.5).

    La llave incluye la puesta en servicio: al registrar un cambio empieza una cuenta nueva y
    los dos avisos (30 días antes y al cumplir las 20 000 h) se vuelven a enviar una sola vez.
    """

    class Tipo(models.TextChoices):
        PROXIMO = "PROXIMO", "Faltan 30 días"
        CUMPLIDO = "CUMPLIDO", "Cumplió 20 000 h"

    num = models.BigAutoField(primary_key=True)
    sensor = models.ForeignKey(
        Sensor,
        on_delete=models.CASCADE,
        db_column="sensor_num",
        related_name="avisos_vida",
    )
    fecha_puesta_servicio = models.DateField()
    tipo = models.CharField(max_length=10, choices=Tipo.choices)
    enviado_en = models.DateTimeField(db_default=Now(), editable=False)

    class Meta:
        db_table = "aviso_vida_sensor"
        ordering = ["sensor", "-fecha_puesta_servicio", "tipo"]
        verbose_name = "aviso de vida del sensor"
        verbose_name_plural = "avisos de vida de los sensores"
        constraints = [
            models.UniqueConstraint(
                fields=["sensor", "fecha_puesta_servicio", "tipo"],
                name="uq_aviso_vida_sensor",
            ),
            models.CheckConstraint(
                condition=Q(tipo__in=["PROXIMO", "CUMPLIDO"]),
                name="ck_aviso_vida_sensor_tipo",
            ),
        ]

    def __str__(self):
        return f"{self.sensor} · {self.tipo} · {self.fecha_puesta_servicio}"
