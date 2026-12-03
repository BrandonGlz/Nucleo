import re

from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from apps.organizaciones import logos
from apps.umbrales import herencia
from apps.umbrales.models import RangoTipoArea
from apps.umbrales.serializers import LIMITES, validar_orden_limites
from common import roles
from common.scoping import areas_visibles, dispositivos_visibles
from common.serializers import ValoresPorDefectoDeBaseMixin

from .models import Area, Organizacion, TipoArea

_HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")


def _luminancia(color):
    """Luminancia relativa WCAG de un color #RRGGBB."""
    canales = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    lineales = [
        canal / 12.92 if canal <= 0.04045 else ((canal + 0.055) / 1.055) ** 2.4 for canal in canales
    ]
    return 0.2126 * lineales[0] + 0.7152 * lineales[1] + 0.0722 * lineales[2]


def contraste_con_blanco(color):
    """Contraste WCAG de un color #RRGGBB contra blanco (1 a 21)."""
    return 1.05 / (_luminancia(color) + 0.05)


def validar_color_reporte(valor):
    """Devuelve el color normalizado o lanza ``ValidationError``."""
    if valor in (None, ""):
        return None
    if not isinstance(valor, str) or not _HEX.match(valor):
        raise serializers.ValidationError("Usa un color en formato #RRGGBB.")
    color = valor.upper()
    if contraste_con_blanco(color) < 3:
        raise serializers.ValidationError(
            "El color no tiene contraste suficiente con el blanco: el texto no se leería."
        )
    return color


class OrganizacionSerializer(ValoresPorDefectoDeBaseMixin, serializers.ModelSerializer):
    """El estado (activa, suspendida o baja) solo lo cambia el administrador de plataforma."""

    logo_url = serializers.SerializerMethodField()
    color_reporte = serializers.CharField(
        allow_null=True, allow_blank=True, required=False, max_length=7
    )

    class Meta:
        model = Organizacion
        fields = [
            "num",
            "nombre",
            "dir_calle",
            "dir_numero",
            "dir_colonia",
            "ciudad",
            "telefono",
            "estado",
            "fecha_registro",
            "logo_url",
            "color_reporte",
        ]
        read_only_fields = ["num", "fecha_registro", "logo_url"]

    def get_logo_url(self, organizacion):
        return logos.url_logo(organizacion)

    def validate_color_reporte(self, valor):
        return validar_color_reporte(valor)

    def validate(self, datos):
        actor = self.context["request"].user
        if "estado" in datos and actor.rol_id != roles.ADMIN_PLATAFORMA:
            raise serializers.ValidationError(
                {"estado": "Solo el administrador de plataforma cambia el estado."}
            )
        if "color_reporte" in datos and actor.rol_id != roles.ADMIN:
            raise serializers.ValidationError(
                {"color_reporte": "Solo el administrador cambia el color de los reportes."}
            )
        return datos


class RangoTipoAreaSerializer(serializers.ModelSerializer):
    """Un rango del tipo: mismos límites y orden que ``Umbral``, dentro de la variable."""

    class Meta:
        model = RangoTipoArea
        fields = ["num", "variable", *LIMITES]
        read_only_fields = ["num"]

    def validate(self, datos):
        variable = datos.get("variable", getattr(self.instance, "variable", None))
        limites = [datos.get(campo, getattr(self.instance, campo, None)) for campo in LIMITES]
        if variable is None or None in limites:
            return datos
        peligro_min, advertencia_min, advertencia_max, peligro_max = limites
        validar_orden_limites(peligro_min, advertencia_min, advertencia_max, peligro_max)
        if peligro_min < variable.rango_min:
            raise serializers.ValidationError(
                {
                    "peligro_min": (
                        f"El mínimo no puede ser menor que {variable.rango_min} "
                        f"{variable.unidad}."
                    )
                }
            )
        if peligro_max > variable.rango_max:
            raise serializers.ValidationError(
                {
                    "peligro_max": (
                        f"El máximo no puede pasar de {variable.rango_max} {variable.unidad}."
                    )
                }
            )
        return datos


