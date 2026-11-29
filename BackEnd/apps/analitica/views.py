"""API de los tableros de analítica: CRUD con versiones, envíos y predeterminados."""

import json

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Q
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.analitica import catalogo, envios, hallazgos, servicio
from apps.analitica.models import TableroAnalitica, VersionTablero
from apps.analitica.serializers import (
    EnvioTableroSerializer,
    SolicitudCambioTableroSerializer,
    SolicitudRestaurarSerializer,
    SolicitudTableroSerializer,
    TableroAnaliticaSerializer,
    VersionTableroSerializer,
)
from apps.usuarios.models import Usuario
from common import roles
from common.exportar import respuesta_csv
from common.permissions import PermisoPorRol


def _nueva_version(tablero, conf, usuario):
    """Agrega la siguiente versión; bloquea el tablero para que dos guardados a la vez no
    choquen con el mismo número. Llamar dentro de ``transaction.atomic()``."""
    TableroAnalitica.objects.select_for_update().filter(pk=tablero.pk).first()
    actual = tablero.version_actual()
    return VersionTablero.objects.create(
        tablero=tablero,
        numero=(actual.numero if actual else 0) + 1,
        conf=conf,
        creada_por=usuario,
    )


class TableroAnaliticaViewSet(viewsets.ModelViewSet):
    """Tableros de la organización y plantillas del sistema, con versiones.

    ADMIN, SUPER y ANALISTA leen los tableros de su organización y las plantillas; solo
    ADMIN y SUPER crean, editan, duplican, archivan, restauran y marcan predeterminados.
    Las plantillas del sistema no se editan: se duplican.
    """

    serializer_class = TableroAnaliticaSerializer
    permission_classes = [PermisoPorRol]
    roles_lectura = (roles.ADMIN, roles.SUPERVISOR, roles.ANALISTA)
    roles_escritura = (roles.ADMIN, roles.SUPERVISOR)
    roles_acciones = {"enviar": (roles.ADMIN, roles.SUPERVISOR, roles.ANALISTA)}
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        usuario = self.request.user
        consulta = TableroAnalitica.objects.filter(
            Q(organizacion__isnull=True) | Q(organizacion_id=usuario.organizacion_id)
        ).select_related("organizacion", "creado_por")
        archivados = self.request.query_params.get("archivados", "").lower()
        # Restaurar, ver versiones y el historial necesitan el tablero aunque esté archivado.
        if archivados not in ("1", "true") and self.action not in (
            "restaurar_archivo",
            "versiones",
            "envios",
        ):
            consulta = consulta.filter(Q(organizacion__isnull=True) | Q(activo=True))
        return consulta

    @staticmethod
    def _normalizar_conf(conf):
        try:
            return catalogo.validar_conf(conf)
        except DjangoValidationError as error:
            raise ValidationError({"conf": error.messages}) from error

    def _validar_nombre(self, nombre, excluir=None):
        consulta = TableroAnalitica.objects.filter(
            organizacion_id=self.request.user.organizacion_id,
            nombre=nombre,
            activo=True,
        )
        if excluir is not None:
            consulta = consulta.exclude(pk=excluir.pk)
        if consulta.exists():
            raise ValidationError({"nombre": "Ya existe un tablero activo con ese nombre."})

    def _nombre_libre(self, base):
        """El nombre pedido o, si ya existe en la organización, «Nombre (2)», «(3)»…"""
        base = base.strip()[:80] or "Tablero"
        usados = set(
            TableroAnalitica.objects.filter(
                organizacion_id=self.request.user.organizacion_id,
            ).values_list("nombre", flat=True)
        )
        if base not in usados:
            return base
        numero = 2
        while True:
            sufijo = f" ({numero})"
            candidato = f"{base[: 80 - len(sufijo)]}{sufijo}"
            if candidato not in usados:
                return candidato
            numero += 1

    def _tablero_de_origen(self, num):
        tablero = self.get_queryset().filter(pk=num).first()
        if tablero is None:
            raise NotFound("El tablero de origen no existe o no está a su alcance.")
        return tablero

    def create(self, request, *args, **kwargs):
        entrada = SolicitudTableroSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        original = self._tablero_de_origen(datos["desde"]) if "desde" in datos else None

        nombre = (datos.get("nombre") or "").strip()
        if nombre:
            self._validar_nombre(nombre)
        elif original is not None:
            nombre = self._nombre_libre(f"Copia de {original.nombre}")
        else:
            raise ValidationError({"nombre": "El tablero necesita un nombre."})

        if "conf" in datos:
            conf = self._normalizar_conf(datos["conf"])
        elif original is not None:
            actual = original.version_actual()
            conf = actual.conf if actual else catalogo.conf_vacia()
        else:
            conf = catalogo.conf_vacia()

        if "descripcion" in datos:
            descripcion = (datos["descripcion"] or "").strip()
        elif original is not None:
            descripcion = original.descripcion
        else:
            descripcion = ""

        with transaction.atomic():
            tablero = TableroAnalitica.objects.create(
                organizacion=request.user.organizacion,
                nombre=nombre,
                descripcion=descripcion,
                creado_por=request.user,
            )
            VersionTablero.objects.create(
                tablero=tablero,
                numero=1,
                conf=conf,
                creada_por=request.user,
            )
        return Response(self.get_serializer(tablero).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        tablero = self.get_object()
        if tablero.organizacion_id is None:
            raise PermissionDenied("Las plantillas no se editan; duplícalas para cambiarlas.")
        entrada = SolicitudCambioTableroSerializer(data=request.data, partial=True)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data

        nombre = None
        if "nombre" in datos:
            nombre = datos["nombre"].strip()
            if not nombre:
                raise ValidationError({"nombre": "El tablero necesita un nombre."})
            self._validar_nombre(nombre, excluir=tablero)
        conf = self._normalizar_conf(datos["conf"]) if "conf" in datos else None

        with transaction.atomic():
            campos = []
            if nombre is not None and nombre != tablero.nombre:
                tablero.nombre = nombre
                campos.append("nombre")
            if "descripcion" in datos:
                descripcion = (datos["descripcion"] or "").strip()
                if descripcion != tablero.descripcion:
                    tablero.descripcion = descripcion
                    campos.append("descripcion")
            if campos:
                tablero.save(update_fields=campos)
            if conf is not None:
                _nueva_version(tablero, conf, request.user)
        return Response(self.get_serializer(tablero).data)

    def destroy(self, request, *args, **kwargs):
        tablero = self.get_object()
        if tablero.organizacion_id is None:
            raise PermissionDenied("Las plantillas no se archivan.")
        tablero.activo = False
        tablero.predeterminado = False
        tablero.save(update_fields=["activo", "predeterminado"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def predeterminar(self, request, pk=None):
        tablero = self.get_object()
        if tablero.organizacion_id is None:
            raise PermissionDenied(
                "Las plantillas no pueden ser predeterminadas; duplica primero la que quieras usar."
            )
        if not tablero.activo:
            raise ValidationError({"tablero": "No se puede marcar un tablero archivado."})
        with transaction.atomic():
            TableroAnalitica.objects.filter(
                organizacion_id=tablero.organizacion_id,
                predeterminado=True,
            ).exclude(pk=tablero.pk).update(predeterminado=False)
            if not tablero.predeterminado:
                tablero.predeterminado = True
                tablero.save(update_fields=["predeterminado"])
        return Response(self.get_serializer(tablero).data)

    @action(detail=True, methods=["get"])
    def versiones(self, request, pk=None):
        tablero = self.get_object()
        versiones = tablero.versiones.select_related("creada_por")
        return Response(VersionTableroSerializer(versiones, many=True).data)

    @action(detail=True, methods=["post"])
    def restaurar(self, request, pk=None):
        tablero = self.get_object()
        if tablero.organizacion_id is None:
            raise PermissionDenied(
                "Las plantillas no se restauran; duplica primero la que quieras usar."
            )
        entrada = SolicitudRestaurarSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        version = tablero.versiones.filter(numero=entrada.validated_data["numero"]).first()
        if version is None:
            raise NotFound("La versión del tablero no existe.")
        with transaction.atomic():
            _nueva_version(tablero, version.conf, request.user)
        return Response(self.get_serializer(tablero).data)

    @action(detail=False, methods=["get"])
    def destinatarios(self, request):
        """Usuarios activos de la organización a su alcance, para el correo del tablero."""
        usuario = request.user
        consulta = Usuario.objects.filter(
            organizacion_id=usuario.organizacion_id,
            estado_usuario_id=roles.USUARIO_ACTIVO,
        )
        if usuario.rol_id != roles.ADMIN and usuario.area_id:
            consulta = consulta.filter(area_id=usuario.area_id)
        return Response(
            [
                {
                    "num": persona.pk,
                    "nombre": persona.nombre,
                    "primer_apellido": persona.primer_apellido,
                    "correo": persona.correo,
                }
                for persona in consulta.order_by("nombre", "primer_apellido")
            ]
        )

    @action(
        detail=True,
        methods=["post"],
        url_path="enviar",
        parser_classes=[MultiPartParser, FormParser],
    )
    def enviar(self, request, pk=None):
        """Envía el tablero por correo con un PNG por página (multipart)."""
        tablero = self.get_object()
        if tablero.organizacion_id is None:
            raise PermissionDenied("Las plantillas no se envían; duplica la que quieras compartir.")
        if not tablero.activo:
            raise ValidationError({"tablero": "No se puede enviar un tablero archivado."})
        destinatarios = _lista_destinatarios(request.data.get("destinatarios"))
        if not destinatarios:
            raise ValidationError({"destinatarios": "Elige al menos un destinatario."})
        filtros, error = _objeto_json(request.data.get("filtros"), "filtros")
        if error:
            raise ValidationError({"filtros": error})
        asunto = (request.data.get("asunto") or "").strip()
        if len(asunto) > 200:
            raise ValidationError({"asunto": "El asunto no puede pasar de 200 caracteres."})
        try:
            envio, correos = envios.enviar_tablero(
                tablero,
                request.user,
                destinatarios,
                asunto=asunto or None,
                filtros=filtros,
                archivos=request.FILES.getlist("paginas"),
            )
        except ValidationError:
            raise
        except ValueError as error:
            raise ValidationError({"detalle": str(error)}) from error
        except Exception as error:  # noqa: BLE001 - el fallo ya quedó en el historial
            raise ValidationError(
                {"detalle": "No se pudo enviar el correo. Intente de nuevo."}
            ) from error
        return Response(
            {
                "envio": EnvioTableroSerializer(envio).data,
                "correos": correos,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["get"])
    def envios(self, request, pk=None):
        """Los 10 envíos más recientes del tablero."""
        tablero = self.get_object()
        recientes = tablero.envios.select_related("enviado_por")[:10]
        return Response(EnvioTableroSerializer(recientes, many=True).data)

    @action(detail=True, methods=["post"], url_path="restaurar-archivo")
    def restaurar_archivo(self, request, pk=None):
        """Devuelve a la lista un tablero archivado, sin chocar con uno activo."""
        tablero = self.get_object()
        if tablero.organizacion_id is None:
            raise PermissionDenied("Las plantillas no se restauran.")
        if tablero.activo:
            return Response(self.get_serializer(tablero).data)
        self._validar_nombre(tablero.nombre)
        tablero.activo = True
        tablero.predeterminado = False
        tablero.save(update_fields=["activo", "predeterminado"])
        return Response(self.get_serializer(tablero).data)


def _objeto_json(valor, campo):
    """Lee un objeto JSON de un campo de formulario; devuelve ``({}, error)``."""
    if valor in (None, "", {}):
        return {}, None
    if isinstance(valor, dict):
        return valor, None
    try:
        datos = json.loads(valor)
    except (TypeError, ValueError):
        return {}, f"«{campo}» debe ser un objeto JSON."
    if not isinstance(datos, dict):
        return {}, f"«{campo}» debe ser un objeto JSON."
    return datos, None


def _lista_destinatarios(valor):
    """Acepta una lista, una lista JSON o números separados por comas."""
    if valor in (None, ""):
        return []
    if isinstance(valor, str):
        texto = valor.strip()
        if texto.startswith("["):
            try:
                valor = json.loads(texto)
            except ValueError as error:
                raise ValidationError({"destinatarios": "La lista no es válida."}) from error
        else:
            valor = [parte.strip() for parte in texto.split(",") if parte.strip()]
    if not isinstance(valor, (list, tuple)):
        raise ValidationError({"destinatarios": "Los destinatarios deben ser una lista."})
    numeros = []
    for elemento in valor:
        if isinstance(elemento, bool):
            raise ValidationError({"destinatarios": "Los destinatarios deben ser números."})
        try:
            numero = int(elemento)
        except (TypeError, ValueError) as error:
            raise ValidationError(
                {"destinatarios": "Los destinatarios deben ser números."}
            ) from error
        if numero <= 0:
            raise ValidationError({"destinatarios": "Los destinatarios deben ser positivos."})
        if numero not in numeros:
            numeros.append(numero)
    return numeros


class _VistaAnalitica(APIView):
    """Base de las consultas en vivo de Analítica."""

    permission_classes = [PermisoPorRol]
    roles_lectura = (roles.ADMIN, roles.SUPERVISOR, roles.ANALISTA)
    # Los POST de consulta solo leen datos; los tres roles de lectura pueden usarlos.
    roles_escritura = roles_lectura


def _tarjetas_validas(valor, maximo=12):
    if not isinstance(valor, list):
        raise ValidationError({"tarjetas": "Las tarjetas deben ser una lista."})
    try:
        return catalogo.validar_tarjetas(valor, maximo)
    except DjangoValidationError as error:
        raise ValidationError({"tarjetas": error.messages}) from error


def _una_tarjeta(valor):
    if not isinstance(valor, dict):
        raise ValidationError({"tarjeta": "La tarjeta debe ser un objeto."})
    try:
        return catalogo.validar_tarjeta(valor)
    except DjangoValidationError as error:
        raise ValidationError({"tarjeta": error.messages}) from error


class ConsultaView(_VistaAnalitica):
    """Datos en vivo de las tarjetas de una página."""

    def post(self, request):
        if not isinstance(request.data, dict):
            raise ValidationError({"detalle": "La solicitud debe ser un objeto."})
        if "tarjetas" not in request.data:
            raise ValidationError({"tarjetas": "Faltan las tarjetas de la página."})
        tarjetas = _tarjetas_validas(request.data["tarjetas"])
        return Response(
            servicio.consultar(
                request.user,
                tarjetas,
                request.data.get("filtros") or {},
                request.data.get("cruzado"),
                usar_cache=not bool(request.data.get("sin_cache")),
            )
        )


class ConsultaCSVView(_VistaAnalitica):
    """Descarga el CSV de una tarjeta."""

    def post(self, request):
        if not isinstance(request.data, dict):
            raise ValidationError({"detalle": "La solicitud debe ser un objeto."})
        tarjeta = _una_tarjeta(request.data.get("tarjeta"))
        try:
            consulta, encabezado, filas = servicio.csv_tarjeta(
                request.user,
                tarjeta,
                request.data.get("filtros") or {},
                request.data.get("cruzado"),
            )
        except ValueError as error:
            raise ValidationError({"tarjeta": str(error)}) from error
        return respuesta_csv(
            request,
            "analitica",
            encabezado,
            filas,
            archivo=servicio.nombre_csv(tarjeta, consulta),
        )


class HallazgosView(_VistaAnalitica):
    """Hallazgos de Nico AI sobre las tarjetas de una página."""

    def post(self, request):
        if not isinstance(request.data, dict):
            raise ValidationError({"detalle": "La solicitud debe ser un objeto."})
        if "tarjetas" not in request.data:
            raise ValidationError({"tarjetas": "Faltan las tarjetas de la página."})
        tarjetas = _tarjetas_validas(request.data["tarjetas"])
        return Response(
            hallazgos.generar(
                request.user,
                tarjetas,
                request.data.get("filtros") or {},
                request.data.get("cruzado"),
            )
        )
