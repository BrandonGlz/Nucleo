from rest_framework import serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.dispositivos.services import publicar_configuracion_al_confirmar
from apps.umbrales import herencia
from apps.umbrales.models import Umbral
from apps.umbrales.serializers import LIMITES, UmbralSerializer
from common import roles
from common.permissions import PermisoPorRol
from common.scoping import dispositivos_visibles


class UmbralViewSet(viewsets.ModelViewSet):
    """Umbrales mínimo y máximo por variable y dispositivo.

    Solo administradores y supervisores pueden modificarlos. Los que no se ajustaron a mano
    siguen los rangos del tipo de área de su dispositivo; ``volver-al-tipo`` los regresa.
    """

    serializer_class = UmbralSerializer
    permission_classes = [PermisoPorRol]
    roles_escritura = (roles.ADMIN, roles.SUPERVISOR)
    roles_acciones = {"volver_al_tipo": (roles.ADMIN, roles.SUPERVISOR)}

    def get_queryset(self):
        consulta = (
            Umbral.objects.filter(
                dispositivo__in=dispositivos_visibles(self.request.user)
            )
            .select_related("variable", "dispositivo__area__tipo")
            .prefetch_related("dispositivo__area__tipo__rangos")
        )
        dispositivo = self.request.query_params.get("dispositivo")
        if dispositivo and dispositivo.isdigit():
            consulta = consulta.filter(dispositivo_id=int(dispositivo))
        return consulta

    def perform_create(self, serializer):
        umbral = serializer.save(configurado_por=self.request.user, personalizado=True)
        publicar_configuracion_al_confirmar(umbral.dispositivo)

    def perform_update(self, serializer):
        # Ajustar cualquiera de los cuatro límites lo vuelve personalizado.
        extras = {"configurado_por": self.request.user}
        if any(campo in serializer.validated_data for campo in LIMITES):
            extras["personalizado"] = True
        umbral = serializer.save(**extras)
        publicar_configuracion_al_confirmar(umbral.dispositivo)

    def perform_destroy(self, instancia):
        dispositivo = instancia.dispositivo
        instancia.delete()
        publicar_configuracion_al_confirmar(dispositivo)

    @action(detail=True, methods=["post"], url_path="volver-al-tipo")
    def volver_al_tipo(self, request, pk=None):
        """Devuelve el umbral a los rangos del tipo de área de su dispositivo."""
        umbral = self.get_object()
        area = umbral.dispositivo.area
        tipo = area.tipo
        if tipo is None:
            raise serializers.ValidationError(
                {"detail": "El área de este equipo no tiene un tipo asignado."}
            )
        if not tipo.rangos.filter(variable_id=umbral.variable_id).exists():
            raise serializers.ValidationError(
                {"detail": "El tipo de área no define rangos para esta variable."}
            )
        herencia.aplicar_tipo_area(
            area,
            request.user,
            tipo=tipo,
            dispositivos=[umbral.dispositivo],
            variables=[umbral.variable_id],
            forzar=True,
        )
        umbral.refresh_from_db()
        return Response(
            UmbralSerializer(umbral, context={"request": request}).data
        )