class TipoAreaSerializer(serializers.ModelSerializer):
    """Tipo de área con sus rangos; el ADMIN los crea y edita dentro de su organización."""

    rangos = RangoTipoAreaSerializer(many=True, required=False)
    organizacion_nombre = serializers.SerializerMethodField()
    es_global = serializers.BooleanField(read_only=True)
    areas_count = serializers.SerializerMethodField()
    dispositivos_count = serializers.SerializerMethodField()

    class Meta:
        model = TipoArea
        fields = [
            "num",
            "organizacion",
            "organizacion_nombre",
            "es_global",
            "nombre",
            "descripcion",
            "activo",
            "rangos",
            "areas_count",
            "dispositivos_count",
        ]
        read_only_fields = [
            "num",
            "organizacion",
            "organizacion_nombre",
            "es_global",
            "areas_count",
            "dispositivos_count",
        ]
        extra_kwargs = {"activo": {"required": False}}

    def get_organizacion_nombre(self, tipo):
        return tipo.organizacion.nombre if tipo.organizacion_id else "Núcleo"

    def get_areas_count(self, tipo):
        # Los globales pueden usarse en varias organizaciones: se cuenta solo el alcance de quien
        # consulta (la organización y, si el rol la tiene, su área).
        return areas_visibles(self.context["request"].user).filter(tipo=tipo).count()

    def get_dispositivos_count(self, tipo):
        return (
            dispositivos_visibles(self.context["request"].user)
            .filter(area__tipo=tipo)
            .count()
        )

    def to_representation(self, instance):
        datos = super().to_representation(instance)
        # `global` no se puede declarar como campo de Python (es palabra reservada).
        datos["global"] = datos.pop("es_global")
        return datos

    def validate(self, datos):
        nombre = datos.get("nombre", getattr(self.instance, "nombre", None))
        organizacion_id = (
            self.instance.organizacion_id
            if self.instance is not None
            else self.context["request"].user.organizacion_id
        )
        if nombre is not None:
            nombre = nombre.strip()
            if not nombre:
                raise serializers.ValidationError({"nombre": "Escribe el nombre del tipo."})
            datos["nombre"] = nombre
            repetida = TipoArea.objects.filter(organizacion_id=organizacion_id, nombre=nombre)
            if self.instance is not None:
                repetida = repetida.exclude(pk=self.instance.pk)
            if repetida.exists():
                raise serializers.ValidationError(
                    {"nombre": "Ya existe un tipo de área con ese nombre."}
                )
        vistas = set()
        for rango in datos.get("rangos", []):
            codigo = rango["variable"].codigo
            if codigo in vistas:
                raise serializers.ValidationError(
                    {"rangos": "Cada variable puede aparecer una sola vez."}
                )
            vistas.add(codigo)
        return datos

    @transaction.atomic
    def create(self, datos):
        rangos = datos.pop("rangos", [])
        tipo = TipoArea.objects.create(
            organizacion=self.context["request"].user.organizacion, **datos
        )
        self._guardar_rangos(tipo, rangos)
        return tipo

    @transaction.atomic
    def update(self, tipo, datos):
        rangos = datos.pop("rangos", None)
        for campo, valor in datos.items():
            setattr(tipo, campo, valor)
        tipo.save()
        if rangos is not None:
            self._guardar_rangos(tipo, rangos)
            for area in tipo.areas.select_related("tipo").prefetch_related("dispositivos"):
                herencia.aplicar_tipo_area(
                    area, self.context["request"].user, tipo=tipo
                )
        return tipo

    @staticmethod
    def _guardar_rangos(tipo, rangos):
        variables = set()
        for rango in rangos:
            variable = rango["variable"]
            variables.add(variable.codigo)
            RangoTipoArea.objects.update_or_create(
                tipo_area=tipo,
                variable=variable,
                defaults={campo: rango[campo] for campo in LIMITES},
            )
        tipo.rangos.exclude(variable_id__in=variables).delete()


class AlcanceTipoAreaSerializer(serializers.Serializer):
    """Rangos en borrador para avisar cuántos umbrales cambiarían antes de guardar."""

    rangos = RangoTipoAreaSerializer(many=True, required=False)


class DuplicarTipoAreaSerializer(serializers.Serializer):
    nombre = serializers.CharField(required=False, allow_blank=False, max_length=60)


