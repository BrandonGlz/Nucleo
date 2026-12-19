from django.db import transaction
from django.db.models import Prefetch
from rest_framework import serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.dispositivos.acciones import (
    completar_cambio_de_area,
    error_de_encargado,
    guardar_encargados,
    mover_a_area,
)
from apps.dispositivos.models import DispositivoEncargado, Sensor
from apps.dispositivos.serializers import (
    DispositivoSerializer,
    LoteDispositivosSerializer,
    SensorSerializer,
)
from apps.dispositivos.services import publicar_configuracion_al_confirmar
from apps.integraciones.autenticacion import con_token_api
from apps.mediciones import consultas
from apps.mediciones.serializers import UltimaLecturaAlcanceSerializer, UltimaLecturaSerializer
from apps.tiempo_real import eventos
from apps.umbrales import herencia
from apps.usuarios.models import Usuario
from common import roles
from common.lotes import buscar_todos
from common.permissions import PermisoPorRol
from common.scoping import dispositivos_visibles, sensores_visibles


def _omitido(dispositivo, motivo):
    return {"num": dispositivo.pk, "nombre": dispositivo.nombre, "motivo": motivo}


class DispositivoViewSet(viewsets.ModelViewSet):
    """Dispositivos IoT. El administrador los gestiona; el supervisor ajusta el
    intervalo de muestreo; el operador solo ve el que tiene asignado."""

    serializer_class = DispositivoSerializer
    authentication_classes = con_token_api()
    permission_classes = [PermisoPorRol]
    roles_escritura = (roles.ADMIN, roles.SUPERVISOR)
    roles_acciones = {
        "destroy": (roles.ADMIN,),
        "create": (roles.ADMIN,),
        "lote": (roles.ADMIN,),
    }

    def get_queryset(self):
        asignaciones = Prefetch(
            "asignaciones_encargado",
            queryset=DispositivoEncargado.objects.select_related("usuario__rol").order_by(
                "fecha_asignacion", "num"
            ),
            to_attr="_asignaciones_para_api",
        )
        return (
            dispositivos_visibles(self.request.user)
            .select_related("area", "estado_dispositivo")
            .prefetch_related("sensores", asignaciones)
        )

    def perform_create(self, serializer):
        dispositivo = serializer.save(registrado_por=self.request.user)
        aplicado = {"umbrales": 0}
        if dispositivo.area.tipo_id:
            aplicado = herencia.aplicar_tipo_area(
                dispositivo.area, self.request.user, dispositivos=[dispositivo]
            )
        if not aplicado["umbrales"]:
            publicar_configuracion_al_confirmar(dispositivo)

    def perform_update(self, serializer):
        estado_anterior = serializer.instance.estado_dispositivo_id
        area_anterior = serializer.instance.area_id
        dispositivo = serializer.save()
        completar_cambio_de_area(dispositivo, area_anterior, self.request.user)
        if dispositivo.estado_dispositivo_id != estado_anterior:
            eventos.estado_dispositivo(dispositivo)

    def perform_destroy(self, instancia):
        """La baja conserva el historial: el dispositivo queda "Dado de baja"."""
        instancia.estado_dispositivo_id = roles.DISPOSITIVO_BAJA
        instancia.asignaciones_encargado.all().delete()
        instancia.save(update_fields=["estado_dispositivo"])
        eventos.estado_dispositivo(instancia)

    @action(detail=False, methods=["post"])
    def lote(self, request):
        """Mueve de área o asigna encargados a varios dispositivos en una sola transacción.

        Cada equipo pasa por las mismas reglas y efectos que su edición individual. Los que ya
        estaban como se pide se omiten con su motivo; un dato no válido rechaza el lote completo.
        """
        contexto = self.get_serializer_context()
        entrada = LoteDispositivosSerializer(data=request.data, context=contexto)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        with transaction.atomic():
            dispositivos = buscar_todos(
                dispositivos_visibles(request.user).select_related("area"),
                datos["dispositivos"],
                "dispositivos",
                "Algún dispositivo no existe o no es de la organización.",
            )
            if datos["accion"] == LoteDispositivosSerializer.MOVER_AREA:
                hechos, omitidos = self._mover_lote(dispositivos, datos["area"])
            else:
                hechos, omitidos = self._encargados_lote(
                    dispositivos,
                    datos["encargados"],
                    datos["modo"] == LoteDispositivosSerializer.REEMPLAZAR,
                )
            actualizados = self.get_queryset().filter(pk__in=hechos)
            respuesta = {
                "accion": datos["accion"],
                "hechos": hechos,
                "omitidos": omitidos,
                "dispositivos": DispositivoSerializer(
                    actualizados, many=True, context=contexto
                ).data,
            }
        return Response(respuesta)

    def _mover_lote(self, dispositivos, area):
        hechos, omitidos = [], []
        for dispositivo in dispositivos:
            if dispositivo.area_id == area.pk:
                omitidos.append(_omitido(dispositivo, f"Ya está en {area.nombre}."))
                continue
            mover_a_area(dispositivo, area, self.request.user)
            hechos.append(dispositivo.pk)
        return hechos, omitidos

    def _encargados_lote(self, dispositivos, nums, reemplazar):
        usuarios = {u.pk: u for u in Usuario.objects.filter(pk__in=nums)}
        if len(usuarios) != len(nums):
            raise serializers.ValidationError({"encargados": ["Algún usuario no existe."]})
        usuarios = [usuarios[num] for num in nums]
        # Cada encargado debe servir para todos los equipos elegidos.
        for area in {d.area_id: d.area for d in dispositivos}.values():
            for usuario in usuarios:
                error = error_de_encargado(usuario, area, area.organizacion_id)
                if error:
                    raise serializers.ValidationError({"encargados": [error]})
        hechos, omitidos = [], []
        for dispositivo in dispositivos:
            actuales = set(
                dispositivo.asignaciones_encargado.values_list("usuario_id", flat=True)
            )
            if actuales == set(nums) or (not reemplazar and actuales >= set(nums)):
                omitidos.append(_omitido(dispositivo, "Ya tenía esos encargados."))
                continue
            guardar_encargados(dispositivo, usuarios, reemplazar=reemplazar)
            hechos.append(dispositivo.pk)
        return hechos, omitidos

    @action(detail=True, methods=["get"], url_path="ultimas-lecturas")
    def ultimas_lecturas(self, request, pk=None):
        """Última lectura estabilizada de cada variable, para el panel en tiempo real."""
        dispositivo = self.get_object()
        sensores = dict(dispositivo.sensores.values_list("num", "modelo"))
        lecturas = consultas.ultimas_por_variable(sensores)
        contexto = {"sensores": sensores, "unidades": consultas.unidades()}
        return Response(UltimaLecturaSerializer(lecturas, many=True, context=contexto).data)

    @action(detail=False, methods=["get"], url_path="ultimas-lecturas")
    def ultimas_lecturas_alcance(self, request):
        """Última lectura de cada variable de todos los equipos del alcance, en una consulta.

        La web y la app la usan para el Panel y Dispositivos: antes se pedía un equipo a la vez.
        ``?dispositivo=`` limita a uno; un equipo ajeno al alcance devuelve una lista vacía, como
        los demás filtros de listado.
        """
        consulta = self.get_queryset()
        dispositivo = request.query_params.get("dispositivo")
        if dispositivo:
            if not dispositivo.isdigit():
                return Response([])
            consulta = consulta.filter(pk=int(dispositivo))
        filas = list(
            Sensor.objects.filter(dispositivo__in=consulta).values_list(
                "num", "modelo", "dispositivo_id"
            )
        )
        sensores = {num: modelo for num, modelo, _ in filas}
        dispositivos = {num: dispositivo for num, _, dispositivo in filas}
        lecturas = consultas.ultimas_por_sensor(sensores)
        contexto = {
            "sensores": sensores,
            "dispositivos": dispositivos,
            "unidades": consultas.unidades(),
        }
        return Response(
            UltimaLecturaAlcanceSerializer(lecturas, many=True, context=contexto).data
        )


class SensorViewSet(viewsets.ModelViewSet):
    """Sensores de los dispositivos y su estado de calibración."""

    serializer_class = SensorSerializer
    authentication_classes = con_token_api()
    permission_classes = [PermisoPorRol]
    roles_escritura = (roles.ADMIN, roles.SUPERVISOR)

    def get_queryset(self):
        consulta = sensores_visibles(self.request.user).select_related("estado_sensor")
        dispositivo = self.request.query_params.get("dispositivo")
        if dispositivo and dispositivo.isdigit():
            consulta = consulta.filter(dispositivo_id=int(dispositivo))
        return consulta
