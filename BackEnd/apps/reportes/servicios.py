"""Cálculo de cifras y generación de reportes."""

import calendar
import csv
import zipfile
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from io import BytesIO, StringIO

from django.db import transaction
from django.db.models import Avg, Count, Max, Min, Sum
from django.db.models.functions import TruncDay, TruncHour
from django.utils import timezone

from apps.alertas.models import Alerta
from apps.avisos import servicios as avisos
from apps.catalogos.models import VariableAmbiental
from apps.dispositivos.models import Sensor
from apps.mediciones.models import Lectura
from apps.organizaciones.models import Area
from apps.reportes import calculos, formatos, ia, pdf, progreso
from apps.reportes.models import EnvioReporte, ProgramacionReporte, Reporte
from apps.reportes.titulos import titulo_reporte
from apps.usuarios.models import Usuario
from common import correo, roles
from common.fechas import duracion_legible, periodo_texto


def _numero(valor):
    return None if valor is None else float(Decimal(valor).quantize(Decimal("0.01")))


def texto_alcance(organizacion, area, areas):
    """Texto del alcance: área, lista de áreas, «4 áreas» o toda la organización."""
    if areas:
        nombres = list(
            Area.objects.filter(organizacion=organizacion, num__in=areas)
            .order_by("nombre")
            .values_list("nombre", flat=True)
        )
        if len(nombres) > 3:
            return f"{len(nombres)} áreas"
        if len(nombres) == 2:
            return f"{nombres[0]} y {nombres[1]}"
        if len(nombres) == 3:
            return f"{nombres[0]}, {nombres[1]} y {nombres[2]}"
        return nombres[0] if nombres else "Toda la organización"
    return area.nombre if area is not None else "Toda la organización"