class AreaSerializer(serializers.ModelSerializer):
    puente_nico_nombre = serializers.SerializerMethodField()
    puente_nico_estado = serializers.SerializerMethodField()
    supervisor_nombre = serializers.SerializerMethodField()
    tipo_area_nombre = serializers.SerializerMethodField()
    tipo_area_global = serializers.SerializerMethodField()
    dispositivos_count = serializers.SerializerMethodField()
    usuarios_count = serializers.SerializerMethodField()
    # Al asignar o cambiar el tipo: también reemplaza los umbrales personalizados del área
    # (decisión «Tipos al asignar»). No es un campo del modelo; la vista lo toma y lo quita.
    aplicar_personalizados = serializers.BooleanField(
        write_only=True, required=False, default=False
    )

    class Meta:
        model = Area
        fields = [
            "num",
            "organizacion",
            "nombre",
            "descripcion",
            "tipo",
            "tipo_area_nombre",
            "tipo_area_global",
            "puente_nico",
            "puente_nico_nombre",
            "puente_nico_estado",
            "supervisor_nombre",
            "dispositivos_count",
            "usuarios_count",
            "aplicar_personalizados",
        ]
        read_only_fields = [
            "num",
            "organizacion",
            "tipo_area_nombre",
            "tipo_area_global",
            "puente_nico_nombre",
            "puente_nico_estado",
            "supervisor_nombre",
            "dispositivos_count",
            "usuarios_count",
        ]

    def get_puente_nico_nombre(self, area):
        return area.puente_nico.nombre if area.puente_nico_id else ""

    def get_puente_nico_estado(self, area):
        return area.puente_nico.estado_dispositivo_id if area.puente_nico_id else None

    def get_tipo_area_nombre(self, area):
        return area.tipo.nombre if area.tipo_id else ""

    def get_tipo_area_global(self, area):
        return bool(area.tipo_id and area.tipo.organizacion_id is None)

    def get_supervisor_nombre(self, area):
        supervisor = (
            area.usuarios.filter(rol_id=roles.SUPERVISOR)
            .order_by("nombre", "primer_apellido")
            .first()
        )
        return supervisor.get_full_name() if supervisor else ""

    def get_dispositivos_count(self, area):
        return area.dispositivos.count()

    def get_usuarios_count(self, area):
        return area.usuarios.count()

    def validate(self, datos):
        actor = self.context["request"].user
        organizacion = actor.organizacion_id
        if self.instance is not None and actor.rol_id == roles.SUPERVISOR:
            # Es un permiso, no un dato mal escrito: 403 (el tipo y lo demás son del ADMIN).
            if set(datos) - {"puente_nico", "aplicar_personalizados"} or datos.get(
                "aplicar_personalizados"
            ):
                raise PermissionDenied(
                    "El supervisor solo puede elegir el ESP de Nico de su área."
                )
        nombre = datos.get("nombre", getattr(self.instance, "nombre", None))
        repetida = Area.objects.filter(organizacion_id=organizacion, nombre=nombre)
        if self.instance:
            repetida = repetida.exclude(pk=self.instance.pk)
        if repetida.exists():
            raise serializers.ValidationError({"nombre": "Ya existe un área con ese nombre."})
        tipo = datos.get("tipo", None)
        if tipo is not None and tipo.organizacion_id not in (None, organizacion):
            raise serializers.ValidationError(
                {"tipo": "El tipo de área debe ser de la misma organización o de Núcleo."}
            )
        # Un tipo archivado ya no se asigna; el área que ya lo tenía lo conserva.
        if (
            tipo is not None
            and not tipo.activo
            and tipo.pk != getattr(self.instance, "tipo_id", None)
        ):
            raise serializers.ValidationError({"tipo": "El tipo de área está archivado."})
        puente = datos.get("puente_nico")
        if puente is not None:
            if not puente.puente_ia:
                raise serializers.ValidationError(
                    {
                        "puente_nico": (
                            "El dispositivo no está marcado como puente de Nico."
                        )
                    }
                )
            if puente.area.organizacion_id != organizacion:
                raise serializers.ValidationError(
                    {"puente_nico": "El dispositivo debe ser de la misma organización."}
                )
        return datos
