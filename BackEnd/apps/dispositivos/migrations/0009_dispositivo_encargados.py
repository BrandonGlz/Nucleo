# Encargados múltiples por dispositivo: tabla propia con fecha de asignación.

import django.db.models.deletion
import django.db.models.functions.datetime
from django.conf import settings
from django.db import migrations, models


def copiar_operador(apps, schema_editor):
    """El operador actual queda como primer encargado de cada dispositivo."""
    Dispositivo = apps.get_model("dispositivos", "Dispositivo")
    Encargado = apps.get_model("dispositivos", "DispositivoEncargado")
    for dispositivo in Dispositivo.objects.exclude(operador_id=None).iterator():
        Encargado.objects.get_or_create(
            dispositivo_id=dispositivo.pk,
            usuario_id=dispositivo.operador_id,
        )


def restaurar_operador(apps, schema_editor):
    """Reverso: el primer encargado vuelve a ``operador`` antes de quitar la tabla."""
    Dispositivo = apps.get_model("dispositivos", "Dispositivo")
    Encargado = apps.get_model("dispositivos", "DispositivoEncargado")
    for dispositivo in Dispositivo.objects.all().iterator():
        primero = (
            Encargado.objects.filter(dispositivo_id=dispositivo.pk)
            .order_by("fecha_asignacion", "num")
            .values_list("usuario_id", flat=True)
            .first()
        )
        if primero is not None:
            Dispositivo.objects.filter(pk=dispositivo.pk).update(operador_id=primero)


class Migration(migrations.Migration):
    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("dispositivos", "0008_sensor_fecha_puesta_servicio_avisovidasensor"),
    ]

    operations = [
        migrations.CreateModel(
            name="DispositivoEncargado",
            fields=[
                ("num", models.AutoField(primary_key=True, serialize=False)),
                (
                    "fecha_asignacion",
                    models.DateTimeField(
                        db_default=django.db.models.functions.datetime.Now(),
                        editable=False,
                    ),
                ),
                (
                    "dispositivo",
                    models.ForeignKey(
                        db_column="dispositivo_num",
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="asignaciones_encargado",
                        to="dispositivos.dispositivo",
                    ),
                ),
                (
                    "usuario",
                    models.ForeignKey(
                        db_column="usuario_num",
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="asignaciones_dispositivo",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                "verbose_name": "encargado de dispositivo",
                "verbose_name_plural": "encargados de dispositivo",
                "db_table": "dispositivo_encargado",
                "ordering": ["dispositivo", "fecha_asignacion", "num"],
                "constraints": [
                    models.UniqueConstraint(
                        fields=("dispositivo", "usuario"),
                        name="uq_dispositivo_encargado",
                    )
                ],
            },
        ),
        migrations.AddField(
            model_name="dispositivo",
            name="encargados",
            field=models.ManyToManyField(
                blank=True,
                related_name="dispositivos_asignados",
                through="dispositivos.DispositivoEncargado",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.RunPython(copiar_operador, restaurar_operador),
    ]
