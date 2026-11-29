"""Envío por correo de tableros de Analítica.

La web genera un PNG por página; aquí se validan los archivos, se resuelven los
destinatarios activos de la organización y se manda el correo con la plantilla de Núcleo.
Cada intento queda en ``EnvioTablero``, salga bien o falle, igual que ``EnvioReporte``.
"""

from django.utils.text import slugify

from apps.analitica import filtros as filtros_mod
from apps.analitica.models import EnvioTablero
from apps.usuarios.models import Usuario
from common import correo, roles
from common.fechas import periodo_texto

PNG_FIRMA = b"\x89PNG\r\n\x1a\n"
MAX_PAGINAS = 8
MAX_BYTES = 5 * 1024 * 1024


def validar_paginas(archivos):
    """Comprueba que sean PNG de hasta 5 MB y devuelve ``[(nombre, contenido)]``."""
    archivos = list(archivos or [])
    if not archivos:
        raise ValueError("Adjunta al menos una página del tablero.")
    if len(archivos) > MAX_PAGINAS:
        raise ValueError(f"El tablero no puede pasar de {MAX_PAGINAS} páginas.")
    paginas = []
    for archivo in archivos:
        contenido = archivo.read()
        archivo.seek(0)
        if len(contenido) > MAX_BYTES:
            raise ValueError("Cada página debe pesar 5 MB o menos.")
        if not contenido.startswith(PNG_FIRMA):
            raise ValueError("Cada página debe ser una imagen PNG.")
        paginas.append((archivo.name or "pagina.png", contenido))
    return paginas


def enviar_tablero(tablero, usuario, destinatarios, asunto=None, filtros=None, archivos=()):
    """Valida, registra y envía el tablero. Devuelve ``(envío, correos)``."""
    consulta = filtros_mod.resolver_filtros(usuario, filtros or {})
    usuarios = list(
        Usuario.objects.filter(
            pk__in=destinatarios,
            organizacion_id=usuario.organizacion_id,
            estado_usuario_id=roles.USUARIO_ACTIVO,
        ).order_by("nombre", "primer_apellido")
    )
    correos = [destinatario.correo for destinatario in usuarios]
    paginas = validar_paginas(archivos)

    def registrar(resultado, error=None):
        return EnvioTablero.objects.create(
            tablero=tablero,
            origen=EnvioTablero.Origen.MANUAL,
            enviado_por=usuario,
            destinatarios=[
                {
                    "num": destinatario.pk,
                    "nombre": destinatario.get_full_name() or destinatario.correo,
                }
                for destinatario in usuarios
            ],
            filtros=filtros or {},
            resultado=resultado,
            error=error,
            paginas=len(paginas),
        )

    if not correos:
        registrar(EnvioTablero.Resultado.FALLO, "No hay destinatarios activos.")
        raise ValueError("No hay destinatarios activos en su organización.")

    titulo = tablero.nombre
    asunto_final = (asunto or f"Tablero «{titulo}»").strip()[:200]
    adjuntos = [
        (
            f"{slugify(titulo) or 'tablero'}-pagina-{indice}.png",
            contenido,
            "image/png",
        )
        for indice, (_, contenido) in enumerate(paginas, start=1)
    ]
    try:
        correo.enviar(
            correos,
            asunto_final,
            titulo=asunto_final,
            icono="layout-dashboard",
            etiqueta="Tablero",
            intro=(
                f"Le escribe Nico. Le comparto el tablero «{titulo}» de Analítica, "
                "con una imagen por página."
            ),
            filas=[
                ("Organización", usuario.organizacion.nombre),
                ("Tablero", titulo),
                ("Periodo", periodo_texto(consulta.inicio, consulta.fin)),
                ("Páginas", str(len(paginas))),
            ],
            boton=("Abrir Analítica", correo.url_web("/analitica")),
            motivo="Recibe este tablero porque figura entre sus destinatarios en Núcleo.",
            adjuntos=adjuntos,
        )
    except Exception as error:  # noqa: BLE001 - se guarda el fallo y se avisa a quien llama
        registrar(EnvioTablero.Resultado.FALLO, str(error)[:2000])
        raise
    envio = registrar(EnvioTablero.Resultado.OK)
    return envio, correos
