"""Organizaciones clientes y sus áreas."""

from django.db import models
from django.db.models import Q
from django.db.models.functions import Now


class Organizacion(models.Model):
    """Organización a la que se presta el servicio; aísla los datos de cada cliente.

    Solo inician sesión los usuarios de una organización ``ACTIVA``; el administrador de
    plataforma la da de alta, la suspende o la da de baja.
    """

    class Estado(models.TextChoices):
        ACTIVA = "ACTIVA", "Activa"
        SUSPENDIDA = "SUSPENDIDA", "Suspendida"
        BAJA = "BAJA", "Dada de baja"

    num = models.AutoField(primary_key=True)
    nombre = models.CharField(max_length=120)
    dir_calle = models.CharField(max_length=100, null=True, blank=True)
    dir_numero = models.CharField(max_length=10, null=True, blank=True)
    dir_colonia = models.CharField(max_length=80, null=True, blank=True)
    ciudad = models.CharField(max_length=60, null=True, blank=True)
    telefono = models.CharField(max_length=15, null=True, blank=True)
    # Nombre del archivo en MEDIA_ROOT/logos; se entrega solo por la API con sesión.
    logo = models.CharField(max_length=255, null=True, blank=True)
    # Color de marca de los reportes en #RRGGBB; null usa el verde de Núcleo.
    color_reporte = models.CharField(max_length=7, null=True, blank=True)
    estado = models.CharField(max_length=12, choices=Estado.choices, db_default=Estado.ACTIVA)
    fecha_registro = models.DateTimeField(db_default=Now(), editable=False)

    class Meta:
        db_table = "organizacion"
        ordering = ["nombre"]
        verbose_name = "organización"
        verbose_name_plural = "organizaciones"
        constraints = [
            models.CheckConstraint(
                condition=Q(estado__in=["ACTIVA", "SUSPENDIDA", "BAJA"]),
                name="ck_organizacion_estado",
            ),
        ]

    def __str__(self):
        return self.nombre

    @property
    def esta_activa(self):
        return self.estado == self.Estado.ACTIVA


class TipoArea(models.Model):
    """Tipo de área con los rangos que heredan sus dispositivos.

    El catálogo global de Núcleo tiene ``organizacion`` nula y solo lo lee el resto de los
    roles; cada organización crea los suyos (ADMIN) o duplica un global para ajustarlo.
    """

    num = models.AutoField(primary_key=True)
    organizacion = models.ForeignKey(
        Organizacion,
        on_delete=models.PROTECT,
        db_column="organizacion_num",
        related_name="tipos_area",
        null=True,
        blank=True,
    )
    nombre = models.CharField(max_length=60)
    descripcion = models.CharField(max_length=200, null=True, blank=True)
    activo = models.BooleanField(db_default=True)

    class Meta:
        db_table = "tipo_area"
        ordering = ["organizacion", "nombre"]
        verbose_name = "tipo de área"
        verbose_name_plural = "tipos de área"
        constraints = [
            models.UniqueConstraint(
                fields=["nombre"],
                condition=Q(organizacion__isnull=True),
                name="uq_tipo_area_global_nombre",
            ),
            models.UniqueConstraint(
                fields=["organizacion", "nombre"],
                condition=Q(organizacion__isnull=False),
                name="uq_tipo_area_organizacion_nombre",
            ),
        ]

    def __str__(self):
        return f"{self.nombre} ({self.organizacion or 'Núcleo'})"

    @property
    def es_global(self):
        return self.organizacion_id is None


class Area(models.Model):
    """Área o punto crítico de una organización donde se instalan dispositivos."""

    num = models.AutoField(primary_key=True)
    organizacion = models.ForeignKey(
        Organizacion,
        on_delete=models.PROTECT,
        db_column="organizacion_num",
        related_name="areas",
    )
    nombre = models.CharField(max_length=80)
    descripcion = models.CharField(max_length=200, null=True, blank=True)
    # Tipo de área: sus rangos completan los umbrales no personalizados de los dispositivos.
    tipo = models.ForeignKey(
        "organizaciones.TipoArea",
        on_delete=models.SET_NULL,
        db_column="tipo_area_num",
        related_name="areas",
        null=True,
        blank=True,
    )
    # Formato predeterminado para los reportes de esta área.
    formato_reporte = models.ForeignKey(
        "reportes.FormatoReporte",
        on_delete=models.SET_NULL,
        db_column="formato_reporte_num",
        related_name="areas_predeterminado",
        null=True,
        blank=True,
    )
    # ESP32 que hace de puente de Nico AI para las preguntas de toda el área.
    puente_nico = models.ForeignKey(
        "dispositivos.Dispositivo",
        on_delete=models.SET_NULL,
        db_column="puente_nico_num",
        related_name="areas_como_puente",
        null=True,
        blank=True,
    )

    class Meta:
        db_table = "area"
        ordering = ["organizacion", "nombre"]
        verbose_name = "área"
        verbose_name_plural = "áreas"
        constraints = [
            models.UniqueConstraint(
                fields=["organizacion", "nombre"],
                name="uq_area_organizacion_nombre",
            ),
        ]

    def __str__(self):
        return f"{self.nombre} ({self.organizacion})"
