from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from apps.dispositivos import firmware
from apps.dispositivos.acciones import error_de_encargado, guardar_encargados
from apps.dispositivos.models import (
    HORAS_VIDA_SENSOR,
    Dispositivo,
    Sensor,
)
from apps.organizaciones.models import Area
from apps.usuarios.fotos import url_foto
from apps.usuarios.models import Usuario
from common import roles
from common.lotes import ListaDeNumeros
from common.scoping import areas_visibles, dispositivos_visibles
from common.serializers import ValoresPorDefectoDeBaseMixin


class SensorSerializer(serializers.ModelSerializer):
    # Horas de servicio acumuladas desde la puesta en servicio (null si no está registrada) y el
    # tope del cambio preventivo, para que la web no repita la cuenta (SRS 3.3.5).
    horas_servicio = serializers.SerializerMethodField()
    horas_vida_util = serializers.SerializerMethodField()

    class Meta:
        model = Sensor
        fields = [
            "num",
            "dispositivo",
            "estado_sensor",
            "modelo",
            "funcion",
            "inicio_acondicionamiento",
            "fecha_acondicionamiento",
            "fecha_calibracion",
            "fecha_puesta_servicio",
            "horas_servicio",
            "horas_vida_util",
        ]
        read_only_fields = ["num", "horas_servicio", "horas_vida_util"]

    def get_horas_servicio(self, sensor):
        if not sensor.fecha_puesta_servicio:
            return None
        return max(0, (timezone.localdate() - sensor.fecha_puesta_servicio).days) * 24

    def get_horas_vida_util(self, sensor):
        return HORAS_VIDA_SENSOR

    def validate(self, attrs):
        # Acondicionamiento del CCS811: al menos 48 h (dos días) entre inicio y fin, sin fechas
        # futuras. La puesta en servicio tampoco puede ser futura.
        def valor(campo):
            if campo in attrs:
                return attrs[campo]
            return getattr(self.instance, campo, None)

        inicio, fin = valor("inicio_acondicionamiento"), valor("fecha_acondicionamiento")
        servicio = valor("fecha_puesta_servicio")
        hoy = timezone.localdate()
        errores = {}
        if "inicio_acondicionamiento" in attrs and inicio and inicio > hoy:
            errores["inicio_acondicionamiento"] = "La fecha de inicio no puede ser futura."
        if "fecha_acondicionamiento" in attrs and fin and fin > hoy:
            errores["fecha_acondicionamiento"] = "La fecha de fin no puede ser futura."
        if "fecha_puesta_servicio" in attrs and servicio and servicio > hoy:
            errores["fecha_puesta_servicio"] = (
                "La fecha de puesta en servicio no puede ser futura."
            )
        if inicio and fin and (fin - inicio).days < 2 and not errores:
            errores["fecha_acondicionamiento"] = (
                "El acondicionamiento dura al menos 48 horas (dos días)."
            )
        if errores:
            raise serializers.ValidationError(errores)
        return attrs

    def validate_dispositivo(self, dispositivo):
        usuario = self.context["request"].user
        if not dispositivos_visibles(usuario).filter(pk=dispositivo.pk).exists():
            raise serializers.ValidationError("El dispositivo no existe o no está a su alcance.")
        if self.instance and self.instance.dispositivo_id != dispositivo.pk:
            raise serializers.ValidationError("Un sensor no puede cambiar de dispositivo.")
        return dispositivo


def _encargados_de(dispositivo):
    """Usuarios encargados en orden de asignación (usa el prefetch de la vista si existe)."""
    if hasattr(dispositivo, "_asignaciones_para_api"):
        filas = dispositivo._asignaciones_para_api
    else:
        filas = list(
            dispositivo.asignaciones_encargado.select_related("usuario__rol").order_by(
                "fecha_asignacion", "num"
            )
        )
    return [fila.usuario for fila in filas]