def calcular_cifras(
    organizacion, area, inicio, fin, dispositivo=None, areas=None, al_calcular=None
):
    """Promedios, máximos, mínimos, picos y alertas del periodo.

    Las lecturas se consultan en TimescaleDB y las alertas en PostgreSQL; la IA no calcula
    ni inventa valores. Las lecturas del calentamiento del CCS811 (no estabilizadas) no
    entran en las cifras. ``areas`` filtra varias áreas; ``area`` se usa para una sola.
    """
    areas = list(areas or [])
    sensores = Sensor.objects.filter(dispositivo__area__organizacion=organizacion)
    alertas_scope = Alerta.objects.filter(
        umbral__dispositivo__area__organizacion=organizacion,
    )
    if areas:
        sensores = sensores.filter(dispositivo__area__in=areas)
        alertas_scope = alertas_scope.filter(umbral__dispositivo__area__in=areas)
    elif area is not None:
        sensores = sensores.filter(dispositivo__area=area)
        alertas_scope = alertas_scope.filter(umbral__dispositivo__area=area)
    if dispositivo is not None:  # gráficas que pide un operador: solo su dispositivo
        sensores = sensores.filter(dispositivo=dispositivo)
        alertas_scope = alertas_scope.filter(umbral__dispositivo=dispositivo)
    alertas = alertas_scope.filter(
        lectura_fecha_hora__gte=inicio,
        lectura_fecha_hora__lt=fin,
    )
    dispositivo_de = dict(sensores.values_list("num", "dispositivo__codigo_mqtt"))
    catalogo = {v.codigo: v for v in VariableAmbiental.objects.all()}

    lecturas = Lectura.objects.filter(
        sensor_num__in=list(dispositivo_de),
        fecha_hora__gte=inicio,
        fecha_hora__lt=fin,
        estabilizada=True,
    )

    if al_calcular is not None:
        al_calcular()

    variables = {}
    for fila in lecturas.values("variable_codigo").annotate(
        promedio=Sum("valor") / Count("num"),
        minimo=Min("valor"),
        maximo=Max("valor"),
        muestras=Count("num"),
    ):
        codigo = fila["variable_codigo"]
        de_la_variable = lecturas.filter(variable_codigo=codigo)
        pico = de_la_variable.order_by("-valor", "fecha_hora").first()
        valle = de_la_variable.order_by("valor", "fecha_hora").first()
        variables[codigo] = {
            "nombre": catalogo[codigo].nombre,
            "unidad": catalogo[codigo].unidad,
            "promedio": _numero(fila["promedio"]),
            "minimo": _numero(fila["minimo"]),
            "maximo": _numero(fila["maximo"]),
            "muestras": fila["muestras"],
            "pico_maximo_en": pico.fecha_hora.isoformat(),
            "pico_minimo_en": valle.fecha_hora.isoformat(),
        }

    # Serie para las gráficas: promedio, mínimo y máximo por hora (periodos de hasta 3 días)
    # o por día. Cada variable queda como lista ordenada de puntos.
    por_hora = fin - inicio <= timedelta(days=3)
    truncar = TruncHour if por_hora else TruncDay
    series = {}
    for fila in (
        lecturas.annotate(tramo=truncar("fecha_hora"))
        .values("variable_codigo", "tramo")
        .annotate(promedio=Avg("valor"), minimo=Min("valor"), maximo=Max("valor"))
        .order_by("variable_codigo", "tramo")
    ):
        series.setdefault(fila["variable_codigo"], []).append(
            {
                "t": fila["tramo"].isoformat(),
                "promedio": _numero(fila["promedio"]),
                "minimo": _numero(fila["minimo"]),
                "maximo": _numero(fila["maximo"]),
            }
        )

    acumulado = {}
    for fila in lecturas.values("sensor_num", "variable_codigo").annotate(
        suma=Sum("valor"), minimo=Min("valor"), maximo=Max("valor"), muestras=Count("num")
    ):
        clave = (dispositivo_de[fila["sensor_num"]], fila["variable_codigo"])
        previo = acumulado.get(clave)
        if previo is None:
            acumulado[clave] = dict(fila)
        else:
            previo["suma"] += fila["suma"]
            previo["muestras"] += fila["muestras"]
            previo["minimo"] = min(previo["minimo"], fila["minimo"])
            previo["maximo"] = max(previo["maximo"], fila["maximo"])
    dispositivos = {}
    for (codigo_mqtt, variable), fila in acumulado.items():
        dispositivos.setdefault(codigo_mqtt, {})[variable] = {
            "promedio": _numero(fila["suma"] / fila["muestras"]),
            "minimo": _numero(fila["minimo"]),
            "maximo": _numero(fila["maximo"]),
        }
    info_dispositivo = {
        codigo: {"nombre": nombre, "area": area_nombre, "area_num": area_num}
        for codigo, nombre, area_nombre, area_num in sensores.values_list(
            "dispositivo__codigo_mqtt",
            "dispositivo__nombre",
            "dispositivo__area__nombre",
            "dispositivo__area_id",
        )
    }
    for codigo, datos in dispositivos.items():
        datos.update(info_dispositivo.get(codigo, {}))

    previo = calculos.basicas_previas(sensores, alertas_scope, inicio, fin)
    if previo is not None:
        for codigo, datos in previo["variables"].items():
            info = catalogo.get(codigo)
            if info is not None:
                datos["nombre"] = info.nombre
                datos["unidad"] = info.unidad
    total_alertas = alertas.count()
    disponibilidad = calculos.disponibilidad(sensores, inicio, fin)
    incidentes = calculos.incidentes(sensores, inicio, fin)
    observaciones = calculos.observaciones(alertas)
    alertas_por_variable = dict(
        alertas.values_list("umbral__variable_id").annotate(n=Count("num"))
    )
    principal = max(
        [codigo for codigo in ("TEMP", "HUM", "AIRE") if codigo in variables],
        key=lambda codigo: alertas_por_variable.get(codigo, 0),
        default="TEMP",
    )
    cumplimiento = calculos.cumplimiento(lecturas, sensores)
    graficas = calculos.graficas_reporte(
        lecturas,
        sensores,
        alertas,
        inicio,
        fin,
        variables,
        series,
        "hora" if por_hora else "dia",
        principal,
    )
    lecturas_cumplimiento = sum(
        info["lecturas"]
        for codigo, info in cumplimiento.items()
        if codigo in variables and isinstance(info, dict)
    )
    dentro_ponderado = sum(
        info["dentro_pct"] * info["lecturas"]
        for codigo, info in cumplimiento.items()
        if codigo in variables and isinstance(info, dict)
    )
    graficas["cumplimiento_global"] = {
        "dentro_pct": _numero(dentro_ponderado / lecturas_cumplimiento)
        if lecturas_cumplimiento
        else 0.0,
        "fuera_min": _numero(
            sum(
                info["fuera_min"]
                for codigo, info in cumplimiento.items()
                if codigo in variables and isinstance(info, dict)
            )
        ),
        "lecturas": lecturas_cumplimiento,
    }
    # Detalle completo por dispositivo (antes del tope de 8) para el anexo de lecturas.
    graficas["detalle_lecturas"] = [
        {"codigo": codigo, **datos} for codigo, datos in dispositivos.items()
    ]
    graficas["incidentes_total"] = incidentes.total
    graficas["observaciones_total"] = observaciones.total
    cumplimiento["graficas"] = graficas
    # Tope de la tabla de dispositivos: los 8 con peor disponibilidad. Las listas largas
    # muestran «y N más»; las cifras guardan el total para que la web y el PDF coincidan.
    total_dispositivos = len(dispositivos)
    if total_dispositivos > 8:
        ordenados = sorted(
            dispositivos.items(),
            key=lambda par: (disponibilidad.get(par[0]) or {}).get("pct", 100),
        )
        dispositivos = dict(ordenados[:8])
    graficas["dispositivos_total"] = total_dispositivos

    cifras = {
        "alcance": texto_alcance(organizacion, area, areas),
        "periodo": {"inicio": inicio.isoformat(), "fin": fin.isoformat()},
        "variables": variables,
        "intervalo_serie": "hora" if por_hora else "dia",
        "series": series,
        "dispositivos": dispositivos,
        "dispositivos_total": total_dispositivos,
        "cumplimiento": cumplimiento,
        "comparativo": calculos.comparativo(variables, total_alertas, previo, inicio, fin),
        "gestion_alertas": calculos.gestion_alertas(alertas),
        "disponibilidad": disponibilidad,
        "incidentes": incidentes,
        "incidentes_total": incidentes.total,
        "observaciones": observaciones,
        "observaciones_total": observaciones.total,
        "alertas": {
            "total": total_alertas,
            "por_estado": dict(alertas.values_list("estado").annotate(n=Count("num"))),
            "por_nivel": dict(alertas.values_list("nivel").annotate(n=Count("num"))),
            "por_tipo": dict(alertas.values_list("tipo").annotate(n=Count("num"))),
            "por_variable": alertas_por_variable,
        },
    }
    graficas["hallazgos"] = _hallazgos_reporte(cifras)
    return cifras


