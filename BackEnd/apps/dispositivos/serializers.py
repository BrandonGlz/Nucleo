from django.utils import timezone
from rest_framework import serializers

from apps.dispositivos import firmware
from apps.dispositivos.models import HORAS_VIDA_SENSOR, Dispositivo, Sensor
from apps.usuarios.fotos import url_foto
from common import roles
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


class DispositivoSerializer(ValoresPorDefectoDeBaseMixin, serializers.ModelSerializer):
    sensores = SensorSerializer(many=True, read_only=True)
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
            "operador_nombre",
            "operador_foto",
        ]

    def get_configuracion_pendiente(self, dispositivo):
        reportado = dispositivo.intervalo_reportado_seg
        return reportado is not None and reportado != dispositivo.intervalo_muestreo_seg

    def get_operador_nombre(self, dispositivo):
        return dispositivo.operador.get_full_name() if dispositivo.operador_id else ""

    def get_operador_foto(self, dispositivo):
        # La foto viaja con el dispositivo: el detalle no debe pedir /usuarios/ solo por el avatar
        # (ANALISTA y OPER no pueden listar usuarios y recibían 403).
        return url_foto(dispositivo.operador) if dispositivo.operador_id else None

    def get_version_firmware_publicada(self, dispositivo):
        # Se lee una vez por respuesta (es un archivo), no una por dispositivo de la lista.
        cache = self.root.__dict__.setdefault("_version_publicada", [])
        if not cache:
            cache.append(firmware.version_actual())
        return cache[0]

    def validate_area(self, area):
        if not areas_visibles(self.context["request"].user).filter(pk=area.pk).exists():
            raise serializers.ValidationError("El área no existe o no está a su alcance.")
        return area

    def validate_intervalo_muestreo_seg(self, valor):
        if not 5 <= valor <= 120:
            raise serializers.ValidationError("El intervalo debe estar entre 5 y 120 segundos.")
        return valor

    def validate(self, datos):
        actor = self.context["request"].user
        # El nombre solo lo cambia el administrador. Va antes que la regla del supervisor para
        # que un SUPER que lo intente reciba el motivo real y no el del intervalo.
        if "nombre" in datos and actor.rol_id != roles.ADMIN:
            raise serializers.ValidationError(
                {"nombre": "Solo el administrador puede cambiar el nombre del dispositivo."}
            )
        if actor.rol_id == roles.SUPERVISOR:
            # El supervisor solo ajusta el intervalo de muestreo.
            prohibidos = set(datos) - {"intervalo_muestreo_seg"}
            if self.instance is None or prohibidos:
                raise serializers.ValidationError(
                    "Un supervisor solo puede modificar el intervalo de muestreo."
                )
        operador = datos.get("operador")
        area = datos.get("area") or (self.instance.area if self.instance else None)
        if operador is not None:
            if operador.rol_id != roles.OPERADOR:
                raise serializers.ValidationError({"operador": "El usuario no es un operador."})
            if operador.estado_usuario_id != roles.USUARIO_ACTIVO:
                raise serializers.ValidationError({"operador": "El operador no está activo."})
            if operador.organizacion_id != actor.organizacion_id or (
                area and operador.area_id != area.pk
            ):
                raise serializers.ValidationError({"operador": "El operador no pertenece al área."})
        return datos
