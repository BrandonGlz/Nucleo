import hmac
import re
import time
from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import CharField, Prefetch, Q, Value
from django.db.models.fields.json import KeyTextTransform
from django.http import FileResponse, HttpResponse, StreamingHttpResponse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.dispositivos import firmware
from apps.dispositivos.models import Dispositivo
from apps.nico import configuracion, sugerencias
from apps.organizaciones.models import Area
from apps.reportes import (
    agente,
    aprendizaje,
    carga,
    formatos,
    graficas,
    herramientas,
    interprete,
    pdf,
    puente,
    servicios,
    social,
)
from apps.reportes.models import (
    EnvioReporte,
    FormatoReporte,
    PreguntaAgente,
    ProgramacionReporte,
    Reporte,
    VersionFormato,
)
from apps.reportes.serializers import (
    CambioFormatoSerializer,
    FormatoReporteSerializer,
    ProgramacionReporteSerializer,
    ReporteSerializer,
    SolicitudAreasFormatoSerializer,
    SolicitudDuplicarFormatoSerializer,
    SolicitudFormatoSerializer,
    SolicitudRepetirSerializer,
    SolicitudReporteSerializer,
    SolicitudVistaPreviaSerializer,
    VersionFormatoSerializer,
)
from common import roles
from common.permissions import PermisoPorRol
from common.scoping import areas_visibles, dispositivos_visibles


def _formato_visible(usuario, num):
    """El formato debe ser de su organización o una plantilla del sistema, y estar activo."""
    formato = FormatoReporte.objects.filter(
        Q(organizacion_id=usuario.organizacion_id) | Q(organizacion__isnull=True),
        activo=True,
        pk=num,
    ).first()
    if formato is None:
        raise NotFound("El formato no existe o no está a su alcance.")
    return formato