def _hallazgos_reporte(cifras):
    """Frases cortas con los hallazgos que resumen el periodo (las usan PDF, web y app)."""
    graficas = cifras["cumplimiento"]["graficas"]
    variables = cifras["variables"]
    cumplimiento = cifras["cumplimiento"]
    global_pct = graficas["cumplimiento_global"]["dentro_pct"]
    meta = graficas["metas"]["cumplimiento"]
    hallazgos = []
    if global_pct is not None and global_pct > 0:
        comparacion = "por encima" if global_pct >= meta else "por debajo"
        hallazgos.append(
            f"Cumplimiento global de {global_pct:.1f} % ({comparacion} de la meta de {meta} %)."
        )

    por_variable = [
        (codigo, info)
        for codigo, info in cumplimiento.items()
        if codigo in variables and isinstance(info, dict) and "dentro_pct" in info
    ]
    if por_variable:
        codigo, info = min(por_variable, key=lambda par: par[1]["dentro_pct"])
        nombre = variables[codigo]["nombre"].split(" (")[0]
        hallazgos.append(
            f"{nombre}: {info['dentro_pct']:.1f} % dentro de rango "
            f"({duracion_legible(info['fuera_min'])} fuera)."
        )

    barras = [
        fila
        for fila in graficas["barras_cumplimiento"]["filas"]
        if fila["valor"] is not None
    ]
    if barras:
        peor = min(barras, key=lambda fila: fila["valor"])
        unidad = "Hora" if graficas["intervalo_barras"] == "hora" else "Día"
        hallazgos.append(
            f"{unidad} con menor cumplimiento: {peor['etiqueta']} ({peor['valor']:.1f} %)."
        )

    calor = graficas["mapa_calor"]
    maximo = calor["max"]
    if maximo:
        dia, hora = max(
            (
                (fila, columna, valor)
                for fila, valores in enumerate(calor["valores"])
                for columna, valor in enumerate(valores)
            ),
            key=lambda item: item[2],
        )[:2]
        hallazgos.append(
            f"Las fallas se concentran el {calor['dias'][dia].lower()} a las {hora:02d}:00 "
            f"({maximo} lecturas fuera de rango)."
        )
    else:
        hallazgos.append("Sin lecturas fuera de rango en el periodo.")

    disponibilidad = cifras.get("disponibilidad") or {}
    if disponibilidad:
        codigo, info = min(disponibilidad.items(), key=lambda par: par[1].get("pct", 100))
        hallazgos.append(
            f"Menor disponibilidad: {info.get('nombre') or codigo} ({info.get('pct', 0):.1f} %)."
        )
    elif cifras["alertas"]["total"]:
        hallazgos.append(f"{cifras['alertas']['total']} alertas registradas en el periodo.")
    return hallazgos[:5]


