"""7.6 · Lleva los tableros a la rejilla fina 24 × 12 (esquema 2).

Crea una versión nueva de cada tablero y de cada plantilla duplicando las coordenadas y
los tamaños de sus tarjetas. Las versiones con el esquema 1 se conservan para el historial.
"""

import copy

from django.db import migrations

ESQUEMA = 2


def migrar_conf(conf):
    if not isinstance(conf, dict):
        return conf
    nueva = copy.deepcopy(conf)
    nueva["esquema"] = ESQUEMA
    for pagina in nueva.get("paginas") or []:
        for tarjeta in pagina.get("tarjetas") or []:
            for clave in ("x", "y", "w", "h"):
                valor = tarjeta.get(clave)
                if isinstance(valor, int) and not isinstance(valor, bool):
                    tarjeta[clave] = valor * 2
    return nueva


def forwards(apps, schema_editor):
    Tablero = apps.get_model("analitica", "TableroAnalitica")
    Version = apps.get_model("analitica", "VersionTablero")
    for tablero in Tablero.objects.all().iterator():
        ultima = Version.objects.filter(tablero=tablero).order_by("-numero").first()
        if ultima is None:
            continue
        Version.objects.create(
            tablero=tablero,
            numero=ultima.numero + 1,
            conf=migrar_conf(ultima.conf),
            creada_por=None,
        )


class Migration(migrations.Migration):
    dependencies = [("analitica", "0003_variables_tarjeta")]

    operations = [
        migrations.RunPython(forwards, migrations.RunPython.noop),
    ]
