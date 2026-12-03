from rest_framework import serializers

from apps.umbrales.models import Umbral
from common.scoping import dispositivos_visibles
from common.serializers import ValoresPorDefectoDeBaseMixin

LIMITES = ("peligro_min", "advertencia_min", "advertencia_max", "peligro_max")


def validar_orden_limites(peligro_min, advertencia_min, advertencia_max, peligro_max):
    """Lanza ``ValidationError`` si los cuatro límites no están en orden."""
    if not peligro_min <= advertencia_min < advertencia_max <= peligro_max:
        raise serializers.ValidationError(
            {
                "advertencia_min": (
                    "Los límites deben cumplir: peligro mínimo ≤ advertencia mínima < "
                    "advertencia máxima ≤ peligro máximo."
                )
            }
        )


class UmbralSerializer(ValoresPorDefectoDeBaseMixin, serializers.ModelSerializer):
    tipo_area = serializers.SerializerMethodField()
    tipo_area_nombre = serializers.SerializerMethodField()
    puede_volver = serializers.SerializerMethodField()

    class Meta:
        model = Umbral
        fields = [
            "num",
            "dispositivo",
            "variable",
            "configurado_por",
            *LIMITES,
            "activo",
            "personalizado",
            "tipo_area",
            "tipo_area_nombre",
            "puede_volver",
            "fecha_actualizacion",
        ]
        read_only_fields = [
            "num",
            "configurado_por",
            "personalizado",
            "tipo_area",
            "tipo_area_nombre",
            "puede_volver",
            "fecha_actualizacion",
        ]

    @staticmethod
    def _tipo(umbral):
        return umbral.dispositivo.area.tipo if umbral.dispositivo.area.tipo_id else None

    def get_tipo_area(self, umbral):
        tipo = self._tipo(umbral)
        return tipo.num if tipo is not None else None

    def get_tipo_area_nombre(self, umbral):
        tipo = self._tipo(umbral)
        return tipo.nombre if tipo is not None else ""

    def get_puede_volver(self, umbral):
        tipo = self._tipo(umbral)
        if tipo is None:
            return False
        return any(rango.variable_id == umbral.variable_id for rango in tipo.rangos.all())

    def validate_dispositivo(self, dispositivo):
        usuario = self.context["request"].user
        if not dispositivos_visibles(usuario).filter(pk=dispositivo.pk).exists():
            raise serializers.ValidationError("El dispositivo no existe o no está a su alcance.")
        return dispositivo

    def validate(self, datos):
        if self.instance:
            for campo in ("dispositivo", "variable"):
                if campo in datos and datos[campo].pk != getattr(self.instance, f"{campo}_id"):
                    raise serializers.ValidationError(
                        {campo: "No se puede cambiar; cree otro umbral."}
                    )
        peligro_min, advertencia_min, advertencia_max, peligro_max = (
            datos.get(campo, getattr(self.instance, campo, None)) for campo in LIMITES
        )
        if None in (peligro_min, advertencia_min, advertencia_max, peligro_max):
            return datos
        validar_orden_limites(peligro_min, advertencia_min, advertencia_max, peligro_max)
        return datos