class ReporteViewSet(viewsets.ReadOnlyModelViewSet):
    """Reportes con IA. Se piden con ``POST``; el texto lo redacta la IA a partir de
    las cifras que calcula el backend, y se descargan en PDF con ``pdf/``."""

    serializer_class = ReporteSerializer
    permission_classes = [PermisoPorRol]
    roles_lectura = (roles.ADMIN, roles.SUPERVISOR, roles.ANALISTA)
    roles_escritura = (roles.ADMIN, roles.SUPERVISOR, roles.ANALISTA)

    def get_queryset(self):
        usuario = self.request.user
        consulta = Reporte.objects.filter(organizacion_id=usuario.organizacion_id)
        if usuario.rol_id != roles.ADMIN:
            visibles = list(areas_visibles(usuario).values_list("pk", flat=True))
            if visibles:
                consulta = consulta.filter(Q(area_id__in=visibles) | Q(areas__overlap=visibles))
            else:
                consulta = consulta.none()
        # Las acciones de archivo y repetir también ven los archivados.
        if self.action not in ("archivar", "desarchivar", "repetir"):
            archivados = self.request.query_params.get("archivados", "").lower()
            if archivados not in ("1", "true"):
                consulta = consulta.filter(archivado=False)
        consulta = consulta.select_related(
            "organizacion", "area", "formato_version__formato"
        ).prefetch_related(
            Prefetch(
                "envios",
                queryset=EnvioReporte.objects.select_related("enviado_por").order_by(
                    "-fecha", "-num"
                ),
                to_attr="_envios_recientes",
            )
        )
        return self._filtrar(consulta)

    def _filtrar(self, consulta):
        """Filtros de la lista; el alcance por rol ya está aplicado en ``get_queryset``."""
        parametros = self.request.query_params
        q = parametros.get("q", "").strip()
        if q:
            # La lista no guarda un título en `cifras`: se busca por lo que la persona ve
            # (formato, área y el rótulo «Toda la organización») y por el folio, con o sin
            # el prefijo «R-». `cifras.titulo` se conserva por los reportes/pruebas que ya
            # lo guardaban, aunque el título visible se calcula al vuelo.
            consulta = consulta.annotate(
                # `cifras__titulo__unaccent` se interpretaría como la clave «unaccent»
                # dentro del JSON; se extrae el texto y se aplica el lookup a eso.
                _titulo_cifras=KeyTextTransform("titulo", "cifras"),
                _toda_organizacion=Value(
                    "Toda la organización", output_field=CharField()
                ),
            )
            filtro = (
                Q(_titulo_cifras__unaccent__icontains=q)
                | Q(formato_version__formato__nombre__unaccent__icontains=q)
                | Q(area__nombre__unaccent__icontains=q)
                | Q(area__isnull=True, _toda_organizacion__unaccent__icontains=q)
            )
            folio = re.fullmatch(r"(?i)\s*r?[- ]?0*(\d+)\s*", q)
            if folio:
                filtro |= Q(num=int(folio.group(1)))
            consulta = consulta.filter(filtro)
        area = parametros.get("area", "").strip()
        if area:
            if not area.isdigit():
                raise ValidationError({"area": "El área debe ser un número."})
            consulta = consulta.filter(Q(area_id=int(area)) | Q(areas__contains=[int(area)]))
        formato = parametros.get("formato", "").strip()
        if formato:
            if not formato.isdigit():
                raise ValidationError({"formato": "El formato debe ser un número."})
            consulta = consulta.filter(formato_version__formato_id=int(formato))
        origen = parametros.get("origen", "").strip()
        if origen:
            consulta = consulta.filter(origen=origen)
        estado = parametros.get("estado", "").strip()
        if estado:
            consulta = consulta.filter(estado=estado)
        desde = parametros.get("desde", "").strip()
        if desde:
            fecha = parse_datetime(desde)
            if fecha is None:
                raise ValidationError({"desde": "La fecha no es válida."})
            # Solapamiento con el periodo del reporte; el fin es exclusivo.
            consulta = consulta.filter(periodo_fin__gt=fecha)
        hasta = parametros.get("hasta", "").strip()
        if hasta:
            fecha = parse_datetime(hasta)
            if fecha is None:
                raise ValidationError({"hasta": "La fecha no es válida."})
            consulta = consulta.filter(periodo_inicio__lt=fecha)
        return consulta

    def create(self, request):
        entrada = SolicitudReporteSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data

        visibles = areas_visibles(request.user)
        elegidas = datos.get("areas") or []
        area = None
        if elegidas:
            validas = set(visibles.filter(pk__in=elegidas).values_list("pk", flat=True))
            if validas != set(elegidas):
                raise ValidationError(
                    {"areas": "Hay áreas que no existen o no están a su alcance."}
                )
            if request.user.rol_id != roles.ADMIN and request.user.area_id:
                # Un SUPER con área no puede ampliar el alcance a otras áreas.
                elegidas = []
                area = visibles.filter(pk=request.user.area_id).first()
            elif len(elegidas) == 1:
                # Una sola área marcada en «varias áreas» se guarda como área normal.
                area = visibles.filter(pk=elegidas[0]).first()
                elegidas = []
        elif datos.get("area") is not None:
            area = visibles.filter(pk=datos["area"]).first()
            if area is None:
                raise ValidationError({"area": "El área no existe o no está a su alcance."})
        elif request.user.rol_id != roles.ADMIN and request.user.area_id:
            area = visibles.filter(pk=request.user.area_id).first()

        formato = None
        if datos.get("formato") is not None:
            formato = _formato_visible(request.user, datos["formato"])

        reporte = servicios.crear_reporte_pendiente(
            request.user.organizacion,
            area,
            datos["periodo_inicio"],
            datos["periodo_fin"],
            Reporte.Origen.MANUAL,
            usuario=request.user,
            formato=formato,
            areas=elegidas,
        )
        return Response(self.get_serializer(reporte).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def archivar(self, request, pk=None):
        reporte = self.get_object()
        reporte.archivado = True
        reporte.save(update_fields=["archivado"])
        return Response(self.get_serializer(reporte).data)

    @action(detail=True, methods=["post"])
    def desarchivar(self, request, pk=None):
        reporte = self.get_object()
        reporte.archivado = False
        reporte.save(update_fields=["archivado"])
        return Response(self.get_serializer(reporte).data)

    @action(detail=True, methods=["post"])
    def repetir(self, request, pk=None):
        """Crea un reporte nuevo con el mismo alcance y formato, en la cola."""
        original = self.get_object()
        entrada = SolicitudRepetirSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        formato = original.formato_version.formato if original.formato_version_id else None
        reporte = servicios.crear_reporte_pendiente(
            original.organizacion,
            original.area,
            datos["periodo_inicio"],
            datos["periodo_fin"],
            Reporte.Origen.MANUAL,
            usuario=request.user,
            formato=formato,
            areas=original.areas,
        )
        return Response(
            self.get_serializer(reporte).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=["get"], url_path="vista-previa")
    def vista_previa(self, request):
        """Cifras para el paso «¿Cómo?» del asistente, sin IA y sin guardar nada."""
        entrada = SolicitudVistaPreviaSerializer(data=request.query_params)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        visibles = areas_visibles(request.user)
        numeros = datos.get("areas") or []
        if numeros:
            validas = set(visibles.filter(pk__in=numeros).values_list("pk", flat=True))
            if validas != set(numeros):
                raise ValidationError(
                    {"areas": "Hay áreas que no existen o no están a su alcance."}
                )
        elif request.user.rol_id != roles.ADMIN and request.user.area_id:
            numeros = [request.user.area_id]
        cifras = servicios.calcular_cifras(
            request.user.organizacion,
            None,
            datos["desde"],
            datos["hasta"],
            areas=numeros,
        )
        return Response({"cifras": cifras, "areas": numeros})

    @action(detail=True, methods=["get"], url_path="pdf")
    def descargar_pdf(self, request, pk=None):
        reporte = self.get_object()
        if reporte.estado == Reporte.Estado.GENERANDO:
            return Response(
                {"detail": "El reporte se está generando."},
                status=status.HTTP_409_CONFLICT,
            )
        if reporte.estado == Reporte.Estado.FALLO:
            return Response(
                {"detail": reporte.error or "El reporte no se pudo generar."},
                status=status.HTTP_409_CONFLICT,
            )
        respuesta = HttpResponse(pdf.construir(reporte), content_type="application/pdf")
        respuesta["Content-Disposition"] = f'attachment; filename="reporte-{reporte.num}.pdf"'
        return respuesta

    @action(detail=True, methods=["get"], url_path="csv")
    def descargar_csv(self, request, pk=None):
        """Anexo con las lecturas del alcance y periodo, en streaming."""
        reporte = self.get_object()
        if reporte.estado == Reporte.Estado.GENERANDO:
            return Response(
                {"detail": "El reporte se está generando."},
                status=status.HTTP_409_CONFLICT,
            )
        if reporte.estado == Reporte.Estado.FALLO:
            return Response(
                {"detail": reporte.error or "El reporte no se pudo generar."},
                status=status.HTTP_409_CONFLICT,
            )
        respuesta = StreamingHttpResponse(
            servicios.filas_csv(reporte),
            content_type="text/csv; charset=utf-8",
        )
        respuesta["Content-Disposition"] = f'attachment; filename="reporte-{reporte.num}.csv"'
        return respuesta

    @action(detail=True, methods=["post"], url_path="formato")
    def cambiar_formato(self, request, pk=None):
        """Cambia el formato de un reporte ya generado y rehace solo su PDF (sin IA)."""
        reporte = self.get_object()
        entrada = CambioFormatoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        formato = _formato_visible(request.user, entrada.validated_data["formato"])
        version = formato.version_actual()
        if version is None:
            raise ValidationError({"formato": "El formato no tiene una versión para usar."})
        with transaction.atomic():
            reporte.formato_version = version
            reporte.save(update_fields=["formato_version"])
            reporte.archivo_pdf = pdf.guardar(reporte)
            reporte.save(update_fields=["archivo_pdf"])
        return Response(self.get_serializer(reporte).data)


class FormatoReporteViewSet(viewsets.ModelViewSet):
    """Formatos de reporte compartidos por la organización, con versiones.

    ADMIN, SUPER y ANALISTA leen y usan los formatos; solo ADMIN y SUPER crean, editan,
    duplican, archivan y marcan predeterminados. Las plantillas del sistema no se editan:
    se duplican.
    """

    serializer_class = FormatoReporteSerializer
    permission_classes = [PermisoPorRol]
    roles_lectura = (roles.ADMIN, roles.SUPERVISOR, roles.ANALISTA)
    roles_escritura = (roles.ADMIN, roles.SUPERVISOR)
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        usuario = self.request.user
        consulta = FormatoReporte.objects.filter(
            Q(organizacion__isnull=True) | Q(organizacion_id=usuario.organizacion_id)
        ).select_related("organizacion", "creado_por")
        archivados = self.request.query_params.get("archivados", "").lower()
        if archivados not in ("1", "true"):
            consulta = consulta.filter(Q(organizacion__isnull=True) | Q(activo=True))
        return consulta

    @staticmethod
    def _normalizar_conf(conf):
        try:
            return formatos.validar_conf(conf)
        except DjangoValidationError as error:
            raise ValidationError({"conf": error.messages}) from error

    def _validar_nombre(self, nombre, excluir=None):
        consulta = FormatoReporte.objects.filter(
            organizacion_id=self.request.user.organizacion_id,
            nombre=nombre,
            activo=True,
        )
        if excluir is not None:
            consulta = consulta.exclude(pk=excluir.pk)
        if consulta.exists():
            raise ValidationError({"nombre": "Ya existe un formato activo con ese nombre."})

    def _nombre_libre(self, base):
        """El nombre pedido o, si ya existe en la organización, «Nombre (2)», «(3)»…"""
        usados = set(
            FormatoReporte.objects.filter(
                organizacion_id=self.request.user.organizacion_id,
            ).values_list("nombre", flat=True)
        )
        if base not in usados:
            return base
        numero = 2
        while f"{base} ({numero})" in usados:
            numero += 1
        return f"{base} ({numero})"

    def create(self, request, *args, **kwargs):
        entrada = SolicitudFormatoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        self._validar_nombre(datos["nombre"])
        conf = self._normalizar_conf(datos["conf"])
        with transaction.atomic():
            formato = FormatoReporte.objects.create(
                organizacion=request.user.organizacion,
                nombre=datos["nombre"],
                creado_por=request.user,
            )
            VersionFormato.objects.create(
                formato=formato,
                numero=1,
                conf=conf,
                creada_por=request.user,
            )
        return Response(self.get_serializer(formato).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        formato = self.get_object()
        if formato.organizacion_id is None:
            raise PermissionDenied("Las plantillas no se editan; duplícalas para cambiarlas.")
        entrada = SolicitudFormatoSerializer(data=request.data, partial=True)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        if "nombre" in datos:
            self._validar_nombre(datos["nombre"], excluir=formato)
        conf = self._normalizar_conf(datos["conf"]) if "conf" in datos else None

        with transaction.atomic():
            if "nombre" in datos and datos["nombre"] != formato.nombre:
                formato.nombre = datos["nombre"]
                formato.save(update_fields=["nombre"])
            if conf is not None:
                actual = formato.version_actual()
                VersionFormato.objects.create(
                    formato=formato,
                    numero=(actual.numero if actual else 0) + 1,
                    conf=conf,
                    creada_por=request.user,
                )
        return Response(self.get_serializer(formato).data)

    def destroy(self, request, *args, **kwargs):
        formato = self.get_object()
        if formato.organizacion_id is None:
            raise PermissionDenied("Las plantillas no se archivan.")
        with transaction.atomic():
            formato.activo = False
            formato.predeterminado = False
            formato.save(update_fields=["activo", "predeterminado"])
            formato.areas_predeterminado.update(formato_reporte=None)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def duplicar(self, request, pk=None):
        original = self.get_object()
        entrada = SolicitudDuplicarFormatoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        base = entrada.validated_data.get("nombre") or f"Copia de {original.nombre}"
        nombre = self._nombre_libre(base)
        actual = original.version_actual()
        conf = actual.conf if actual else {}
        with transaction.atomic():
            formato = FormatoReporte.objects.create(
                organizacion=request.user.organizacion,
                nombre=nombre,
                creado_por=request.user,
            )
            VersionFormato.objects.create(
                formato=formato,
                numero=1,
                conf=conf,
                creada_por=request.user,
            )
        return Response(self.get_serializer(formato).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def predeterminado(self, request, pk=None):
        formato = self.get_object()
        if formato.organizacion_id is None:
            raise PermissionDenied(
                "Las plantillas no pueden ser predeterminadas; duplica primero la que quieras usar."
            )
        if not formato.activo:
            raise ValidationError({"formato": "No se puede marcar un formato archivado."})
        with transaction.atomic():
            FormatoReporte.objects.filter(
                organizacion_id=formato.organizacion_id,
                predeterminado=True,
            ).exclude(pk=formato.pk).update(predeterminado=False)
            if not formato.predeterminado:
                formato.predeterminado = True
                formato.save(update_fields=["predeterminado"])
        return Response(self.get_serializer(formato).data)

    @action(detail=True, methods=["post"])
    def areas(self, request, pk=None):
        formato = self.get_object()
        if formato.organizacion_id is None:
            raise PermissionDenied(
                "Las plantillas no pueden ser predeterminadas de un área; duplica primero."
            )
        if not formato.activo:
            raise ValidationError({"formato": "No se puede usar un formato archivado."})
        entrada = SolicitudAreasFormatoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        numeros = set(entrada.validated_data["areas"])
        areas = Area.objects.filter(
            pk__in=numeros,
            organizacion_id=formato.organizacion_id,
        )
        if set(areas.values_list("pk", flat=True)) != numeros:
            raise ValidationError({"areas": "Las áreas deben ser de la misma organización."})
        with transaction.atomic():
            formato.areas_predeterminado.exclude(pk__in=numeros).update(formato_reporte=None)
            Area.objects.filter(pk__in=numeros).update(formato_reporte=formato)
        return Response(self.get_serializer(formato).data)

    @action(detail=True, methods=["get"])
    def versiones(self, request, pk=None):
        formato = self.get_object()
        versiones = formato.versiones.select_related("creada_por")
        return Response(VersionFormatoSerializer(versiones, many=True).data)


class ProgramacionReporteViewSet(viewsets.ModelViewSet):
    """Reportes periódicos: frecuencia, hora, día, área y destinatarios.

    Los genera y envía por correo la tarea ``generar_reportes_programados``. No se eliminan
    desde la web: se pausan o se reanudan con ``PATCH {activa}``.
    """

    serializer_class = ProgramacionReporteSerializer
    permission_classes = [PermisoPorRol]
    roles_lectura = (roles.ADMIN, roles.SUPERVISOR, roles.ANALISTA)
    roles_escritura = (roles.ADMIN, roles.SUPERVISOR)
    roles_acciones = {"probar": (roles.ADMIN, roles.SUPERVISOR)}
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        usuario = self.request.user
        consulta = ProgramacionReporte.objects.filter(organizacion_id=usuario.organizacion_id)
        if usuario.rol_id != roles.ADMIN and usuario.area_id:
            consulta = consulta.filter(area_id=usuario.area_id)
        return consulta.select_related("formato")

    def perform_create(self, serializer):
        usuario = self.request.user
        serializer.save(organizacion=usuario.organizacion, creada_por=usuario)

    @action(detail=True, methods=["post"])
    def probar(self, request, pk=None):
        """Genera el periodo actual y lo envía solo a quien pide la prueba."""
        programacion = self.get_object()
        ahora = timezone.now()
        inicio = servicios.desplazar(ahora, programacion.frecuencia, -1)
        reporte = servicios.crear_reporte_pendiente(
            programacion.organizacion,
            programacion.area,
            inicio,
            ahora,
            Reporte.Origen.PROGRAMADO,
            usuario=request.user,
            formato=programacion.formato,
            areas=programacion.areas,
            destinatarios=[request.user.pk],
            asunto=(
                f"[Prueba] Reporte {programacion.get_frecuencia_display().lower()} "
                f"de {programacion.organizacion.nombre}"
            ),
        )
        return Response(
            ReporteSerializer(reporte, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )


class PreguntaAgenteSerializer(serializers.Serializer):
    pregunta = serializers.CharField(max_length=500)
    dispositivo = serializers.IntegerField(required=False)
    alcance = serializers.ChoiceField(
        choices=("DISPOSITIVO", "AREA", "ORGANIZACION"),
        required=False,
        default="DISPOSITIVO",
    )
    area = serializers.IntegerField(required=False, allow_null=True)
    # Pregunta anterior de la conversación, para seguimientos como «¿y la gráfica?».
    anterior = serializers.CharField(max_length=500, required=False, allow_blank=True)
    # La web precarga las sugerencias: no son peticiones del usuario ni cuentan como repetidas.
    precarga = serializers.BooleanField(required=False, default=False)
    # Confirmación explícita de una acción preparada (el id que devolvió el agente).
    accion = serializers.CharField(required=False, max_length=32)

    def validate(self, datos):
        alcance = datos.get("alcance", "DISPOSITIVO")
        if alcance == "DISPOSITIVO" and not datos.get("dispositivo"):
            raise serializers.ValidationError(
                {"dispositivo": "Elige el dispositivo del alcance."}
            )
        if alcance == "AREA" and not datos.get("area"):
            raise serializers.ValidationError({"area": "Elige el área del alcance."})
        return datos


class AgenteView(APIView):
    """Agente IA: hay uno por dispositivo y responde con los datos de ese dispositivo.

    Lo usan administradores, supervisores y analistas; un operador, solo si tiene
    ``acceso_agente`` y sobre el dispositivo que tiene asignado.
    """

    permission_classes = [IsAuthenticated]

    def dispatch(self, request, *args, **kwargs):
        with puente.peticion():
            return super().dispatch(request, *args, **kwargs)

    def _responder_por_alcance(self, request, datos):
        """Pregunta de cifras para un área o toda la organización."""
        alcance = datos.get("alcance", "DISPOSITIVO")
        usuario = request.user
        area = None
        areas = []
        if alcance == "AREA":
            area = areas_visibles(usuario).filter(pk=datos.get("area")).first()
            if area is None:
                raise NotFound("El área no existe o no está a su alcance.")
            areas = [area]
            texto_alcance = area.nombre
            motivo = puente.revisar_alcance(usuario, area=area)
        else:
            if usuario.rol_id not in (roles.ADMIN, roles.SUPERVISOR):
                raise PermissionDenied("Este alcance no está disponible para tu rol.")
            areas = list(areas_visibles(usuario))
            if not areas:
                raise NotFound("No hay áreas para este alcance.")
            texto_alcance = (
                "Toda la organización"
                if usuario.rol_id == roles.ADMIN
                else servicios.texto_alcance(usuario.organizacion, None, [a.pk for a in areas])
            )
            motivo = puente.revisar_alcance(usuario, organizacion=True)
        if motivo:
            return Response(
                {"detail": motivo, "inactivo": True, "motivo": motivo},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        anchor = next((a.puente_nico for a in areas if a.puente_nico_id), None)
        if anchor is None:
            anchor = (
                dispositivos_visibles(usuario).select_related("estado_dispositivo").first()
            )
        if anchor is None:
            raise NotFound("No hay dispositivos para este alcance.")
        original = datos["pregunta"]
        if herramientas.pide_resumen_pendientes(original):
            # Igual que con un dispositivo: las pendientes de todo el alcance de la persona
            # (mismo conteo que GET /alertas/?estado=PENDIENTE), no el resumen de 7 días.
            r = herramientas.pendientes(usuario, resumen=True)
        else:
            r = agente.responder_alcance(usuario, areas, texto_alcance, original)
        if r is None:
            return Response(
                {
                    "texto": (
                        "Con este alcance puedo responder promedios, máximos, mínimos, "
                        "alertas y lecturas por área u organización. Elige un dispositivo "
                        "para las demás preguntas."
                    ),
                    "via": PreguntaAgente.Via.PREDEFINIDA,
                    "pasos": [],
                }
            )
        registro = aprendizaje.registrar(
            usuario,
            anchor,
            original,
            PreguntaAgente.Via.PREDEFINIDA,
            r.get("texto", ""),
            tema=agente._tema(original) or "",
            datos={"alcance": alcance, "area": getattr(area, "pk", None)},
        )
        return Response(
            {
                **r,
                "registro": registro.num,
                "via": PreguntaAgente.Via.PREDEFINIDA,
                "pasos": [],
            }
        )

    def post(self, request):
        if request.user.rol_id not in roles.TODOS or not request.user.puede_usar_agente:
            raise PermissionDenied("No tienes acceso a Nico AI.")
        entrada = PreguntaAgenteSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        alcance = entrada.validated_data.get("alcance", "DISPOSITIVO")
        if alcance != "DISPOSITIVO":
            return self._responder_por_alcance(request, entrada.validated_data)
        dispositivo = (
            dispositivos_visibles(request.user)
            .select_related("estado_dispositivo")
            .filter(pk=entrada.validated_data["dispositivo"])
            .first()
        )
        if dispositivo is None:
            raise NotFound("El dispositivo no existe o no está a su alcance.")
        original = entrada.validated_data["pregunta"]
        # Protección del servidor: mantenimiento o caída de las lecturas, y límite de peticiones
        # por minuto según la memoria libre (con poca memoria, además, sin IA).
        nivel = carga.nivel()
        errores = herramientas.banco()["errores"]
        if nivel == "mantenimiento" or carga.excede_limite(request.user, nivel):
            codigo = "mantenimiento" if nivel == "mantenimiento" else "limite_peticiones"
            if entrada.validated_data.get("precarga"):
                return Response({"codigo": codigo}, status=status.HTTP_429_TOO_MANY_REQUESTS)
            return Response(
                {"texto": errores[codigo], "codigo": codigo, "via": "PREDEFINIDA", "pasos": []}
            )
        pregunta = agente.con_contexto(original, entrada.validated_data.get("anterior", ""))
        # El ESP32 del dispositivo es el puente de su agente: sin él, el agente no responde a
        # supervisores, analistas ni operadores. El administrador lo usa en modo de pruebas.
        if not puente.activo(dispositivo):
            if puente.exige_puente(request.user):
                return Response(
                    {
                        "detail": (
                            f"Nico AI no está disponible: {dispositivo.nombre} no está activo."
                        ),
                        "inactivo": True,
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )
            puente.activar_pruebas()
        inicio = time.monotonic()
        precarga = entrada.validated_data.get("precarga", False)
        conversacion = (
            agente.es_afirmacion(original)
            or agente.es_negacion(original)
            or agente.es_cortesia(original)
            # Las pendientes cambian de un momento a otro: se pueden pedir seguidas.
            or herramientas.pide_resumen_pendientes(original)
        )
        # «sí», «no» o «gracias» repetidos son conversación normal, no peticiones repetidas.
        repetida = (
            None
            if precarga or conversacion
            else self._repetida(request.user, dispositivo, original)
        )
        raras, limpio = agente.sin_sentido(original)
        aviso = ""
        if raras and puente.del_dominio(limpio) and len(limpio.split()) >= 2:
            # Lo tecleado al azar se ignora y se responde el resto, avisando qué se ignoró.
            aviso = f"Ignoré «{raras[0][:30]}», que no entendí. "
            original = limpio
            pregunta = agente.con_contexto(limpio, entrada.validated_data.get("anterior", ""))
            raras = []
        anterior = entrada.validated_data.get("anterior", "")
        ultimo = self._ultimo(request.user, dispositivo)
        propuesta = (ultimo.datos or {}).get("propuesta") if ultimo else None
        accion = (ultimo.datos or {}).get("accion") if ultimo else None
        if entrada.validated_data.get("accion") and (
            not accion or accion["id"] != entrada.validated_data["accion"]
        ):
            accion = {
                "id": entrada.validated_data["accion"],
                "vence": "2000-01-01T00:00:00+00:00",
                "pregunta": "",
            }
        faltan = (ultimo.datos or {}).get("faltan") if ultimo else None
        if (
            faltan
            and not agente._tema(original)
            # Una petición completa nueva («programa un reporte para mí») no se junta.
            and interprete.interpretar(original).intencion in ("no_entendida", "comentario")
            and self._completa(request.user, dispositivo, faltan, original)
        ):
            # Respondió el dato que faltaba («esta semana», «semanal», «a Ana»): se completa.
            pregunta = f"{faltan['pregunta']} {original}"
        retomada = None
        if (
            agente._tema(original) is None
            and agente.refiere_propia(dispositivo, original)
            and not agente.lugar_pedido(dispositivo, original)
        ):
            # «Dame el de este área» / «lo del almacén»: la última petición concreta de la
            # conversación, sin el área ajena, respondida con este dispositivo.
            retomada = self._ultima_concreta(request.user, dispositivo)
            if retomada:
                pregunta = agente.sin_lugar(dispositivo, retomada)
        fuera = None if retomada else agente.fuera_de_alcance(dispositivo, original, request.user)
        if not retomada and not fuera and anterior and agente.lugar_pedido(dispositivo, anterior):
            # La anterior era de otra área o dispositivo: no se junta con ella (respondería con
            # los datos de este dispositivo). «Sí la tengo» recibe una explicación.
            pregunta = original
            if not agente.es_cortesia(original):
                fuera = agente.insiste_fuera(dispositivo, original, anterior, request.user)
        if precarga:
            accion = faltan = None  # una precarga nunca confirma ni cancela nada
        if herramientas.es_cancelar(original) and not agente._tema(original):
            texto = (
                herramientas.banco()["errores"]["cancelado"]
                if accion or faltan
                else "No había nada en curso que cancelar. ¿Qué quieres consultar?"
            )
            r, via, extra = (
                {"texto": texto},
                PreguntaAgente.Via.PREDEFINIDA,
                {"datos": {"fijo": True}},
            )
        elif accion and herramientas.es_confirmacion(original):
            r = herramientas.confirmar(request.user, dispositivo, accion)
            datos = {"fijo": True}
            if r.get("propuesta"):
                datos["propuesta"] = r.pop("propuesta")
            r, via, extra = r, PreguntaAgente.Via.PREDEFINIDA, {"datos": datos}
        elif accion and agente.es_negacion(original):
            r = {"texto": herramientas.banco()["errores"]["cancelado"]}
            r, via, extra = r, PreguntaAgente.Via.PREDEFINIDA, {"datos": {"fijo": True}}
        elif repetida is not None:
            r, via, extra = repetida
        elif raras:
            texto = (
                f"No entendí «{raras[0][:30]}». Escribe tu pregunta de nuevo, por ejemplo: «¿cómo "
                "está la temperatura?» o «la última medición del aire»."
            )
            r, via, extra = {"texto": texto}, PreguntaAgente.Via.NO_ENTENDIDA, {}
        elif fuera:
            r, via, extra = {"texto": fuera}, PreguntaAgente.Via.NO_ENTENDIDA, {}
        elif not agente.es_espanol(original):
            # Solo español: otra lengua no se procesa ni pasa por la IA.
            r, via, extra = {"texto": agente.SOLO_ESPANOL}, PreguntaAgente.Via.NO_ENTENDIDA, {}
        elif propuesta and agente.es_afirmacion(original):
            # «Sí» a lo que el agente propuso en su respuesta anterior: se hace eso.
            r, via, extra = self._verificado(request.user, dispositivo, propuesta)
            pregunta = propuesta
        elif propuesta and agente.es_negacion(original):
            texto = (
                "Entendido, no era eso. Dímelo con tus palabras, por ejemplo: «la temperatura "
                "de ayer», «la última medición del aire» o «gráfica de la humedad»."
            )
            r, via, extra = {"texto": texto}, PreguntaAgente.Via.PREDEFINIDA, {}
        elif (fija := aprendizaje.respuesta_fija(dispositivo, original)) is not None:
            # Respuesta fija de la consola de Nico AI: gana a la charla y a las reglas.
            r, via = {"texto": fija.plantilla}, PreguntaAgente.Via.BANCO
            extra = {"aprendida": fija, "datos": {"fijo": True}}
            pregunta = original
        elif (charla := social.responder(dispositivo, original, request.user)) is not None:
            # Conversación o algo fuera de la burbuja del agente: texto fijo que regresa al tema.
            cat = charla.pop("social")
            datos = {"fijo": True, "social": cat}
            if charla.get("propuesta"):
                datos["propuesta"] = charla.pop("propuesta")
            # Lo que pide algo ajeno (cultura general, otro idioma) cuenta como no entendido.
            ajena = cat in ("general", "idioma")
            via = PreguntaAgente.Via.NO_ENTENDIDA if ajena else PreguntaAgente.Via.PREDEFINIDA
            r, extra = charla, {"datos": datos}
            pregunta = original
        elif agente.pide_futuro(original):
            # Del futuro no hay lecturas: no se responde ni se pronostica.
            texto = (
                f"No puedo responder sobre el futuro: solo trabajo con las lecturas ya "
                f"registradas de {dispositivo.nombre}. Pregúntame por hoy o por días pasados."
            )
            r, via, extra = {"texto": texto}, PreguntaAgente.Via.NO_ENTENDIDA, {}
        else:
            r, via, extra = self._verificado(request.user, dispositivo, pregunta)
        if pregunta != original:
            # Dependió de la pregunta anterior (seguimiento o corrección): no entra al banco.
            extra["datos"] = {**extra.get("datos", {}), "contexto": True}
        if precarga:
            extra["datos"] = {**extra.get("datos", {}), "precarga": True}
        elif repetida is None and not raras:
            r, via, extra = self._conversar(dispositivo, original, fuera, r, via, extra)
        registro = aprendizaje.registrar(
            request.user,
            dispositivo,
            original,
            via,
            r.get("texto", ""),
            tema=agente._tema(pregunta) or "",
            milisegundos=round((time.monotonic() - inicio) * 1000),
            **extra,
        )
        if aviso:
            r = {**r, "texto": aviso + r.get("texto", "")}
        pasos = self._pasos(dispositivo, original, anterior, via, extra, fuera, aviso, repetida)
        if retomada:
            pasos[:0] = [
                f"Entendí que te refieres al área {dispositivo.area.nombre} "
                f"de {dispositivo.nombre}",
                f"Retomé tu pregunta «{retomada}» para esta área",
            ]
            pasos = [p for p in pasos if p != "Lo relacioné con tu mensaje anterior"]
        if "accion" in r:
            r = {**r, "accion": {"id": r["accion"]["id"], "vence": r["accion"]["vence"]}}
        if puente.en_pruebas():
            r = {**r, "modo_pruebas": True}
        return Response({**r, "registro": registro.num, "via": via, "pasos": pasos})

    def _pasos(self, dispositivo, original, anterior, via, extra, fuera, aviso, repetida):
        """Los pasos que el agente siguió de verdad con esta petición, para mostrarlos con la
        respuesta («Cómo lo resolví»). Salen de lo que entendió y de lo que hizo."""
        Via = PreguntaAgente.Via
        datos = extra.get("datos") or {}
        if repetida is not None:
            return ["Era la misma petición que la anterior", "Te envié lo que ya había respondido"]
        if datos.get("social"):
            return [social.paso(datos["social"])]
        pasos = []
        if aviso:
            pasos.append("Ignoré lo que no se entendía del mensaje")
        propio = agente.lugar_pedido(dispositivo, original)
        lugar = propio or (
            agente.lugar_pedido(dispositivo, anterior) if fuera and anterior else None
        )
        if agente.es_afirmacion(original) and datos.get("peticion"):
            pasos.append("Retomé lo que te propuse")
        if fuera and lugar:
            tipo, nombre, otra = lugar
            if propio is None:
                pasos.append("Retomé tu mensaje anterior")
            if tipo == "no_existe":
                pasos += [f"Busqué «{nombre}» entre las áreas de tu organización", "No la encontré"]
            elif tipo == "otra_area":
                pasos += [
                    f"Encontré el área {otra.nombre}",
                    f"Este agente solo ve {dispositivo.nombre}",
                ]
            else:
                pasos.append(f"Este agente solo ve {dispositivo.nombre}")
            pasos.append("Revisé las áreas que puedes consultar")
        elif datos.get("peticion"):
            pasos += interprete.paso_de(interprete.Peticion(texto=original, **datos["peticion"]))
        if datos.get("ruta") and via == Via.ENRUTADA:
            pasos.insert(
                0, f"Mis reglas no lo reconocieron; la IA lo interpretó como «{datos['ruta']}»"
            )
        if via == Via.BANCO:
            pasos.append("Usé una respuesta que aprendí de tus 👍")
        if datos.get("verificacion"):
            pasos.append("Revisé la respuesta contra lo que pediste y la corregí")
        if datos.get("duda"):
            pasos.append(
                "No estuve seguro de lo que pides, así que te pregunto para no equivocarme"
            )
        if via == Via.IA:
            pasos.append("La IA redactó el texto con los datos verificados")
        elif (
            datos.get("hechos") is None
            and puente.con_puente(dispositivo)
            and (extra.get("tokens_salida"))
        ):
            pasos.append("La IA no aportó nada fiel a los datos; te respondo con las reglas")
        return pasos or ["Revisé tu mensaje"]

    # Repetir la misma petición seguida no cambia la respuesta: la 2.ª devuelve lo ya enviado
    # (sin IA ni consultas nuevas) y desde la 3.ª se omite, para no gastar tokens ni memoria.
    VENTANA_REPETIDA = timedelta(minutes=15)

    def _conversar(self, dispositivo, mensaje, fuera, r, via, extra):
        """En la conversación (insistir, comentar, reportar algo, una duda) la IA responde de
        forma natural con los hechos que ya armaron las reglas y las herramientas. Solo en el
        dispositivo con puente y si el ESP está activo; si no llega o inventa algo, queda el
        texto de las reglas."""
        Via = PreguntaAgente.Via
        conversacion = (
            bool(fuera)
            or agente.es_comentario(mensaje)
            or agente.es_observacion(mensaje)
            or agente.reporta_falla(mensaje)
            or (extra.get("datos") or {}).get("duda")
        )
        if (
            not conversacion
            or (extra.get("datos") or {}).get("fijo")
            or "grafica" in r
            or "comparativa" in r
            or "reporte" in r
            or not puente.con_puente(dispositivo)
            or not (puente.activo(dispositivo) or puente.en_pruebas())
        ):
            return r, via, extra
        historial = [
            (p.pregunta, p.respuesta)
            for p in PreguntaAgente.objects.filter(
                usuario=self.request.user, dispositivo=dispositivo
            ).order_by("-num")[:2]
        ][::-1]
        texto, tokens = puente.conversar(dispositivo, mensaje, r["texto"], historial)
        suma = {k: extra.get(k, 0) + tokens.get(k, 0) for k in ("tokens_entrada", "tokens_salida")}
        if not texto:
            return r, via, {**extra, **suma}
        datos = {**extra.get("datos", {}), "contexto": True, "hechos": r["texto"]}
        return {**r, "texto": texto}, Via.IA, {**extra, **suma, "datos": datos}

    def _ultima_concreta(self, usuario, dispositivo):
        """La última pregunta reciente con tema (variable, alertas, conexión…) del usuario."""
        recientes = PreguntaAgente.objects.filter(
            usuario=usuario,
            dispositivo=dispositivo,
            fecha__gte=timezone.now() - self.VENTANA_REPETIDA,
        ).order_by("-fecha", "-num")[:6]
        for p in recientes:
            if not (p.datos or {}).get("precarga") and agente._tema(p.pregunta) is not None:
                return p.pregunta
        return None

    @staticmethod
    def _datos_accion(r, pregunta):
        """Lo que se guarda de una acción preparada o de un dato que faltó (para retomarlo)."""
        datos = {"fijo": True}
        if "accion" in r:
            datos["accion"] = r["accion"]
        if "faltan" in r:
            datos["faltan"] = {"campos": r.pop("faltan"), "pregunta": pregunta}
        if "opciones" in r and r.get("tipo") == "formato":
            datos["faltan"] = {"campos": ["formato"], "pregunta": pregunta}
        elif "opciones" in r:
            # Nombre ambiguo: la respuesta («Ana López») completa la misma petición.
            datos["faltan"] = {"campos": ["destinatarios"], "pregunta": pregunta}
        return datos

    def _completa(self, usuario, dispositivo, faltan, original):
        """True si el mensaje trae el dato que faltaba (periodo, frecuencia o destinatarios)."""
        campos = faltan.get("campos", [])
        texto = agente._normalizar(original)
        if "periodo" in campos and interprete._periodo_nombrado(original):
            return True
        if "formato" in campos and herramientas._formato_de(usuario, original)[0] is not None:
            return True
        if "frecuencia" in campos and herramientas._frecuencias(texto):
            return True
        if "destinatarios" in campos:
            elegidos, ambiguos = herramientas.destinatarios_de(usuario, dispositivo.area, original)
            return bool(elegidos or ambiguos)
        return False

    def _ultimo(self, usuario, dispositivo):
        """El último intercambio reciente (no precargado): lo que el agente ofreció («¿Quieres
        …?»), la acción que espera confirmación o el dato que le faltaba."""
        recientes = PreguntaAgente.objects.filter(
            usuario=usuario,
            dispositivo=dispositivo,
            fecha__gte=timezone.now() - self.VENTANA_REPETIDA,
        ).order_by("-fecha", "-num")[:5]
        # En Python: exclude() en JSON descarta también los registros sin la clave.
        return next((p for p in recientes if not (p.datos or {}).get("precarga")), None)

    def _repetida(self, usuario, dispositivo, pregunta):
        normalizada = aprendizaje.normalizar(pregunta)
        recientes = PreguntaAgente.objects.filter(
            usuario=usuario,
            dispositivo=dispositivo,
            fecha__gte=timezone.now() - self.VENTANA_REPETIDA,
        ).order_by("-fecha", "-num")[:5]
        iguales = []
        for registro in recientes:  # solo cuentan las seguidas: otra pregunta corta la racha
            if registro.datos.get("precarga"):
                continue
            if registro.pregunta_normalizada != normalizada:
                break
            iguales.append(registro)
        if not iguales:
            return None
        Via = PreguntaAgente.Via
        if len(iguales) == 1:
            previo = iguales[0]
            if previo.via == Via.REPETIDA:
                # Su respuesta ya trae «Repetiste…»: se usa la última real de esa petición.
                previo = (
                    PreguntaAgente.objects.filter(
                        usuario=usuario,
                        dispositivo=dispositivo,
                        pregunta_normalizada=normalizada,
                    )
                    .exclude(via=Via.REPETIDA)
                    .order_by("-fecha", "-num")
                    .first()
                    or previo
                )
            respuesta = previo.respuesta
            if previo.via == Via.REPETIDA and respuesta.startswith("Repetiste"):
                respuesta = respuesta.split("\n\n", 1)[-1]
            r = {"texto": respuesta}
            # La gráfica o comparativa se vuelve a armar con las reglas (sin IA ni tokens).
            if graficas.pide_comparativa(pregunta):
                r = graficas.comparativa(usuario, dispositivo, pregunta)
            elif graficas.pide_grafica(pregunta):
                r = graficas.grafica(usuario, dispositivo, pregunta)
            r["texto"] = (
                "Repetiste la misma petición; te envío lo mismo que te respondí hace un "
                f"momento:\n\n{respuesta}"
            )
            return r, Via.REPETIDA, {"datos": {"repeticion": 2}}
        texto = (
            f"Omito esta petición: es la {len(iguales) + 1}.ª vez seguida que la haces y la "
            "respuesta no va a cambiar; repetirla solo consumiría recursos sin un fin. Si "
            "necesitas algo distinto, cambia la variable, el periodo o lo que quieres ver."
        )
        return {"texto": texto}, Via.REPETIDA, {"datos": {"repeticion": len(iguales) + 1}}

    def _verificado(self, usuario, dispositivo, pregunta):
        """Resuelve y verifica la respuesta contra la petición interpretada. Si no cumple
        (otra variable, otro periodo, sin la gráfica o la medición pedidas), se resuelve de
        nuevo con la pregunta canónica; si tampoco cumple, se pide aclaración en vez de dar un
        dato que no se pidió."""
        Via = PreguntaAgente.Via
        peticion = interprete.interpretar(pregunta)
        r, via, extra = self._resolver(usuario, dispositivo, pregunta)
        datos = {**extra.get("datos", {}), "peticion": peticion.como_dict()}
        if r.get("propuesta"):
            # La respuesta ofrece algo («¿Quieres que te la muestre?»): un «sí» lo hace.
            datos["propuesta"] = r.pop("propuesta")
        problemas = [] if via == Via.NO_ENTENDIDA else interprete.verificar(peticion, r)
        if problemas:
            r2, via2, extra2 = self._resolver(
                usuario, dispositivo, peticion.canonica(), ruteada=True
            )
            if not interprete.verificar(peticion, r2):
                r, via, extra = r2, via2, extra2
                datos = {**extra2.get("datos", {}), "peticion": peticion.como_dict()}
            else:
                r, via, extra = interprete.aclarar(peticion, problemas), Via.NO_ENTENDIDA, {}
                datos["propuesta"] = peticion.canonica()
            datos["verificacion"] = problemas
        return r, via, {**extra, "datos": datos}

    def _resolver(self, usuario, dispositivo, pregunta, ruteada=False):
        """Respuesta, cómo se resolvió y datos para el registro. En orden: consultas del
        catálogo (umbrales, reportes generados, estado), comparativa, gráfica, reporte,
        respuesta aprendida, IA (solo para explicar, opinar o recomendar) y predefinida."""
        Via = PreguntaAgente.Via
        intencion = interprete.interpretar(pregunta).intencion
        fijo = {"datos": {"fijo": True}}
        # Respuesta fija escrita en la consola de Nico AI para esta pregunta exacta.
        fija = aprendizaje.respuesta_fija(dispositivo, pregunta)
        if fija is not None:
            return (
                {"texto": fija.plantilla},
                Via.BANCO,
                {"aprendida": fija, "datos": {"fijo": True}},
            )
        # Herramienta desactivada desde la consola: no se ejecuta.
        nombre = self._herramienta_de(intencion, pregunta)
        if nombre and not configuracion.activa(nombre):
            return {"texto": configuracion.DESACTIVADA}, Via.PREDEFINIDA, fijo
        if intencion in ("programar", "editar_programacion", "cancelar_programacion", "enviar"):
            if intencion == "programar":
                r = herramientas.preparar_programacion(usuario, dispositivo, pregunta)
            elif intencion == "enviar":
                r = herramientas.preparar_envio(usuario, dispositivo, pregunta)
            else:
                r = herramientas.preparar_cambio_programacion(
                    usuario, dispositivo, pregunta, cancelar=intencion == "cancelar_programacion"
                )
            return r, Via.PREDEFINIDA, {"datos": self._datos_accion(r, pregunta)}
        if intencion == "modificar":
            return herramientas.modificar(pregunta), Via.PREDEFINIDA, fijo
        if intencion == "banco":
            if herramientas.pide_capacidades(pregunta):
                return herramientas.capacidades(usuario), Via.PREDEFINIDA, fijo
            return {"texto": herramientas.explicacion(pregunta)}, Via.PREDEFINIDA, fijo
        if intencion == "estado":
            return herramientas.estado_actual(dispositivo), Via.PREDEFINIDA, {}
        if intencion == "pendientes":
            # Con todo el alcance de la persona, aunque llegue con un dispositivo seleccionado.
            resumen = herramientas.pide_resumen_pendientes(pregunta)
            return herramientas.pendientes(usuario, resumen=resumen), Via.PREDEFINIDA, {}
        if intencion == "detalle_alerta":
            return herramientas.detalle_alerta(dispositivo, pregunta), Via.PREDEFINIDA, {}
        if intencion == "programaciones":
            return herramientas.programaciones(usuario), Via.PREDEFINIDA, {}
        if intencion == "umbrales":
            variables = [t] if (t := agente._tema(pregunta)) in agente.ORDEN_VARIABLES else []
            r = herramientas.umbrales(dispositivo, variables, pregunta)
            return r, Via.PREDEFINIDA, {"datos": {"contexto": True}}
        if intencion == "areas":
            return (
                herramientas.areas(usuario, dispositivo),
                Via.PREDEFINIDA,
                {"datos": {"contexto": True}},
            )
        if intencion == "reportes":
            return herramientas.reportes(dispositivo), Via.PREDEFINIDA, {}
        if intencion == "conexion":
            return herramientas.conexion(dispositivo, pregunta), Via.PREDEFINIDA, {}
        if intencion == "ultima" and agente.es_observacion(pregunta):
            # «Aquí hace mucho calor»: se contrasta con lo que marcan los sensores ahora.
            texto = agente.ultima_medicion(dispositivo, [agente._tema(pregunta)])
            if texto:
                r = {"texto": "Lo reviso con los sensores. " + texto}
                return r, Via.PREDEFINIDA, {"datos": {"contexto": True}}
        # Comparativas y gráficas sueltas van antes que el reporte: «solo la gráfica del reporte»
        # o «compara el reporte de esta semana» no generan un reporte completo.
        if graficas.pide_comparativa(pregunta):
            return graficas.comparativa(usuario, dispositivo, pregunta), Via.PREDEFINIDA, {}
        if graficas.pide_grafica(pregunta):
            return graficas.grafica(usuario, dispositivo, pregunta), Via.PREDEFINIDA, {}
        if agente.pide_reporte(pregunta):
            # Dos pasos: aquí solo se prepara; se genera cuando el usuario confirma.
            r = herramientas.preparar_reporte(usuario, dispositivo, pregunta)
            return r, Via.PREDEFINIDA, {"datos": self._datos_accion(r, pregunta)}
        tema = agente._tema(pregunta)
        if tema is None and not agente.pide_ultima(pregunta):
            return self._sin_tema(usuario, dispositivo, pregunta, ruteada)
        r = agente.responder(dispositivo, pregunta, usuario)
        if not puente.pide_ia(pregunta):
            return r, Via.PREDEFINIDA, {}
        explicado = agente.explicar(dispositivo, pregunta)
        if explicado is not None:
            return explicado, Via.PREDEFINIDA, {}
        datos = agente.datos_de(dispositivo, pregunta)
        aprendida, texto = aprendizaje.buscar(dispositivo, pregunta, tema, datos)
        if texto:
            return {**r, "texto": texto}, Via.BANCO, {"datos": datos, "aprendida": aprendida}
        if puente.con_puente(dispositivo):
            texto, tokens = puente.redactar(dispositivo, pregunta, r["texto"], datos)
            if texto:
                return {**r, "texto": texto}, Via.IA, {"datos": datos, **tokens}
            return r, Via.PREDEFINIDA, {"datos": datos, **tokens}
        return r, Via.PREDEFINIDA, {"datos": datos}

    @staticmethod
    def _herramienta_de(intencion, pregunta):
        """Herramienta del catálogo que atendería la pregunta (para respetar las desactivadas)."""
        if intencion in herramientas.CATALOGO or intencion in configuracion.NOMBRES_ACCIONES:
            return intencion
        if graficas.pide_comparativa(pregunta):
            return "comparativa"
        if graficas.pide_grafica(pregunta):
            return "grafica"
        if agente.pide_reporte(pregunta):
            return "reporte"
        return None

    def _sin_tema(self, usuario, dispositivo, pregunta, ruteada):
        """Las reglas no entendieron: una ruta aprendida (👍 anterior) o la IA elige la
        herramienta y se responde con la pregunta canónica. Sin eso, «no entendida»."""
        Via = PreguntaAgente.Via
        no_entendida = agente.responder(dispositivo, pregunta, usuario)
        if (
            agente.es_cortesia(pregunta)
            or agente.es_comentario(pregunta)
            or agente.es_afirmacion(pregunta)
            or agente.es_negacion(pregunta)
        ):
            # Saludos, agradecimientos y comentarios no se mandan a la IA.
            return no_entendida, Via.PREDEFINIDA, {"datos": {"contexto": True}}
        if ruteada:
            return no_entendida, Via.NO_ENTENDIDA, {}
        aprendida = aprendizaje.ruta_aprendida(dispositivo, pregunta)
        if aprendida is not None:
            r, _, _ = self._resolver(usuario, dispositivo, aprendida.plantilla, ruteada=True)
            return r, Via.BANCO, {"aprendida": aprendida, "datos": {"ruta": aprendida.plantilla}}
        if not puente.del_dominio(pregunta):
            return no_entendida, Via.NO_ENTENDIDA, {}
        if not puente.con_puente(dispositivo):
            return agente.duda(dispositivo, pregunta), Via.NO_ENTENDIDA, {"datos": {"duda": True}}
        canonica, tokens = puente.enrutar(dispositivo, pregunta)
        if not canonica or agente.pide_futuro(canonica):
            return (
                agente.duda(dispositivo, pregunta),
                Via.NO_ENTENDIDA,
                {
                    "datos": {"duda": True},
                    **tokens,
                },
            )
        r, _, _ = self._resolver(usuario, dispositivo, canonica, ruteada=True)
        return r, Via.ENRUTADA, {"datos": {"ruta": canonica}, **tokens}


class CalificarAgenteSerializer(serializers.Serializer):
    registro = serializers.IntegerField()
    voto = serializers.ChoiceField(choices=["si", "no"], allow_null=True)


class CalificarAgenteView(APIView):
    """👍/👎 de una respuesta de Nico AI. Un 👍 a una respuesta de la IA la guarda en el banco."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        entrada = CalificarAgenteSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        registro = (
            PreguntaAgente.objects.select_related("dispositivo__area", "aprendida")
            .filter(pk=entrada.validated_data["registro"], usuario=request.user)
            .first()
        )
        if registro is None:
            raise NotFound("Esa respuesta no existe.")
        valor = {"si": 1, "no": -1, None: None}[entrada.validated_data["voto"]]
        aprendida = aprendizaje.calificar(registro, valor)
        return Response({"aprendida": aprendida})


class EstadoAgenteView(APIView):
    """Qué agentes están activos (su ESP32 está consultando). Sin puente, todos lo están.

    ``disponibles`` son los que este usuario puede usar ahora: los activos o, si su rol no
    exige el ESP (``exige_puente`` falso: el administrador), todos (modo de pruebas)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        visibles = list(dispositivos_visibles(request.user).select_related("area"))
        activos = [d for d in visibles if puente.activo(d)]
        exige = puente.exige_puente(request.user)
        # Al abrir el chat se calienta el modelo para que la primera pregunta no espere la carga.
        for d in activos:
            if puente.con_puente(d):
                puente.calentar(d)
                break
        disponible = None
        motivo = None
        area_param = request.query_params.get("area", "").strip()
        organizacion = request.query_params.get("organizacion", "").lower() in ("1", "true")
        if organizacion:
            if request.user.rol_id not in (roles.ADMIN, roles.SUPERVISOR):
                raise PermissionDenied("Este alcance no está disponible para tu rol.")
            motivo = puente.revisar_alcance(request.user, organizacion=True)
            disponible = motivo is None
        elif area_param:
            area = (
                areas_visibles(request.user).filter(pk=area_param).first()
                if area_param.isdigit()
                else None
            )
            if area is None:
                raise NotFound("El área no existe o no está a su alcance.")
            motivo = puente.revisar_alcance(request.user, area=area)
            disponible = motivo is None
        return Response(
            {
                "puente": puente.habilitado(),
                "activos": [d.num for d in activos],
                "fisicos": [d.num for d in visibles if puente.con_puente(d)],
                "exige_puente": exige,
                "disponibles": [d.num for d in (activos if exige else visibles)],
                "disponible": disponible,
                "motivo": motivo or "",
            }
        )


class SugerenciasAgenteView(APIView):
    """Sugerencias para el chat de un dispositivo: la web las filtra mientras se escribe."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        if request.user.rol_id not in roles.TODOS or not request.user.puede_usar_agente:
            raise PermissionDenied("No tienes acceso a Nico AI.")
        num = request.query_params.get("dispositivo", "")
        dispositivo = (
            dispositivos_visibles(request.user).select_related("area").filter(pk=num).first()
            if num.isdigit()
            else None
        )
        if dispositivo is None:
            raise NotFound("Dispositivo no encontrado.")
        return Response(
            {
                **sugerencias.para(request.user, dispositivo),
                "inicio": sugerencias.inicio_para(request.user, dispositivo),
            }
        )


class _PuenteBase(APIView):
    """Lo usa solo el ESP32 puente, con la clave ``X-Puente-Clave`` (no hay sesión)."""

    authentication_classes = []
    permission_classes = []
    schema = None  # rutas internas del ESP: fuera del esquema OpenAPI

    def _dispositivo(self, request, codigo):
        clave = request.headers.get("X-Puente-Clave", "")
        if not puente.habilitado() or not hmac.compare_digest(clave, settings.IA_PUENTE_CLAVE):
            raise PermissionDenied("Clave de puente inválida.")
        if not codigo or not Dispositivo.objects.filter(codigo_mqtt=codigo).exists():
            raise NotFound("Dispositivo desconocido.")
        return codigo


class PuenteTomarView(_PuenteBase):
    """Respaldo HTTPS del latido cuando la red del ESP bloquea MQTT: la consulta con la clave
    lo marca activo y autoriza las peticiones que estén esperando su firma."""

    def get(self, request):
        codigo = self._dispositivo(request, request.query_params.get("dispositivo", ""))
        autorizadas = puente.latido_https(codigo, request.headers.get("X-Puente-Diag", ""))
        if not autorizadas:
            return Response(status=status.HTTP_204_NO_CONTENT)
        return Response({"autorizadas": autorizadas})


class PuenteFirmwareView(_PuenteBase):
    """Manifiesto firmado del firmware publicado para este ESP (OTA). 204 si ya la tiene o si
    no le toca (NUCLEO_FIRMWARE_DISPOSITIVOS). La versión que informa queda en el dispositivo."""

    def get(self, request):
        codigo = self._dispositivo(request, request.query_params.get("dispositivo", ""))
        firmware.registrar_version(codigo, request.query_params.get("version"))
        manifiesto = firmware.manifiesto_para(codigo)
        if not manifiesto or manifiesto["version"] == request.query_params.get("version"):
            return Response(status=status.HTTP_204_NO_CONTENT)
        return Response(manifiesto)


class PuenteFirmwareArchivoView(_PuenteBase):
    """Un archivo de una versión publicada del firmware (el ESP comprueba su SHA-256)."""

    def get(self, request):
        codigo = self._dispositivo(request, request.query_params.get("dispositivo", ""))
        if not firmware.autorizado(codigo):
            raise NotFound("Sin actualización para este dispositivo.")
        ruta = firmware.archivo(
            request.query_params.get("version"), request.query_params.get("ruta")
        )
        if ruta is None:
            raise NotFound("Archivo de firmware desconocido.")
        return FileResponse(ruta.open("rb"), content_type="application/octet-stream")
