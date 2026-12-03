"""Activa la extensión `unaccent` de PostgreSQL para buscar sin acentos.

La usan las búsquedas de Reportes (`__unaccent__icontains`). El usuario de la base debe
poder crear extensiones (el superusuario de los contenedores y de CI puede; ver
`Context/base-de-datos/postgresql-docker.md`).
"""

from django.contrib.postgres.operations import UnaccentExtension
from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("reportes", "0015_envioreporte"),
    ]

    operations = [
        UnaccentExtension(),
    ]
