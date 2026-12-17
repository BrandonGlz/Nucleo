from types import SimpleNamespace

from django.db import transaction
from django.db.models import Q
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from apps.dispositivos.models import Dispositivo
from apps.dispositivos.serializers import DispositivoSerializer
from apps.dispositivos.services import publicar_configuracion_al_confirmar
from apps.organizaciones import logos
from apps.organizaciones.models import Area, Organizacion, TipoArea
from apps.organizaciones.serializers import (
    AlcanceTipoAreaSerializer,
    AreaSerializer,
    DuplicarTipoAreaSerializer,
    OrganizacionSerializer,
    TipoAreaSerializer,
)
from apps.umbrales import herencia
from apps.umbrales.models import RangoTipoArea
from apps.usuarios.models import Usuario
from apps.usuarios.serializers import PrimerAdministradorSerializer, UsuarioSerializer
from common import roles
from common.permissions import PermisoPorRol
from common.scoping import areas_visibles


class OrganizacionViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    """Organizaciones clientes.

    El administrador de plataforma da de alta, suspende o da de baja las organizaciones
    (``PATCH`` del ``estado``) y crea a su primer administrador. Cada administrador ve y
    edita solo su propia organización; los demás roles solo la consultan.
    """

    serializer_class = OrganizacionSerializer
    permission_classes = [PermisoPorRol]
    roles_lectura = (roles.ADMIN_PLATAFORMA, *roles.TODOS)
    roles_escritura = (roles.ADMIN_PLATAFORMA, roles.ADMIN)
    roles_acciones = {
        "create": (roles.ADMIN_PLATAFORMA,),
        "primer_administrador": (roles.ADMIN_PLATAFORMA,),
        "logo": (roles.ADMIN,),
    }

    def check_permissions(self, request):
        super().check_permissions(request)
        # El permiso de la marca se revisa antes de validar el cuerpo: ADMINPLAT, SUPER y
        # OPER reciben 403 aunque manden un color válido.
        if request.user.rol_id != roles.ADMIN and (
            self.action == "logo"
            or (request.method in ("PATCH", "PUT") and "color_reporte" in request.data)
        ):
            self.permission_denied(
                request,
                message="Solo el administrador cambia la marca de los reportes.",
            )

    def get_queryset(self):
        usuario = self.request.user
        if usuario.rol_id == roles.ADMIN_PLATAFORMA:
            return Organizacion.objects.all()
        return Organizacion.objects.filter(pk=usuario.organizacion_id)

    @action(
        detail=True,
        methods=["post", "delete"],
        url_path="logo",
        parser_classes=[MultiPartParser],
    )
    def logo(self, request, pk=None):
        """Cambia (multipart, campo ``logo``) o quita el logo de la organización."""
        organizacion = self.get_object()
        if request.method == "POST":
            archivo = request.FILES.get("logo")
            if archivo is None:
                raise serializers.ValidationError({"logo": ["Adjunta el logo en el campo «logo»."]})
            logos.guardar(organizacion, logos.procesar(archivo))
        else:
            logos.quitar(organizacion)
        return Response(OrganizacionSerializer(organizacion, context={"request": request}).data)

    @action(detail=True, methods=["post"], url_path="primer-administrador")
    def primer_administrador(self, request, pk=None):
        """Crea al primer administrador de la organización, mientras no tenga uno activo."""
        organizacion = self.get_object()
        if Usuario.objects.filter(
            organizacion=organizacion,
            rol_id=roles.ADMIN,
            estado_usuario_id=roles.USUARIO_ACTIVO,
        ).exists():
            return Response(
                {"detail": "La organización ya tiene un administrador activo."},
                status=status.HTTP_409_CONFLICT,
            )
        entrada = PrimerAdministradorSerializer(
            data=request.data, context={"request": request, "organizacion": organizacion}
        )
        entrada.is_valid(raise_exception=True)
        administrador = entrada.save()
        return Response(
            UsuarioSerializer(administrador, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class TipoAreaViewSet(viewsets.ModelViewSet):
    """Tipos de área propios y el catálogo global de Núcleo.

    Todos los roles de la organización leen; solo el ADMIN crea, edita, archiva, duplica y
    asigna tipos propios. Los globales son de solo lectura y se pueden duplicar.
    """

    serializer_class = TipoAreaSerializer
    permission_classes = [PermisoPorRol]
    roles_lectura = roles.TODOS
    roles_escritura = (roles.ADMIN,)
    roles_acciones = {
        "duplicar": (roles.ADMIN,),
        "alcance": (roles.ADMIN, roles.SUPERVISOR),
    }

    def get_queryset(self):
        usuario = self.request.user
        consulta = (
            TipoArea.objects.filter(
                Q(organizacion_id=usuario.organizacion_id) | Q(organizacion__isnull=True)
            )
            .select_related("organizacion")
            .order_by("organizacion", "nombre", "num")
        )
        if self.request.query_params.get("activos") == "1":
            consulta = consulta.filter(activo=True)
        return consulta

    def _exigir_propio(self, tipo):
        if tipo.organizacion_id is None:
            raise PermissionDenied(
                "Los tipos de Núcleo son de solo lectura; duplícalo para editarlo."
            )
        if tipo.organizacion_id != self.request.user.organizacion_id:
            raise NotFound()

    def update(self, request, *args, **kwargs):
        self._exigir_propio(self.get_object())
        return super().update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        self._exigir_propio(self.get_object())
        return super().partial_update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        tipo = self.get_object()
        self._exigir_propio(tipo)
        tipo.activo = False
        tipo.save(update_fields=["activo"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def duplicar(self, request, pk=None):
        """Copia un tipo visible (global o propio) como tipo propio de la organización."""
        origen = self.get_object()
        entrada = DuplicarTipoAreaSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        nombre = (entrada.validated_data.get("nombre") or origen.nombre).strip()
        if TipoArea.objects.filter(
            organizacion=request.user.organizacion, nombre=nombre
        ).exists():
            raise serializers.ValidationError(
                {"nombre": "Ya existe un tipo de área con ese nombre."}
            )
        with transaction.atomic():
            copia = TipoArea.objects.create(
                organizacion=request.user.organizacion,
                nombre=nombre,
                descripcion=origen.descripcion,
                activo=True,
            )
            for rango in origen.rangos.all():
                RangoTipoArea.objects.create(
                    tipo_area=copia,
                    variable_id=rango.variable_id,
                    peligro_min=rango.peligro_min,
                    advertencia_min=rango.advertencia_min,
                    advertencia_max=rango.advertencia_max,
                    peligro_max=rango.peligro_max,
                )
        return Response(
            TipoAreaSerializer(copia, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["get", "post"])
    def alcance(self, request, pk=None):
        """Cuenta, sin escribir, los umbrales que cambiarían con este tipo o con un borrador."""
        tipo = self.get_object()
        rangos = None
        if request.method == "POST":
            entrada = AlcanceTipoAreaSerializer(data=request.data)
            entrada.is_valid(raise_exception=True)
            if "rangos" in entrada.validated_data:
                rangos = {
                    rango["variable"].codigo: SimpleNamespace(
                        variable_id=rango["variable"].codigo,
                        **{campo: rango[campo] for campo in herencia.LIMITES},
                    )
                    for rango in entrada.validated_data["rangos"]
                }
        areas = (
            areas_visibles(request.user)
            .filter(tipo=tipo)
            .select_related("tipo")
            .prefetch_related("dispositivos")
        )
        resumen = herencia.resumen_de_alcance(areas, tipo=tipo, rangos=rangos)
        return Response(
            {
                "tipo": tipo.num,
                "tipo_area_nombre": tipo.nombre,
                **resumen,
            }
        )


class AreaViewSet(viewsets.ModelViewSet):
    serializer_class = AreaSerializer
    permission_classes = [PermisoPorRol]
    # El supervisor solo cambia el ESP de Nico de sus áreas; crear y borrar sigue siendo del ADMIN.
    roles_escritura = (roles.ADMIN, roles.SUPERVISOR)
    roles_acciones = {
        "alcance_tipo": (roles.ADMIN,),
        "asignar_dispositivos": (roles.ADMIN,),
    }

    def get_queryset(self):
        return areas_visibles(self.request.user).select_related("puente_nico", "tipo")

    def perform_create(self, serializer):
        serializer.validated_data.pop("aplicar_personalizados", None)
        serializer.save(organizacion=self.request.user.organizacion)

    def perform_update(self, serializer):
        forzar = serializer.validated_data.pop("aplicar_personalizados", False)
        area = serializer.save()
        # Asignar o cambiar el tipo completa los umbrales no personalizados de sus equipos; con
        # «aplicar_personalizados» también reemplaza los personalizados (vuelven a heredar).
        self._resumen_herencia = herencia.aplicar_tipo_area(area, self.request.user, forzar=forzar)

    def update(self, request, *args, **kwargs):
        respuesta = super().update(request, *args, **kwargs)
        resumen = getattr(self, "_resumen_herencia", None)
        if resumen is not None:
            # Lo que cambió al guardar: núcleos y umbrales actualizados, personalizados conservados.
            respuesta.data["herencia"] = {
                "dispositivos": len(resumen["dispositivos"]),
                "umbrales": resumen["umbrales"],
                "personalizados": resumen["personalizados"],
            }
        return respuesta

    @action(detail=True, methods=["get"], url_path="alcance-tipo")
    def alcance_tipo(self, request, pk=None):
        """Cuántos equipos cambiarían si el área toma el tipo indicado (solo cuenta)."""
        area = self.get_object()
        valor = request.query_params.get("tipo", "")
        if not valor.isdigit():
            raise serializers.ValidationError({"tipo": "Indica el tipo de área."})
        tipo = (
            TipoArea.objects.filter(
                Q(organizacion_id=request.user.organizacion_id)
                | Q(organizacion__isnull=True),
                pk=int(valor),
            )
            .first()
        )
        if tipo is None:
            raise NotFound()
        plan = herencia.cambios_de_tipo(area, tipo=tipo)
        return Response(
            {
                "tipo": tipo.num,
                "tipo_area_nombre": tipo.nombre,
                "areas": 1 if plan["cambios"] else 0,
                "dispositivos": len(plan["dispositivos"]),
                "umbrales": len(plan["cambios"]),
                "personalizados": plan["personalizados"],
            }
        )

    @action(detail=True, methods=["post"], url_path="asignar-dispositivos")
    def asignar_dispositivos(self, request, pk=None):
        """PATCH masivo: mueve varios ESP a esta área (solo ADMIN)."""
        area = self.get_object()
        valores = request.data.get("dispositivos")
        if not isinstance(valores, list) or not valores:
            raise serializers.ValidationError(
                {"dispositivos": ["Envía una lista con al menos un dispositivo."]}
            )
        nums = []
        for valor in valores:
            if isinstance(valor, bool):
                raise serializers.ValidationError(
                    {"dispositivos": ["Envía números de dispositivo válidos."]}
                )
            if isinstance(valor, str) and valor.isdigit():
                valor = int(valor)
            if not isinstance(valor, int):
                raise serializers.ValidationError(
                    {"dispositivos": ["Envía números de dispositivo válidos."]}
                )
            if valor not in nums:
                nums.append(valor)
        organizacion_id = request.user.organizacion_id
        movidos = []
        with transaction.atomic():
            dispositivos = {
                d.pk: d
                for d in Dispositivo.objects.select_for_update()
                .filter(pk__in=nums, area__organizacion_id=organizacion_id)
                .select_related("area")
            }
            if len(dispositivos) != len(nums):
                raise serializers.ValidationError(
                    {"dispositivos": ["Algún dispositivo no existe o no es de la organización."]}
                )
            for num in nums:
                dispositivo = dispositivos[num]
                anterior = dispositivo.area_id
                if anterior != area.pk:
                    Area.objects.filter(pk=anterior, puente_nico_id=dispositivo.pk).update(
                        puente_nico=None
                    )
                    dispositivo.area = area
                    dispositivo.save(update_fields=["area"])
                # Un encargado debe ser del área: al mover se quitan los de otras áreas.
                dispositivo.asignaciones_encargado.exclude(usuario__area_id=area.pk).delete()
                if hasattr(dispositivo, "_asignaciones_para_api"):
                    delattr(dispositivo, "_asignaciones_para_api")
                aplicado = {"umbrales": 0}
                if area.tipo_id:
                    aplicado = herencia.aplicar_tipo_area(
                        area, request.user, dispositivos=[dispositivo]
                    )
                if not aplicado["umbrales"]:
                    publicar_configuracion_al_confirmar(dispositivo)
                movidos.append(dispositivo)
        datos = DispositivoSerializer(movidos, many=True, context={"request": request}).data
        return Response({"area": area.num, "dispositivos": datos})

    def create(self, request, *args, **kwargs):
        if request.user.rol_id != roles.ADMIN:
            raise PermissionDenied("Solo el administrador agrega áreas.")
        return super().create(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        if request.user.rol_id != roles.ADMIN:
            raise PermissionDenied("Solo el administrador elimina áreas.")
        return super().destroy(request, *args, **kwargs)