def _lecturas_csv(reporte):
    """Lecturas del alcance y periodo del reporte, con sus nombres para el CSV."""
    sensores = Sensor.objects.filter(
        dispositivo__area__organizacion=reporte.organizacion,
    ).select_related("dispositivo__area")
    if reporte.areas:
        sensores = sensores.filter(dispositivo__area__in=reporte.areas)
    elif reporte.area_id:
        sensores = sensores.filter(dispositivo__area_id=reporte.area_id)
    equipos = {
        sensor.num: (sensor.dispositivo.nombre, sensor.dispositivo.area.nombre)
        for sensor in sensores
    }
    if not equipos:
        return Lectura.objects.none(), {}, {}
    lecturas = Lectura.objects.filter(
        sensor_num__in=list(equipos),
        fecha_hora__gte=reporte.periodo_inicio,
        fecha_hora__lt=reporte.periodo_fin,
    ).order_by("fecha_hora", "sensor_num")
    return lecturas, equipos, VariableAmbiental.objects.in_bulk()


def filas_csv(reporte):
    """Genera las filas del anexo CSV sin cargar todas las lecturas en memoria."""
    lecturas, equipos, catalogo = _lecturas_csv(reporte)
    buffer = StringIO()
    escritor = csv.writer(buffer, lineterminator="\n")
    escritor.writerow(
        [
            "Fecha y hora local",
            "Dispositivo",
            "Área",
            "Variable",
            "Valor",
            "Unidad",
            "Estabilizada",
        ]
    )
    yield "\ufeff" + buffer.getvalue()
    buffer.seek(0)
    buffer.truncate(0)
    for lectura in lecturas.iterator(chunk_size=2000):
        dispositivo, area = equipos[lectura.sensor_num]
        info = catalogo.get(lectura.variable_codigo)
        escritor.writerow(
            [
                timezone.localtime(lectura.fecha_hora).strftime("%Y-%m-%d %H:%M:%S"),
                dispositivo,
                area,
                info.nombre if info is not None else lectura.variable_codigo,
                f"{lectura.valor:.2f}",
                info.unidad if info is not None else "",
                "Sí" if lectura.estabilizada else "No",
            ]
        )
        yield buffer.getvalue()
        buffer.seek(0)
        buffer.truncate(0)


def contenido_csv(reporte):
    """El CSV completo, para adjuntarlo a un correo."""
    return "".join(filas_csv(reporte)).encode("utf-8")


def adjunto_csv(reporte):
    """Nombre, contenido y tipo del CSV; comprimido si supera 5 MB."""
    contenido = contenido_csv(reporte)
    nombre = f"reporte-{reporte.num}.csv"
    if len(contenido) > 5 * 1024 * 1024:
        memoria = BytesIO()
        with zipfile.ZipFile(memoria, "w", zipfile.ZIP_DEFLATED) as comprimido:
            comprimido.writestr(nombre, contenido)
        return f"{nombre}.zip", memoria.getvalue(), "application/zip"
    return nombre, contenido, "text/csv"


