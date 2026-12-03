"""Catálogo global de tipos de área con sus rangos por variable.

El catálogo es de Núcleo (``organizacion`` nula) y solo lo lee cada organización: se puede
duplicar como propio para ajustarlo. Los valores salen de ASHRAE 55 (confort térmico) y 62.1
(ventilación, CO₂ ≤ 1000 ppm), de NOM-251-SSA1-2009 para la cadena fría y de los umbrales
operativos que ya usa la demostración; el detalle está en ``Context/api/contrato-api.md``.
"""

from decimal import Decimal

from django.db import migrations

# nombre, descripción, rangos {variable: (peligro_min, advertencia_min, advertencia_max, peligro_max)}
TIPOS = [
    (
        "Oficina",
        "Espacios de trabajo administrativo con ocupación continua.",
        {
            "TEMP": ("18", "20", "26", "28"),
            "HUM": ("30", "35", "60", "65"),
            "AIRE": ("0", "0", "900", "1000"),
        },
    ),
    (
        "Aula o guardería",
        "Aulas, estancias infantiles y comedores con ocupación infantil.",
        {
            "TEMP": ("18", "20", "26", "28"),
            "HUM": ("30", "35", "57", "60"),
            "AIRE": ("0", "0", "900", "1000"),
        },
    ),
    (
        "Laboratorio",
        "Laboratorios y salas limpias con control de calidad.",
        {
            "TEMP": ("16", "18", "24", "26"),
            "HUM": ("35", "38", "57", "60"),
            "AIRE": ("0", "0", "900", "1000"),
        },
    ),
    (
        "Consultorio",
        "Consultorios y áreas de atención a pacientes.",
        {
            "TEMP": ("19", "21", "25", "27"),
            "HUM": ("30", "40", "60", "70"),
            "AIRE": ("0", "0", "1000", "1500"),
        },
    ),
    (
        "Producción",
        "Naves y líneas de producción con operación continua.",
        {
            "TEMP": ("18", "20", "26.5", "28"),
            "HUM": ("30", "35", "60", "65"),
            "AIRE": ("0", "0", "900", "1000"),
        },
    ),
    (
        "Almacén",
        "Bodegas y almacenes sin ocupación permanente.",
        {
            "TEMP": ("10", "15", "30", "35"),
            "HUM": ("20", "30", "70", "80"),
            "AIRE": ("0", "0", "1000", "1500"),
        },
    ),
    (
        "Cuarto frío",
        "Cámaras y cuartos refrigerados para insumos y alimentos.",
        {
            "TEMP": ("0", "2", "8", "10"),
            "HUM": ("40", "50", "70", "80"),
            "AIRE": ("0", "0", "1000", "1500"),
        },
    ),
]


def cargar_tipos(apps, schema_editor):
    TipoArea = apps.get_model("organizaciones", "TipoArea")
    RangoTipoArea = apps.get_model("umbrales", "RangoTipoArea")
    for nombre, descripcion, rangos in TIPOS:
        tipo, _ = TipoArea.objects.update_or_create(
            organizacion=None,
            nombre=nombre,
            defaults={"descripcion": descripcion, "activo": True},
        )
        for variable, limites in rangos.items():
            peligro_min, advertencia_min, advertencia_max, peligro_max = (
                Decimal(valor) for valor in limites
            )
            RangoTipoArea.objects.update_or_create(
                tipo_area=tipo,
                variable_id=variable,
                defaults={
                    "peligro_min": peligro_min,
                    "advertencia_min": advertencia_min,
                    "advertencia_max": advertencia_max,
                    "peligro_max": peligro_max,
                },
            )


def quitar_tipos(apps, schema_editor):
    TipoArea = apps.get_model("organizaciones", "TipoArea")
    TipoArea.objects.filter(
        organizacion__isnull=True, nombre__in=[nombre for nombre, _, _ in TIPOS]
    ).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("catalogos", "0002_datos_iniciales"),
        ("umbrales", "0002_umbral_personalizado_rangotipoarea"),
    ]

    operations = [migrations.RunPython(cargar_tipos, quitar_tipos)]