class DispositivoSerializer(ValoresPorDefectoDeBaseMixin, serializers.ModelSerializer):
    sensores = SensorSerializer(many=True, read_only=True)
    encargados = serializers.SerializerMethodField()
    # Compatibilidad con la app y los clientes anteriores: el primero de encargados.
    operador = serializers.SerializerMethodField()
    operador_nombre = serializers.SerializerMethodField()
    operador_foto = serializers.SerializerMethodField()
    # Versión de firmware publicada para la actualización remota (null si no hay ninguna): con
    # version_firmware el cliente sabe si el equipo está al día.
    version_firmware_publicada = serializers.SerializerMethodField()
    # El ESP mide con otro intervalo que el configurado: su configuración aún no le llega.
    configuracion_pendiente = serializers.SerializerMethodField()

    class Meta:
        model = Dispositivo
        fields = [
            "num",
            "area",
            "estado_dispositivo",
            "encargados",
            "operador",
            "registrado_por",
            "nombre",
            "codigo_mqtt",
            "intervalo_muestreo_seg",
            "nivel_bateria",
            "voltaje_bateria",
            "intervalo_reportado_seg",
            "configuracion_pendiente",
            "puente_ia",
            "operador_nombre",
            "operador_foto",
            "ultima_conexion",
            "ultimo_arranque",
            "fecha_alta",
            "version_firmware",
            "version_reportada_en",
            "version_firmware_publicada",
            "sensores",
        ]
        read_only_fields = [
            "num",
            "registrado_por",
            "nivel_bateria",
            "voltaje_bateria",
            "intervalo_reportado_seg",
            "ultima_conexion",
            "ultimo_arranque",
            "fecha_alta",
            "version_firmware",
            "version_reportada_en",
            "puente_ia",
            "encargados",
            "operador",
            "operador_nombre",
            "operador_foto",
        ]

    def get_configuracion_pendiente(self, dispositivo):
        reportado = dispositivo.intervalo_reportado_seg
        return reportado is not None and reportado != dispositivo.intervalo_muestreo_seg

    def get_encargados(self, dispositivo):
        return [
            {
                "num": usuario.pk,
                "nombre": usuario.get_full_name(),
                "foto_url": url_foto(usuario),
                "rol": usuario.rol_id,
            }
            for usuario in _encargados_de(dispositivo)
        ]

    def get_operador(self, dispositivo):
        encargados = _encargados_de(dispositivo)
        return encargados[0].pk if encargados else None

    def get_operador_nombre(self, dispositivo):
        encargados = _encargados_de(dispositivo)
        return encargados[0].get_full_name() if encargados else ""

    def get_operador_foto(self, dispositivo):
        # La foto viaja con el dispositivo: el detalle no debe pedir /usuarios/ solo por el avatar
        # (ANALISTA y OPER no pueden listar usuarios y recibían 403).
        encargados = _encargados_de(dispositivo)
        return url_foto(encargados[0]) if encargados else None

    def get_version_firmware_publicada(self, dispositivo):
        # Se lee una vez por respuesta (es un archivo), no una por dispositivo de la lista.
        cache = self.root.__dict__.setdefault("_version_publicada", [])
        if not cache:
            cache.append(firmware.version_actual())
        return cache[0]

    def validate_area(self, area):
        actor = self.context["request"].user
        if (
            self.instance is not None
            and actor.rol_id == roles.SUPERVISOR
            and area.pk != self.instance.area_id
        ):
            raise PermissionDenied("El supervisor no puede mover dispositivos de área.")
        if not areas_visibles(actor).filter(pk=area.pk).exists():
            raise serializers.ValidationError("El área no existe o no está a su alcance.")
        return area

    def validate_intervalo_muestreo_seg(self, valor):
        if not 5 <= valor <= 120:
            raise serializers.ValidationError("El intervalo debe estar entre 5 y 120 segundos.")
        return valor

    def _leer_usuarios(self, valor, clave):
        """Convierte una lista de nums (o un num suelto en el campo legado) en usuarios."""
        if valor is None:
            return []
        if clave == "operador":
            valores = [] if valor == "" else [valor]
        else:
            if not isinstance(valor, (list, tuple)):
                raise serializers.ValidationError(
                    {clave: ["Envía una lista de números de usuario."]}
                )
            valores = list(valor)
        vistos = []
        for elemento in valores:
            if isinstance(elemento, bool):
                raise serializers.ValidationError({clave: ["Envía números de usuario válidos."]})
            if isinstance(elemento, str) and elemento.isdigit():
                elemento = int(elemento)
            if not isinstance(elemento, int):
                raise serializers.ValidationError({clave: ["Envía números de usuario válidos."]})
            if elemento not in vistos:
                vistos.append(elemento)
        usuarios = {u.pk: u for u in Usuario.objects.filter(pk__in=vistos)}
        if len(usuarios) != len(vistos):
            raise serializers.ValidationError({clave: ["Algún usuario no existe."]})
        return [usuarios[pk] for pk in vistos]

    def validate(self, datos):
        actor = self.context["request"].user
        # El nombre solo lo cambia el administrador. Va antes que la regla del supervisor para
        # que un SUPER que lo intente reciba el motivo real y no el del intervalo.
        if "nombre" in datos and actor.rol_id != roles.ADMIN:
            raise serializers.ValidationError(
                {"nombre": "Solo el administrador puede cambiar el nombre del dispositivo."}
            )
        area = datos.get("area") or (self.instance.area if self.instance else None)
        if actor.rol_id == roles.SUPERVISOR:
            if self.instance is None:
                raise PermissionDenied("Un supervisor no puede crear dispositivos.")
            # El supervisor solo ajusta el intervalo y los encargados de los equipos de su área.
            if "area" in datos:
                if datos["area"].pk != self.instance.area_id:
                    raise PermissionDenied("El supervisor no puede mover dispositivos de área.")
                datos.pop("area")
            prohibidos = set(datos) - {"intervalo_muestreo_seg"}
            if prohibidos:
                raise serializers.ValidationError(
                    "Un supervisor solo puede modificar el intervalo de muestreo y los encargados."
                )

        self._encargados_solicitados = None
        inicial = getattr(self, "initial_data", {}) or {}
        tiene_encargados = "encargados" in inicial
        tiene_operador = "operador" in inicial
        if tiene_encargados and tiene_operador:
            raise serializers.ValidationError(
                {"encargados": ["Envía encargados u operador, no ambos campos."]}
            )
        if tiene_encargados or tiene_operador:
            clave = "encargados" if tiene_encargados else "operador"
            valor = inicial.get(clave)
            usuarios = self._leer_usuarios(valor, clave)
            # Un PATCH legado con operador null quita a todos los encargados.
            if clave == "operador" and valor is None:
                usuarios = []
            organizacion_id = area.organizacion_id if area is not None else actor.organizacion_id
            for usuario in usuarios:
                error = error_de_encargado(usuario, area, organizacion_id)
                if error:
                    raise serializers.ValidationError({clave: [error]})
            self._encargados_solicitados = [u.pk for u in usuarios]
        return datos

    @transaction.atomic
    def create(self, datos):
        dispositivo = super().create(datos)
        if self._encargados_solicitados is not None:
            por_num = {
                u.pk: u for u in Usuario.objects.filter(pk__in=self._encargados_solicitados)
            }
            guardar_encargados(
                dispositivo,
                [por_num[pk] for pk in self._encargados_solicitados],
            )
        return dispositivo

    @transaction.atomic
    def update(self, instancia, datos):
        dispositivo = super().update(instancia, datos)
        if self._encargados_solicitados is not None:
            usuarios = list(Usuario.objects.filter(pk__in=self._encargados_solicitados))
            por_num = {u.pk: u for u in usuarios}
            guardar_encargados(
                dispositivo,
                [por_num[pk] for pk in self._encargados_solicitados],
            )
        return dispositivo


class LoteDispositivosSerializer(serializers.Serializer):
    """Entrada de ``POST /dispositivos/lote/``: una acción sobre varios dispositivos."""

    MOVER_AREA = "mover_area"
    ENCARGADOS = "encargados"
    AGREGAR = "agregar"
    REEMPLAZAR = "reemplazar"

    accion = serializers.ChoiceField(choices=[MOVER_AREA, ENCARGADOS])
    dispositivos = ListaDeNumeros()
    area = serializers.PrimaryKeyRelatedField(queryset=Area.objects.none(), required=False)
    encargados = ListaDeNumeros(required=False)
    modo = serializers.ChoiceField(choices=[AGREGAR, REEMPLAZAR], default=AGREGAR)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["area"].queryset = areas_visibles(self.context["request"].user)

    def validate(self, datos):
        campo = "area" if datos["accion"] == self.MOVER_AREA else "encargados"
        if campo not in datos:
            raise serializers.ValidationError({campo: ["Este campo es requerido."]})
        return datos