def crear_reporte_pendiente(
    organizacion,
    area,
    inicio,
    fin,
    origen,
    usuario=None,
    formato=None,
    areas=None,
    destinatarios=None,
    asunto=None,
):
    """Guarda un reporte ``GENERANDO`` sin calcular cifras ni llamar a la IA.

    El procesador de la cola lo completa después. ``destinatarios`` solo se usa en los
    reportes programados; son los usuarios que reciben el correo al terminar.
    """
    areas = list(dict.fromkeys(areas or []))
    if len(areas) == 1:
        unica = Area.objects.filter(organizacion=organizacion, pk=areas[0]).first()
        if unica is not None:
            area = unica
            areas = []
    elif areas:
        area = None
    formato = formatos.formato_para(organizacion, area, formato)
    version = formato.version_actual() if formato is not None else None
    return Reporte.objects.create(
        organizacion=organizacion,
        area=area,
        areas=areas,
        generado_por=usuario,
        origen=origen,
        formato_version=version,
        periodo_inicio=inicio,
        periodo_fin=fin,
        estado=Reporte.Estado.GENERANDO,
        destinatarios=list(dict.fromkeys(destinatarios or [])),
        asunto=asunto,
    )


def procesar_reporte(reporte):
    """Completa un reporte pendiente: cifras, IA y PDF, o lo deja en ``FALLO``.

    El trabajo va en un savepoint: si algo falla a media escritura, se deshace solo esa parte
    y la transacción del procesador sigue sana para guardar el ``FALLO``.
    """
    try:
        with transaction.atomic():
            _completar_reporte(reporte)
    except ia.IANoDisponible as error:
        reporte.estado = Reporte.Estado.FALLO
        reporte.error = str(error)
        reporte.save(update_fields=["estado", "error"])
    except Exception as error:  # noqa: BLE001 - un fallo no debe tumbar la cola
        reporte.estado = Reporte.Estado.FALLO
        reporte.error = f"No se pudo generar el reporte: {error}"
        reporte.save(update_fields=["estado", "error"])
    return reporte


def _completar_reporte(reporte):
    """Cifras, IA, PDF y, si es programado, el correo; las excepciones las maneja quien llama."""
    progreso.guardar_paso(reporte, 1)
    cifras = calcular_cifras(
        reporte.organizacion,
        reporte.area,
        reporte.periodo_inicio,
        reporte.periodo_fin,
        areas=reporte.areas,
        al_calcular=lambda: progreso.guardar_paso(reporte, 2),
    )
    version = reporte.formato_version
    progreso.guardar_paso(reporte, 3)
    contenido = ia.redactar(cifras, largo=formatos.largo_analisis(version))
    reporte.cifras = cifras
    reporte.contenido = contenido
    reporte.error = None
    progreso.guardar_paso(reporte, 4)
    reporte.archivo_pdf = pdf.guardar(reporte)
    if reporte.origen == Reporte.Origen.PROGRAMADO:
        reporte.estado = Reporte.Estado.ENVIADO
        reporte.save(
            update_fields=[
                "cifras",
                "contenido",
                "error",
                "archivo_pdf",
                "estado",
            ]
        )
        correos = enviar_reporte(reporte, reporte.destinatarios, asunto=reporte.asunto)
        if not correos:
            avisos.reporte_listo(reporte, reporte.generado_por)
    else:
        reporte.estado = Reporte.Estado.LISTO
        reporte.save(
            update_fields=[
                "cifras",
                "contenido",
                "error",
                "archivo_pdf",
                "estado",
            ]
        )
        avisos.reporte_listo(reporte, reporte.generado_por)


