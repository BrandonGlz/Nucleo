"""Actualiza el catálogo global de tipos de área a los siete tipos vigentes.

- «Aula o guardería»: sus áreas pasan a «Escuela» y el global se borra.
- «Producción» se renombra a «Producción de moldeo» con rangos nuevos.
- «Consultorio» y «Almacén»: por cada organización con áreas que los usaban se crea una
  copia propia con el mismo nombre y rangos, las áreas pasan a la copia y el global se borra.
- Los umbrales heredados (personalizado=False) se recalculan con los rangos del tipo nuevo;
  los personalizados no se tocan.

Si una organización ya tenía un tipo propio con ese nombre y otros rangos, la copia se llama
«<nombre> (Núcleo)» para no pisarlo.

El reverso restaura el catálogo anterior y las asignaciones de las áreas que se movieron.
Las áreas de «Escuela» y «Guardería» (también las creadas después) vuelven a «Aula o
guardería»; «Servidores» se conserva si alguna área ya lo usa; las copias propias se
reconocen por tener la descripción y los rangos del global (un tipo propio previo se queda).
"""

from decimal import Decimal

from django.db import migrations

# Rangos: (peligro_min, advertencia_min, advertencia_max, peligro_max). AIRE usa 0/0/adv/peligro.
NUEVOS = [
    (
        "Escuela",
        "Aulas y espacios escolares con ocupación de estudiantes.",
        {
            "TEMP": ("18", "20", "26", "28"),
            "HUM": ("30", "35", "60", "65"),
            "AIRE": ("0", "0", "900", "1000"),
        },
    ),
    (
        "Guardería",
        "Estancias infantiles y guarderías con ocupación de niños pequeños.",
        {
            "TEMP": ("20", "21", "25", "27"),
            "HUM": ("35", "40", "55", "60"),
            "AIRE": ("0", "0", "800", "1000"),
        },
    ),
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
        "Laboratorio",
        "Laboratorios y salas limpias con control de calidad.",
        {
            "TEMP": ("16", "18", "24", "26"),
            "HUM": ("35", "38", "57", "60"),
            "AIRE": ("0", "0", "900", "1000"),
        },
    ),
    (
        "Servidores",
        "Salas de servidores y equipos con control térmico estricto.",
        {
            "TEMP": ("15", "18", "27", "32"),
            "HUM": ("20", "30", "60", "70"),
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
    (
        "Producción de moldeo",
        "Naves y líneas de producción de moldeo con operación continua.",
        {
            "TEMP": ("16", "18", "28", "32"),
            "HUM": ("30", "40", "60", "70"),
            "AIRE": ("0", "0", "1000", "1500"),
        },
    ),
]

ANTERIORES = [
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


def _rangos(tabla):
    return {nombre: (desc, rangos) for nombre, desc, rangos in tabla}


def _guardar_rangos(RangoTipoArea, tipo, rangos):
    variables = []
    for variable, limites in rangos.items():
        variables.append(variable)
        campos = ("peligro_min", "advertencia_min", "advertencia_max", "peligro_max")
        valores = {
            campo: Decimal(valor) for campo, valor in zip(campos, limites, strict=True)
        }
        RangoTipoArea.objects.update_or_create(
            tipo_area=tipo, variable_id=variable, defaults=valores
        )
    RangoTipoArea.objects.filter(tipo_area=tipo).exclude(variable_id__in=variables).delete()


def _upsert_global(TipoArea, RangoTipoArea, nombre, descripcion, rangos):
    tipo, _ = TipoArea.objects.update_or_create(
        organizacion=None,
        nombre=nombre,
        defaults={"descripcion": descripcion, "activo": True},
    )
    _guardar_rangos(RangoTipoArea, tipo, rangos)
    return tipo


def _copiar_rangos(RangoTipoArea, origen, destino):
    for rango in origen.rangos.all():
        RangoTipoArea.objects.update_or_create(
            tipo_area=destino,
            variable_id=rango.variable_id,
            defaults={
                "peligro_min": rango.peligro_min,
                "advertencia_min": rango.advertencia_min,
                "advertencia_max": rango.advertencia_max,
                "peligro_max": rango.peligro_max,
            },
        )


def _limites(tipo):
    return {
        rango.variable_id: (
            rango.peligro_min,
            rango.advertencia_min,
            rango.advertencia_max,
            rango.peligro_max,
        )
        for rango in tipo.rangos.all()
    }


def _es_copia_de(tipo, global_viejo):
    """El tipo propio tiene la misma descripción y rangos que el global (es una copia exacta)."""
    return tipo.descripcion == global_viejo.descripcion and _limites(tipo) == _limites(global_viejo)


def _copia_propia(TipoArea, RangoTipoArea, global_viejo, organizacion_id):
    """Copia propia del global para la organización, sin pisar un tipo propio que ya exista.

    Si la organización ya tenía un tipo con ese nombre y es una copia exacta, se reutiliza; si
    tiene otros rangos (lo ajustó su ADMIN), la copia se llama «<nombre> (Núcleo)» para que
    sus áreas conserven los rangos del global.
    """
    existente = TipoArea.objects.filter(
        organizacion_id=organizacion_id, nombre=global_viejo.nombre
    ).first()
    if existente is not None and _es_copia_de(existente, global_viejo):
        return existente
    nombre = global_viejo.nombre
    if existente is not None:
        nombre = f"{global_viejo.nombre} (Núcleo)"
        otra = TipoArea.objects.filter(organizacion_id=organizacion_id, nombre=nombre).first()
        if otra is not None and _es_copia_de(otra, global_viejo):
            return otra
        indice = 2
        while TipoArea.objects.filter(organizacion_id=organizacion_id, nombre=nombre).exists():
            nombre = f"{global_viejo.nombre} (Núcleo {indice})"
            indice += 1
    copia = TipoArea.objects.create(
        organizacion_id=organizacion_id,
        nombre=nombre,
        descripcion=global_viejo.descripcion,
        activo=True,
    )
    _copiar_rangos(RangoTipoArea, global_viejo, copia)
    return copia


def _recalcular_heredados(apps, tipo_ids):
    """Aplica los rangos de los tipos indicados a los umbrales no personalizados de sus áreas."""
    if not tipo_ids:
        return
    Area = apps.get_model("organizaciones", "Area")
    Dispositivo = apps.get_model("dispositivos", "Dispositivo")
    Umbral = apps.get_model("umbrales", "Umbral")
    RangoTipoArea = apps.get_model("umbrales", "RangoTipoArea")
    Usuario = apps.get_model("usuarios", "Usuario")

    for area in Area.objects.filter(tipo_id__in=tipo_ids).select_related("tipo").iterator():
        rangos = list(RangoTipoArea.objects.filter(tipo_area_id=area.tipo_id))
        if not rangos:
            continue
        por_variable = {rango.variable_id: rango for rango in rangos}
        for dispositivo in Dispositivo.objects.filter(area_id=area.pk).iterator():
            existentes = {
                umbral.variable_id: umbral
                for umbral in Umbral.objects.filter(
                    dispositivo_id=dispositivo.pk,
                    variable_id__in=por_variable.keys(),
                )
            }
            for variable_id, rango in por_variable.items():
                umbral = existentes.get(variable_id)
                # Los umbrales personalizados no se tocan.
                if umbral is not None and umbral.personalizado:
                    continue
                limites = {
                    "peligro_min": rango.peligro_min,
                    "advertencia_min": rango.advertencia_min,
                    "advertencia_max": rango.advertencia_max,
                    "peligro_max": rango.peligro_max,
                }
                if umbral is None:
                    actor = (
                        Usuario.objects.filter(
                            organizacion_id=area.organizacion_id,
                            rol_id="ADMIN",
                            estado_usuario_id="ACT",
                        )
                        .order_by("pk")
                        .first()
                        or Usuario.objects.filter(
                            organizacion_id=area.organizacion_id
                        )
                        .order_by("pk")
                        .first()
                        or Usuario.objects.order_by("pk").first()
                    )
                    if actor is None:
                        continue
                    Umbral.objects.create(
                        dispositivo_id=dispositivo.pk,
                        variable_id=variable_id,
                        configurado_por_id=actor.pk,
                        personalizado=False,
                        **limites,
                    )
                    continue
                if all(getattr(umbral, campo) == valor for campo, valor in limites.items()):
                    continue
                for campo, valor in limites.items():
                    setattr(umbral, campo, valor)
                umbral.save()


def actualizar_catalogo(apps, schema_editor):
    TipoArea = apps.get_model("organizaciones", "TipoArea")
    Area = apps.get_model("organizaciones", "Area")
    RangoTipoArea = apps.get_model("umbrales", "RangoTipoArea")
    nuevos = _rangos(NUEVOS)
    afectados = set()

    # 1. Producción se renombra (conserva su número) a Producción de moldeo.
    viejo_prod = TipoArea.objects.filter(organizacion__isnull=True, nombre="Producción").first()
    nueva_prod = TipoArea.objects.filter(
        organizacion__isnull=True, nombre="Producción de moldeo"
    ).first()
    if viejo_prod is not None:
        if nueva_prod is None:
            viejo_prod.nombre = "Producción de moldeo"
            viejo_prod.save(update_fields=["nombre"])
            nueva_prod = viejo_prod
        else:
            Area.objects.filter(tipo_id=viejo_prod.pk).update(tipo_id=nueva_prod.pk)
            viejo_prod.delete()

    # 2. Consultorio y Almacén: copia propia por organización con áreas; luego se borra el global.
    for nombre in ("Consultorio", "Almacén"):
        global_viejo = TipoArea.objects.filter(
            organizacion__isnull=True, nombre=nombre
        ).first()
        if global_viejo is None:
            continue
        organizaciones = (
            Area.objects.filter(tipo_id=global_viejo.pk)
            .values_list("organizacion_id", flat=True)
            .distinct()
        )
        for organizacion_id in list(organizaciones):
            copia = _copia_propia(
                TipoArea, RangoTipoArea, global_viejo, organizacion_id
            )
            Area.objects.filter(
                organizacion_id=organizacion_id, tipo_id=global_viejo.pk
            ).update(tipo_id=copia.pk)
            afectados.add(copia.pk)
        global_viejo.delete()

    # 3. Aula o guardería pasa sus áreas a Escuela y se borra.
    escuela_desc, escuela_rangos = nuevos["Escuela"]
    escuela = _upsert_global(
        TipoArea, RangoTipoArea, "Escuela", escuela_desc, escuela_rangos
    )
    aula = TipoArea.objects.filter(organizacion__isnull=True, nombre="Aula o guardería").first()
    if aula is not None:
        Area.objects.filter(tipo_id=aula.pk).update(tipo_id=escuela.pk)
        aula.delete()

    # 4. Los siete tipos globales vigentes con sus descripciones y rangos.
    for nombre, descripcion, rangos in NUEVOS:
        tipo = _upsert_global(TipoArea, RangoTipoArea, nombre, descripcion, rangos)
        afectados.add(tipo.pk)

    # 5. Recalcular los umbrales heredados de todas las áreas de los tipos afectados.
    _recalcular_heredados(apps, afectados)


def restaurar_catalogo(apps, schema_editor):
    TipoArea = apps.get_model("organizaciones", "TipoArea")
    Area = apps.get_model("organizaciones", "Area")
    RangoTipoArea = apps.get_model("umbrales", "RangoTipoArea")
    afectados = set()

    # Producción de moldeo vuelve a llamarse Producción (conserva su número).
    moldeo = TipoArea.objects.filter(
        organizacion__isnull=True, nombre="Producción de moldeo"
    ).first()
    produccion = TipoArea.objects.filter(organizacion__isnull=True, nombre="Producción").first()
    if moldeo is not None:
        if produccion is None:
            moldeo.nombre = "Producción"
            moldeo.save(update_fields=["nombre"])
        else:
            Area.objects.filter(tipo_id=moldeo.pk).update(tipo_id=produccion.pk)
            moldeo.delete()

    # Restaurar los globales anteriores con sus rangos.
    globales = {}
    for nombre, descripcion, rangos in ANTERIORES:
        tipo = _upsert_global(TipoArea, RangoTipoArea, nombre, descripcion, rangos)
        globales[nombre] = tipo
        afectados.add(tipo.pk)

    # Escuela y Guardería vuelven a Aula o guardería (ninguna área queda sin tipo).
    for nombre in ("Escuela", "Guardería"):
        tipo = TipoArea.objects.filter(organizacion__isnull=True, nombre=nombre).first()
        if tipo is not None:
            Area.objects.filter(tipo_id=tipo.pk).update(tipo_id=globales["Aula o guardería"].pk)
            tipo.delete()
    # Servidores no tenía equivalente: solo se retira si ninguna área lo usa.
    servidores = TipoArea.objects.filter(organizacion__isnull=True, nombre="Servidores").first()
    if servidores is not None and not Area.objects.filter(tipo_id=servidores.pk).exists():
        servidores.delete()

    # Las copias propias que creó la ida (misma descripción y rangos que el global) devuelven
    # sus áreas al global y se borran; un tipo propio que la organización ya tenía se conserva.
    for nombre in ("Consultorio", "Almacén"):
        global_viejo = globales[nombre]
        candidatas = TipoArea.objects.filter(organizacion__isnull=False).filter(
            nombre__startswith=nombre
        )
        for copia in list(candidatas):
            if copia.nombre != nombre and not copia.nombre.startswith(f"{nombre} (Núcleo"):
                continue
            if not _es_copia_de(copia, global_viejo):
                continue
            Area.objects.filter(tipo_id=copia.pk).update(tipo_id=global_viejo.pk)
            copia.delete()

    # Recalcular umbrales heredados con los tipos anteriores.
    _recalcular_heredados(apps, afectados)


class Migration(migrations.Migration):
    dependencies = [
        ("catalogos", "0002_datos_iniciales"),
        ("dispositivos", "0010_remove_dispositivo_operador"),
        ("organizaciones", "0005_tipoarea_area_tipo_and_more"),
        ("umbrales", "0003_catalogo_tipos_area"),
    ]

    operations = [
        migrations.RunPython(actualizar_catalogo, restaurar_catalogo),
    ]
