"""7.5 · Lleva la variable del filtro global a cada tarjeta.

Crea una versión nueva de cada tablero (y de cada plantilla) con las tarjetas que usaban
«filtro» cambiadas a «todas» o a la variable por omisión del tablero, y quita
``filtros.variable`` de la configuración. Las versiones anteriores se conservan.
"""

import copy

from django.db import migrations

VARIABLES = ("TEMP", "HUM", "AIRE")
INDICADORES_CON_TODAS = ("alertas", "alertas_pendientes", "cumplimiento", "lecturas")
METRICAS_CON_TODAS = ("cumplimiento", "alertas", "lecturas")


def _variable_para(tarjeta, por_omision):
    tipo = tarjeta.get("tipo")
    opciones = tarjeta.get("opciones") or {}
    if "variable" not in opciones:
        return None
    if tipo == "kpi" and opciones.get("indicador") in INDICADORES_CON_TODAS:
        return "todas"
    if tipo in ("barras", "ranking") and opciones.get("metrica") in METRICAS_CON_TODAS:
        return "todas"
    if tipo == "mapa_calor" and opciones.get("alertas"):
        return "todas"
    return por_omision


def migrar_conf(conf):
    """Devuelve la configuración al esquema de variables por tarjeta (sin mutar la original)."""
    if not isinstance(conf, dict):
        return conf
    nueva = copy.deepcopy(conf)
    filtros = nueva.get("filtros") if isinstance(nueva.get("filtros"), dict) else {}
    por_omision = filtros.get("variable")
    if por_omision not in VARIABLES:
        por_omision = "TEMP"
    filtros.pop("variable", None)
    nueva["filtros"] = filtros
    for pagina in nueva.get("paginas") or []:
        for tarjeta in pagina.get("tarjetas") or []:
            opciones = tarjeta.get("opciones")
            if not isinstance(opciones, dict) or opciones.get("variable") != "filtro":
                continue
            variable = _variable_para(tarjeta, por_omision)
            if variable:
                opciones["variable"] = variable
    return nueva


def forwards(apps, schema_editor):
    Tablero = apps.get_model("analitica", "TableroAnalitica")
    Version = apps.get_model("analitica", "VersionTablero")
    for tablero in Tablero.objects.all().iterator():
        ultima = Version.objects.filter(tablero=tablero).order_by("-numero").first()
        if ultima is None:
            continue
        nueva = migrar_conf(ultima.conf)
        Version.objects.create(
            tablero=tablero,
            numero=ultima.numero + 1,
            conf=nueva,
            creada_por=None,
        )


class Migration(migrations.Migration):
    dependencies = [("analitica", "0002_plantillas")]

    operations = [
        migrations.RunPython(forwards, migrations.RunPython.noop),
    ]