def generar_reporte(
    organizacion,
    area,
    inicio,
    fin,
    origen,
    usuario=None,
    formato=None,
    areas=None,
):
    """Calcula las cifras, pide el texto a la IA y guarda el reporte con su PDF.

    Sin ``formato`` usa el predeterminado del área, el de la organización o la plantilla
    Operativo detallado. ``areas`` sirve para varias áreas; en ese caso ``area`` queda nula.
    Lanza ``ia.IANoDisponible`` si el servicio de IA falla; en ese caso no se guarda nada.
    """
    areas = list(dict.fromkeys(areas or []))
    if len(areas) == 1:
        # «Varias áreas» con una sola marcada es un reporte de esa área: así aplica su
        # formato predeterminado y la lista por área lo muestra.
        unica = Area.objects.filter(organizacion=organizacion, pk=areas[0]).first()
        if unica is not None:
            area = unica
            areas = []
    elif areas:
        area = None
    formato = formatos.formato_para(organizacion, area, formato)
    version = formato.version_actual() if formato is not None else None
    cifras = calcular_cifras(organizacion, area, inicio, fin, areas=areas)
    contenido = ia.redactar(cifras, largo=formatos.largo_analisis(version))
    with transaction.atomic():
        reporte = Reporte.objects.create(
            organizacion=organizacion,
            area=area,
            areas=areas,
            generado_por=usuario,
            origen=origen,
            formato_version=version,
            periodo_inicio=inicio,
            periodo_fin=fin,
            cifras=cifras,
            contenido=contenido,
        )
        reporte.refresh_from_db()
        reporte.archivo_pdf = pdf.guardar(reporte)
        reporte.save(update_fields=["archivo_pdf"])
    if origen != Reporte.Origen.PROGRAMADO:
        # El programado avisa al enviarse (``enviar_reporte``) a sus destinatarios.
        avisos.reporte_listo(reporte, usuario)
    return reporte


def desplazar(fecha, frecuencia, meses_o_periodos=1):
    """Mueve ``fecha`` uno o más periodos de la frecuencia (negativo para retroceder).

    La frecuencia mensual suma meses de calendario; si el día no existe en el mes de
    destino se usa el último día de ese mes.
    """
    if frecuencia == ProgramacionReporte.Frecuencia.DIARIA:
        return fecha + timedelta(days=meses_o_periodos)
    if frecuencia == ProgramacionReporte.Frecuencia.SEMANAL:
        return fecha + timedelta(weeks=meses_o_periodos)
    indice = fecha.year * 12 + fecha.month - 1 + meses_o_periodos
    anio, mes = divmod(indice, 12)
    mes += 1
    dia = min(fecha.day, calendar.monthrange(anio, mes)[1])
    return fecha.replace(year=anio, month=mes, day=dia)


def siguiente_ejecucion(
    frecuencia,
    hora=time(8, 0),
    dia_semana=None,
    dia_mes=None,
    desde=None,
):
    """Próxima ejecución futura de una programación, en la zona horaria del servidor.

    La hora y el día salen de la programación; ``desde`` es el instante desde el que se
    busca (por omisión, ahora). La semanal usa ``dia_semana`` (0 = lunes) y la mensual
    ``dia_mes`` (1–28).
    """
    desde = desde or timezone.now()
    if not timezone.is_aware(desde):
        desde = timezone.make_aware(desde)
    local = timezone.localtime(desde)
    zona = timezone.get_current_timezone()
    hora = hora or time(8, 0)

    def candidato(fecha):
        return timezone.make_aware(datetime.combine(fecha, hora), zona)

    if frecuencia == ProgramacionReporte.Frecuencia.DIARIA:
        proxima = candidato(local.date())
        if proxima <= local:
            proxima = candidato(local.date() + timedelta(days=1))
        return proxima

    if frecuencia == ProgramacionReporte.Frecuencia.SEMANAL:
        if dia_semana is None:
            raise ValueError("La programación semanal necesita un día de la semana.")
        dias = (dia_semana - local.weekday()) % 7
        proxima = candidato(local.date() + timedelta(days=dias))
        if proxima <= local:
            proxima = candidato(proxima.date() + timedelta(days=7))
        return proxima

    if frecuencia == ProgramacionReporte.Frecuencia.MENSUAL:
        if dia_mes is None:
            raise ValueError("La programación mensual necesita un día del mes.")
        anio, mes = local.year, local.month
        proxima = candidato(date(anio, mes, dia_mes))
        if proxima <= local:
            indice = anio * 12 + mes
            anio, mes = divmod(indice, 12)
            mes += 1
            proxima = candidato(date(anio, mes, dia_mes))
        return proxima

    raise ValueError("La frecuencia de la programación no es válida.")


def enviar_reporte(reporte, destinatarios, asunto=None):
    """Envía el reporte en PDF a los usuarios activos de su organización. Devuelve los correos.

    El intento queda en ``EnvioReporte`` salga bien o falle; es el único lugar donde sale el
    correo, así el historial cubre manuales, programados y los que manda Nico AI.
    """
    usuarios = list(
        Usuario.objects.filter(
            pk__in=destinatarios,
            organizacion=reporte.organizacion,
            estado_usuario_id=roles.USUARIO_ACTIVO,
        )
    )
    correos = [usuario.correo for usuario in usuarios]
    origen = (
        EnvioReporte.Origen.NICO
        if reporte.origen == Reporte.Origen.AGENTE
        else EnvioReporte.Origen(reporte.origen)
    )

    def registrar(resultado, error=None):
        return EnvioReporte.objects.create(
            reporte=reporte,
            origen=origen,
            enviado_por=None if origen == EnvioReporte.Origen.PROGRAMADO else reporte.generado_por,
            destinatarios=[
                {"num": usuario.pk, "nombre": usuario.get_full_name() or usuario.correo}
                for usuario in usuarios
            ],
            resultado=resultado,
            error=error,
        )

    if not correos:
        registrar(EnvioReporte.Resultado.FALLO, "No hay destinatarios activos.")
        return []
    org = reporte.organizacion.nombre
    alcance = (reporte.cifras or {}).get("alcance") or (
        reporte.area.nombre if reporte.area_id else "Todas las áreas"
    )
    periodo = periodo_texto(reporte.periodo_inicio, reporte.periodo_fin)
    titulo = titulo_reporte(reporte)
    adjuntos = [
        (f"reporte-{reporte.num}.pdf", pdf.construir(reporte), "application/pdf"),
    ]
    conf = (
        reporte.formato_version.conf if reporte.formato_version_id else formatos.CONF_OPERATIVO
    )
    if ((conf or {}).get("hoja") or {}).get("adjuntar_csv"):
        adjuntos.append(adjunto_csv(reporte))
    try:
        correo.enviar(
            correos,
            asunto or titulo,
            titulo=titulo,
            icono="file-text",
            etiqueta="Reporte",
            intro=(
                f"Le escribe Nico. Preparé el reporte «{titulo}»; el documento completo "
                "va adjunto en PDF."
            ),
            filas=[("Organización", org), ("Alcance", alcance), ("Periodo", periodo)],
            parrafos=[reporte.contenido],
            boton=("Consultar reportes", correo.url_web("/reportes")),
            motivo="Recibe este reporte porque figura entre sus destinatarios en Núcleo.",
            adjuntos=adjuntos,
        )
    except Exception as error:  # noqa: BLE001 - se guarda el fallo y se avisa a quien llama
        registrar(EnvioReporte.Resultado.FALLO, str(error)[:2000])
        raise
    registrar(EnvioReporte.Resultado.OK)
    avisos.reporte_enviado(reporte, destinatarios)
    return correos


def programaciones_vencidas(ahora):
    return ProgramacionReporte.objects.filter(
        activa=True, proxima_ejecucion__lte=ahora
    ).select_related("organizacion", "area", "formato")


def ejecutar_programacion(programacion, ahora):
    """Deja en cola el reporte vencido de una programación y calcula la siguiente ejecución.

    El periodo termina en ``ahora`` y abarca una frecuencia hacia atrás. El procesador de
    la cola calcula, redacta, arma el PDF y envía el correo. Devuelve ``(reporte, destinatarios)``
    o ``None`` si la organización no está activa.
    """
    if not programacion.organizacion.esta_activa:
        return None
    inicio = desplazar(ahora, programacion.frecuencia, -1)
    reporte = crear_reporte_pendiente(
        programacion.organizacion,
        programacion.area,
        inicio,
        ahora,
        Reporte.Origen.PROGRAMADO,
        usuario=programacion.creada_por,
        formato=programacion.formato,
        areas=programacion.areas,
        destinatarios=programacion.destinatarios,
    )

    programacion.ultima_ejecucion = ahora
    programacion.proxima_ejecucion = siguiente_ejecucion(
        programacion.frecuencia,
        programacion.hora,
        programacion.dia_semana,
        programacion.dia_mes,
        desde=ahora,
    )
    programacion.save(update_fields=["ultima_ejecucion", "proxima_ejecucion"])
    return reporte, list(programacion.destinatarios)
