from datetime import timedelta
from io import StringIO
from unittest import mock

from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.test import override_settings
from django.utils import timezone

from apps.avisos.models import Aviso
from apps.dispositivos.models import AvisoVidaSensor, Dispositivo, DispositivoEncargado, Sensor
from apps.dispositivos.services import marcar_sin_conexion, revisar_vida_sensores
from apps.mediciones.models import Lectura
from apps.organizaciones.models import TipoArea
from apps.umbrales.models import RangoTipoArea, Umbral
from common import roles
from common.testing import Escenario, PruebaBase, cliente_de


class RestriccionesTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()

    def test_intervalo_de_muestreo_entre_5_y_120(self):
        for invalido in (4, 121):
            with self.assertRaises(IntegrityError), transaction.atomic():
                Dispositivo.objects.filter(pk=self.e.dispositivo.pk).update(
                    intervalo_muestreo_seg=invalido
                )

    def test_bateria_entre_0_y_100(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Dispositivo.objects.filter(pk=self.e.dispositivo.pk).update(nivel_bateria=101)

    def test_codigo_mqtt_unico(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Dispositivo.objects.create(
                area=self.e.area,
                nombre="Copia",
                codigo_mqtt=self.e.dispositivo.codigo_mqtt,
                registrado_por=self.e.admin,
            )

    def test_valores_por_defecto_de_la_base(self):
        self.e.dispositivo.refresh_from_db()
        self.assertEqual(self.e.dispositivo.intervalo_muestreo_seg, 60)
        self.assertIsNotNone(self.e.dispositivo.fecha_alta)


class AccesoADispositivosTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.otro = Escenario("b")

    def ids(self, usuario):
        r = cliente_de(usuario).get("/api/v1/dispositivos/")
        self.assertEqual(r.status_code, 200)
        return {d["num"] for d in r.json()["results"]}

    def test_aislamiento_por_organizacion(self):
        self.assertEqual(self.ids(self.e.admin), {self.e.dispositivo.pk})
        self.assertEqual(self.ids(self.otro.admin), {self.otro.dispositivo.pk})
        r = cliente_de(self.e.admin).get(f"/api/v1/dispositivos/{self.otro.dispositivo.pk}/")
        self.assertEqual(r.status_code, 404)

    def test_operador_solo_ve_su_dispositivo(self):
        otro_operador = self.e.usuario(roles.OPERADOR, "oper2")
        self.assertEqual(self.ids(self.e.operador), {self.e.dispositivo.pk})
        self.assertEqual(self.ids(otro_operador), set())

    def test_el_detalle_trae_el_nombre_y_la_foto_del_operador(self):
        url = f"/api/v1/dispositivos/{self.e.dispositivo.pk}/"
        # El nombre ya viaja en el dispositivo: ANALISTA y OPER no necesitan listar usuarios.
        for usuario in (self.e.analista, self.e.operador):
            r = cliente_de(usuario).get(url)
            self.assertEqual(r.status_code, 200, r.content)
            self.assertEqual(r.json()["operador_nombre"], self.e.operador.get_full_name())
            self.assertIsNone(r.json()["operador_foto"])
        self.e.operador.foto = "fotos/0123456789abcdef0123456789abcdef.webp"
        self.e.operador.save(update_fields=["foto"])
        r = cliente_de(self.e.analista).get(url)
        self.assertEqual(
            r.json()["operador_foto"], "/api/v1/fotos/0123456789abcdef0123456789abcdef.webp"
        )

    def test_solo_el_administrador_da_de_alta_dispositivos(self):
        datos = {"area": self.e.area.pk, "nombre": "Nuevo", "codigo_mqtt": "NUC-NEW"}
        self.assertEqual(
            cliente_de(self.e.supervisor).post("/api/v1/dispositivos/", datos).status_code, 403
        )
        r = cliente_de(self.e.admin).post("/api/v1/dispositivos/", datos)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["registrado_por"], self.e.admin.pk)

    def test_supervisor_solo_ajusta_el_intervalo(self):
        cliente = cliente_de(self.e.supervisor)
        url = f"/api/v1/dispositivos/{self.e.dispositivo.pk}/"
        self.assertEqual(cliente.patch(url, {"nombre": "Otro"}).status_code, 400)
        r = cliente.patch(url, {"intervalo_muestreo_seg": 60})
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(cliente.patch(url, {"intervalo_muestreo_seg": 200}).status_code, 400)

    def test_la_baja_conserva_el_dispositivo(self):
        r = cliente_de(self.e.admin).delete(f"/api/v1/dispositivos/{self.e.dispositivo.pk}/")
        self.assertEqual(r.status_code, 204)
        self.e.dispositivo.refresh_from_db()
        self.assertEqual(self.e.dispositivo.estado_dispositivo_id, roles.DISPOSITIVO_BAJA)

    def test_solo_el_administrador_renombra(self):
        url = f"/api/v1/dispositivos/{self.e.dispositivo.pk}/"
        r = cliente_de(self.e.supervisor).patch(url, {"nombre": "Otro"}, format="json")
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("Solo el administrador", r.json()["nombre"][0])
        r = cliente_de(self.e.admin).patch(url, {"nombre": "Nodo renombrado"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["nombre"], "Nodo renombrado")
        self.e.dispositivo.refresh_from_db()
        self.assertEqual(self.e.dispositivo.nombre, "Nodo renombrado")
        # El nombre vacío lo rechaza el campo del modelo.
        self.assertEqual(
            cliente_de(self.e.admin).patch(url, {"nombre": ""}, format="json").status_code,
            400,
        )


class UltimasLecturasAlcanceTests(PruebaBase):
    """El endpoint agregado devuelve solo los equipos del alcance con su última lectura."""

    def setUp(self):
        self.e = Escenario()
        self.otro = Escenario("b")
        self.segundo = Dispositivo.objects.create(
            area=self.e.otra_area,
            nombre="Nodo segundo",
            codigo_mqtt="NUC-SEGUNDO",
            registrado_por=self.e.admin,
        )
        self.sensor_segundo = Sensor.objects.create(dispositivo=self.segundo, modelo="DHT22")
        ahora = timezone.now()
        for sensor, variable, valor in (
            (self.e.dht22, "TEMP", 21),
            (self.e.dht22, "HUM", 40),
            (self.e.ccs811, "AIRE", 500),
            (self.sensor_segundo, "TEMP", 22),
            (self.otro.dht22, "TEMP", 23),
        ):
            Lectura.objects.create(
                sensor_num=sensor.pk,
                variable_codigo=variable,
                valor=valor,
                fecha_hora=ahora,
            )

    def consultar(self, usuario, **params):
        r = cliente_de(usuario).get("/api/v1/dispositivos/ultimas-lecturas/", params)
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def dispositivos(self, usuario, **params):
        return {fila["dispositivo"] for fila in self.consultar(usuario, **params)}

    def test_alcance_por_rol(self):
        self.assertEqual(
            self.dispositivos(self.e.admin), {self.e.dispositivo.pk, self.segundo.pk}
        )
        self.assertEqual(self.dispositivos(self.e.supervisor), {self.e.dispositivo.pk})
        self.assertEqual(self.dispositivos(self.e.analista), {self.e.dispositivo.pk})
        self.assertEqual(self.dispositivos(self.e.operador), {self.e.dispositivo.pk})
        self.assertEqual(self.dispositivos(self.otro.admin), {self.otro.dispositivo.pk})

    def test_filtro_por_dispositivo_y_otro_alcance(self):
        filas = self.consultar(self.e.admin, dispositivo=self.segundo.pk)
        self.assertEqual({fila["dispositivo"] for fila in filas}, {self.segundo.pk})
        self.assertEqual(self.consultar(self.e.supervisor, dispositivo=self.segundo.pk), [])
        self.assertEqual(self.consultar(self.e.admin, dispositivo="no-es-numero"), [])

    def test_devuelve_la_ultima_estabilizada(self):
        ahora = timezone.now()
        Lectura.objects.create(
            sensor_num=self.e.dht22.pk,
            variable_codigo="TEMP",
            valor=19,
            fecha_hora=ahora - timedelta(hours=1),
        )
        Lectura.objects.create(
            sensor_num=self.e.dht22.pk,
            variable_codigo="TEMP",
            valor=24,
            fecha_hora=ahora + timedelta(minutes=1),
            estabilizada=False,
        )
        filas = [
            fila
            for fila in self.consultar(self.e.operador)
            if fila["variable"] == "TEMP"
        ]
        self.assertEqual(len(filas), 1)
        self.assertEqual(filas[0]["dispositivo"], self.e.dispositivo.pk)
        self.assertEqual(float(filas[0]["valor"]), 21.0)
        self.assertEqual(filas[0]["sensor_modelo"], "DHT22")

    def test_ignora_lecturas_de_mas_de_siete_dias(self):
        ahora = timezone.now()
        tercero = Dispositivo.objects.create(
            area=self.e.otra_area,
            nombre="Nodo antiguo",
            codigo_mqtt="NUC-ANTIGUO",
            registrado_por=self.e.admin,
        )
        sensor = Sensor.objects.create(dispositivo=tercero, modelo="DHT22")
        Lectura.objects.create(
            sensor_num=sensor.pk,
            variable_codigo="TEMP",
            valor=18,
            fecha_hora=ahora - timedelta(days=8),
        )
        self.assertNotIn(tercero.pk, self.dispositivos(self.e.admin))
        Lectura.objects.create(
            sensor_num=sensor.pk,
            variable_codigo="TEMP",
            valor=19,
            fecha_hora=ahora - timedelta(days=6),
        )
        self.assertIn(tercero.pk, self.dispositivos(self.e.admin))

    def test_la_consulta_agregada_no_crece_con_mas_equipos(self):
        cliente = cliente_de(self.e.admin)
        url = "/api/v1/dispositivos/ultimas-lecturas/"
        # La primera petición estrena la sesión (y sus catálogos); se calienta fuera de la medida.
        self.assertEqual(cliente.get(url).status_code, 200)
        with self.assertNumQueries(4):
            self.assertEqual(cliente.get(url).status_code, 200)
        ahora = timezone.now()
        for i in range(5):
            equipo = Dispositivo.objects.create(
                area=self.e.otra_area,
                nombre=f"Nodo {i}",
                codigo_mqtt=f"NUC-AGREGADO-{i}",
                registrado_por=self.e.admin,
            )
            sensor = Sensor.objects.create(dispositivo=equipo, modelo="DHT22")
            Lectura.objects.create(
                sensor_num=sensor.pk,
                variable_codigo="TEMP",
                valor=20 + i,
                fecha_hora=ahora,
            )
        with self.assertNumQueries(4):
            self.assertEqual(cliente.get(url).status_code, 200)


class SinConexionTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()

    def configurar(self, segundos_sin_datos, estado=roles.DISPOSITIVO_EN_LINEA):
        Dispositivo.objects.filter(pk=self.e.dispositivo.pk).update(
            estado_dispositivo_id=estado,
            ultima_conexion=timezone.now() - timedelta(seconds=segundos_sin_datos),
        )

    def test_marca_el_dispositivo_que_dejo_de_enviar(self):
        self.configurar(200)  # intervalo 30 s x factor 3 = 90 s
        self.assertEqual(len(marcar_sin_conexion()), 1)
        self.e.dispositivo.refresh_from_db()
        self.assertEqual(self.e.dispositivo.estado_dispositivo_id, roles.DISPOSITIVO_SIN_CONEXION)

    def test_no_marca_al_que_envio_hace_poco(self):
        self.configurar(20)
        self.assertEqual(marcar_sin_conexion(), [])

    def test_respeta_mantenimiento(self):
        self.configurar(500, estado=roles.DISPOSITIVO_MANTENIMIENTO)
        self.assertEqual(marcar_sin_conexion(), [])

    def test_usa_el_intervalo_que_informa_el_esp_si_es_mas_largo(self):
        # Plataforma 30 s (límite 90 s), pero el ESP mide cada 60 s: no le llegó la configuración.
        Dispositivo.objects.filter(pk=self.e.dispositivo.pk).update(intervalo_reportado_seg=60)
        self.configurar(120)
        self.assertEqual(marcar_sin_conexion(), [])
        self.configurar(200)
        self.assertEqual(len(marcar_sin_conexion()), 1)

    def test_un_intervalo_informado_mas_corto_no_acorta_el_limite(self):
        Dispositivo.objects.filter(pk=self.e.dispositivo.pk).update(intervalo_reportado_seg=5)
        self.configurar(60)
        self.assertEqual(marcar_sin_conexion(), [])


class ConfiguracionRetenidaTests(PruebaBase):
    """La configuración sale por la cola que publica escuchar_mqtt, nunca por otra conexión."""

    def setUp(self):
        from apps.reportes import puente

        self.e = Escenario()
        self.cola = puente._Memoria()
        parche = mock.patch.object(puente, "_cola", self.cola)
        parche.start()
        self.addCleanup(parche.stop)

    def test_la_api_deja_la_configuracion_retenida_en_la_cola(self):
        from apps.mediciones.mqtt import publicar_configuracion

        publicar_configuracion(self.e.dispositivo)
        topico, carga, retener = self.cola.siguiente_salida(1)
        self.assertEqual(topico, f"nucleo/devices/{self.e.dispositivo.codigo_mqtt}/config")
        self.assertTrue(retener)
        self.assertEqual(carga["intervalo_muestreo_seg"], self.e.dispositivo.intervalo_muestreo_seg)
        self.assertEqual(carga["nombre"], self.e.dispositivo.nombre)

    @override_settings(MQTT_PUBLICAR_CONFIG=True)
    def test_cambiar_el_intervalo_publica_la_configuracion(self):
        url = f"/api/v1/dispositivos/{self.e.dispositivo.pk}/"
        with self.captureOnCommitCallbacks(execute=True):
            r = cliente_de(self.e.admin).patch(url, {"intervalo_muestreo_seg": 90}, format="json")
        self.assertEqual(r.status_code, 200)
        _, carga, retener = self.cola.siguiente_salida(1)
        self.assertEqual(carga["intervalo_muestreo_seg"], 90)
        self.assertTrue(retener)

    def test_al_conectarse_escuchar_mqtt_reenvia_todas_menos_las_de_baja(self):
        from apps.mediciones.mqtt import publicar_todas_las_configuraciones

        otro = Dispositivo.objects.create(
            area=self.e.dispositivo.area,
            registrado_por=self.e.admin,
            nombre="De baja",
            codigo_mqtt="NC-BAJA",
            estado_dispositivo_id=roles.DISPOSITIVO_BAJA,
        )
        cliente = mock.Mock()
        total = publicar_todas_las_configuraciones(cliente)
        topicos = [c.args[0] for c in cliente.publish.call_args_list]
        self.assertIn(f"nucleo/devices/{self.e.dispositivo.codigo_mqtt}/config", topicos)
        self.assertNotIn(f"nucleo/devices/{otro.codigo_mqtt}/config", topicos)
        self.assertEqual(total, len(topicos))
        self.assertTrue(all(c.kwargs["retain"] for c in cliente.publish.call_args_list))

    def test_la_respuesta_avisa_si_la_configuracion_esta_pendiente(self):
        Dispositivo.objects.filter(pk=self.e.dispositivo.pk).update(intervalo_reportado_seg=120)
        r = cliente_de(self.e.admin).get(f"/api/v1/dispositivos/{self.e.dispositivo.pk}/")
        self.assertTrue(r.json()["configuracion_pendiente"])
        self.assertEqual(r.json()["intervalo_reportado_seg"], 120)


class CambioDeAreaTests(PruebaBase):
    def test_mover_de_area_quita_al_operador_de_otra_area(self):
        e = Escenario()
        r = cliente_de(e.admin).patch(
            f"/api/v1/dispositivos/{e.dispositivo.pk}/", {"area": e.otra_area.pk}, format="json"
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIsNone(r.json()["operador"])

    def test_page_size_pide_mas_registros(self):
        e = Escenario()
        for i in range(3):
            e.usuario("OPER", f"extra-{i}")
        r = cliente_de(e.admin).get("/api/v1/usuarios/", {"page_size": 2})
        self.assertEqual(len(r.json()["results"]), 2)
        self.assertIsNotNone(r.json()["next"])


class AsignacionDeOperadorTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.url = f"/api/v1/dispositivos/{self.e.dispositivo.pk}/"
        self.admin = cliente_de(self.e.admin)

    def test_expone_puente_ia_y_no_deja_cambiarlo(self):
        self.assertFalse(self.admin.get(self.url).json()["puente_ia"])
        self.e.dispositivo.puente_ia = True
        self.e.dispositivo.save(update_fields=["puente_ia"])
        self.assertTrue(self.admin.get(self.url).json()["puente_ia"])

        r = self.admin.patch(self.url, {"puente_ia": False}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()["puente_ia"])
        self.assertEqual(r.json()["operador_nombre"], self.e.operador.get_full_name())

    def test_el_admin_asigna_y_quita_un_operador_del_area(self):
        otro = self.e.usuario(roles.OPERADOR, "oper2")
        r = self.admin.patch(self.url, {"operador": otro.pk}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["operador"], otro.pk)

        r = self.admin.patch(self.url, {"operador": None}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIsNone(r.json()["operador"])

    def test_rechaza_un_operador_de_otra_area(self):
        ajeno = self.e.usuario(roles.OPERADOR, "ajeno", area=self.e.otra_area)
        r = self.admin.patch(self.url, {"operador": ajeno.pk}, format="json")
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("operador", r.json())

    def test_rechaza_un_operador_inactivo(self):
        inactivo = self.e.usuario(roles.OPERADOR, "inactivo")
        inactivo.estado_usuario_id = roles.USUARIO_INACTIVO
        inactivo.save(update_fields=["estado_usuario"])
        r = self.admin.patch(self.url, {"operador": inactivo.pk}, format="json")
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("operador", r.json())

    def test_el_supervisor_no_cambia_area_pero_si_encargados_de_su_area(self):
        supervisor = cliente_de(self.e.supervisor)
        r = supervisor.patch(self.url, {"area": self.e.otra_area.pk}, format="json")
        self.assertEqual(r.status_code, 403, r.content)
        self.e.dispositivo.refresh_from_db()
        self.assertEqual(self.e.dispositivo.area, self.e.area)
        r = supervisor.patch(self.url, {"operador": self.e.operador.pk}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["operador"], self.e.operador.pk)


class FirmwareOTATests(PruebaBase):
    """Publicación del firmware y su descarga por el ESP con la clave del puente."""

    def setUp(self):
        import tempfile
        from pathlib import Path

        self.e = Escenario()
        self.codigo = self.e.dispositivo.codigo_mqtt
        self.dir = Path(tempfile.mkdtemp())
        self.origen = self.dir / "origen"
        (self.origen / "nucleo").mkdir(parents=True)
        (self.origen / "config.py").write_text('FIRMWARE_VERSION = "1.2.0"\n')
        (self.origen / "main.py").write_text("print('hola')\n")
        (self.origen / "nucleo" / "aplicacion.py").write_text("x = 1\n")
        (self.origen / "secrets.py").write_text("CLAVE = 'no'\n")
        (self.origen / "boot.py").write_text("import gc\n")
        self.ajustes = self.settings(
            NUCLEO_FIRMWARE_DIR=str(self.dir / "publicado"),
            NUCLEO_FIRMWARE_DISPOSITIVOS=[self.codigo],
            IA_PUENTE_CLAVE="k",
        )
        self.ajustes.enable()
        self.addCleanup(self.ajustes.disable)

    def _get(self, url, clave="k", **params):
        from rest_framework.test import APIClient

        return APIClient().get(
            url, {"dispositivo": self.codigo, **params}, HTTP_X_PUENTE_CLAVE=clave
        )

    def test_publica_sin_secretos_y_firma_el_manifiesto(self):
        import hashlib
        import hmac

        from apps.dispositivos import firmware

        manifiesto = firmware.publicar(self.origen)
        rutas = [a["ruta"] for a in manifiesto["archivos"]]
        self.assertEqual(rutas, ["main.py", "config.py", "nucleo/aplicacion.py"])
        r = self._get("/api/v1/puente/firmware/", version="1.0.0")
        self.assertEqual(r.status_code, 200)
        datos = r.json()
        esperado = hmac.new(
            b"k", firmware.canonico("1.2.0", datos["archivos"]), hashlib.sha256
        ).hexdigest()
        self.assertEqual(datos["firma"], esperado)
        # Con la misma versión no hay nada que hacer.
        self.assertEqual(self._get("/api/v1/puente/firmware/", version="1.2.0").status_code, 204)

    def test_descarga_archivos_y_bloquea_rutas_ajenas(self):
        from apps.dispositivos import firmware

        firmware.publicar(self.origen)
        r = self._get("/api/v1/puente/firmware/archivo/", version="1.2.0", ruta="main.py")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(b"".join(r.streaming_content), b"print('hola')\n")
        for ruta in ("secrets.py", "../config.py", "boot.py", "manifiesto.json"):
            r = self._get("/api/v1/puente/firmware/archivo/", version="1.2.0", ruta=ruta)
            self.assertEqual(r.status_code, 404, ruta)
        self.assertEqual(self._get("/api/v1/puente/firmware/", clave="mala").status_code, 403)

    def test_solo_los_dispositivos_autorizados_y_version_inmutable(self):
        from apps.dispositivos import firmware

        firmware.publicar(self.origen)
        with self.settings(NUCLEO_FIRMWARE_DISPOSITIVOS=[]):
            self.assertEqual(self._get("/api/v1/puente/firmware/").status_code, 204)
        (self.origen / "main.py").write_text("print('otro')\n")
        with self.assertRaises(firmware.FirmwareError):
            firmware.publicar(self.origen)

    def test_guarda_la_version_que_informa_y_la_compara_con_la_publicada(self):
        from apps.dispositivos import firmware

        url = f"/api/v1/dispositivos/{self.e.dispositivo.pk}/"
        # Sin firmware publicado: el detalle no tiene contra qué comparar.
        detalle = cliente_de(self.e.admin).get(url).json()
        self.assertIsNone(detalle["version_firmware"])
        self.assertIsNone(detalle["version_firmware_publicada"])

        firmware.publicar(self.origen)
        # Aunque no le toque la actualización, la versión que trae queda registrada.
        with self.settings(NUCLEO_FIRMWARE_DISPOSITIVOS=[]):
            r = self._get("/api/v1/puente/firmware/", version="1.1.3")
            self.assertEqual(r.status_code, 204)
        datos = cliente_de(self.e.admin).get(url).json()
        self.assertEqual(datos["version_firmware"], "1.1.3")
        self.assertIsNotNone(datos["version_reportada_en"])
        self.assertEqual(datos["version_firmware_publicada"], "1.2.0")

        # Una versión con caracteres raros no se guarda; la última válida se conserva.
        self._get("/api/v1/puente/firmware/", version="1.2.0; rm -rf")
        self.e.dispositivo.refresh_from_db()
        self.assertEqual(self.e.dispositivo.version_firmware, "1.1.3")

        # Solo lectura desde la API de la organización.
        r = cliente_de(self.e.admin).patch(url, {"version_firmware": "9.9.9"})
        self.assertEqual(r.status_code, 200)
        self.e.dispositivo.refresh_from_db()
        self.assertEqual(self.e.dispositivo.version_firmware, "1.1.3")


class AcondicionamientoTests(PruebaBase):
    """Registro del acondicionamiento de 48 horas del CCS811 (SRS 3.2.1)."""

    def setUp(self):
        self.e = Escenario()
        self.url = f"/api/v1/sensores/{self.e.ccs811.pk}/"
        self.hoy = timezone.localdate()

    def registrar(self, usuario, inicio, fin):
        return cliente_de(usuario).patch(
            self.url,
            {
                "inicio_acondicionamiento": inicio.isoformat(),
                "fecha_acondicionamiento": fin.isoformat(),
            },
        )

    def test_supervisor_registra_inicio_y_fin(self):
        inicio, fin = self.hoy - timedelta(days=5), self.hoy - timedelta(days=3)
        r = self.registrar(self.e.supervisor, inicio, fin)
        self.assertEqual(r.status_code, 200, r.content)
        self.e.ccs811.refresh_from_db()
        self.assertEqual(self.e.ccs811.inicio_acondicionamiento, inicio)
        self.assertEqual(self.e.ccs811.fecha_acondicionamiento, fin)

    def test_rechaza_menos_de_48_horas(self):
        r = self.registrar(self.e.admin, self.hoy - timedelta(days=1), self.hoy)
        self.assertEqual(r.status_code, 400)
        self.assertIn("fecha_acondicionamiento", r.json())

    def test_rechaza_fechas_futuras(self):
        r = self.registrar(self.e.admin, self.hoy - timedelta(days=1), self.hoy + timedelta(days=1))
        self.assertEqual(r.status_code, 400)

    def test_operador_y_analista_no_lo_registran(self):
        inicio, fin = self.hoy - timedelta(days=5), self.hoy - timedelta(days=3)
        self.assertEqual(self.registrar(self.e.operador, inicio, fin).status_code, 403)
        self.assertEqual(self.registrar(self.e.analista, inicio, fin).status_code, 403)

    def test_solo_el_fin_sigue_funcionando(self):
        datos = {"fecha_acondicionamiento": self.hoy.isoformat()}
        r = cliente_de(self.e.admin).patch(self.url, datos)
        self.assertEqual(r.status_code, 200, r.content)


class PuestaEnServicioTests(PruebaBase):
    """Puesta en servicio del sensor y comienzo de las 20 000 h (SRS 3.3.5)."""

    def setUp(self):
        self.e = Escenario()
        self.url = f"/api/v1/sensores/{self.e.ccs811.pk}/"
        self.hoy = timezone.localdate()

    def registrar(self, usuario, fecha):
        return cliente_de(usuario).patch(
            self.url, {"fecha_puesta_servicio": fecha.isoformat()}
        )

    def test_admin_y_supervisor_registran_la_fecha(self):
        fecha = self.hoy - timedelta(days=100)
        for usuario in (self.e.admin, self.e.supervisor):
            r = self.registrar(usuario, fecha)
            self.assertEqual(r.status_code, 200, r.content)
            self.assertEqual(r.json()["fecha_puesta_servicio"], fecha.isoformat())
            self.assertEqual(r.json()["horas_servicio"], 2400)
            self.assertEqual(r.json()["horas_vida_util"], 20_000)

    def test_sin_fecha_las_horas_van_vacias(self):
        r = cliente_de(self.e.admin).get(self.url)
        self.assertIsNone(r.json()["fecha_puesta_servicio"])
        self.assertIsNone(r.json()["horas_servicio"])

    def test_rechaza_fechas_futuras(self):
        r = self.registrar(self.e.admin, self.hoy + timedelta(days=1))
        self.assertEqual(r.status_code, 400)
        self.assertIn("fecha_puesta_servicio", r.json())

    def test_operador_y_analista_no_la_registran(self):
        fecha = self.hoy - timedelta(days=10)
        self.assertEqual(self.registrar(self.e.operador, fecha).status_code, 403)
        self.assertEqual(self.registrar(self.e.analista, fecha).status_code, 403)

    def test_registrar_el_cambio_reinicia_la_cuenta(self):
        Sensor.objects.filter(pk=self.e.ccs811.pk).update(
            fecha_puesta_servicio=self.hoy - timedelta(days=900)
        )
        revisar_vida_sensores(hoy=self.hoy)
        self.assertEqual(AvisoVidaSensor.objects.count(), 1)
        r = self.registrar(self.e.admin, self.hoy)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["horas_servicio"], 0)
        # La cuenta nueva no avisa hasta dentro de 803 días.
        self.assertEqual(revisar_vida_sensores(hoy=self.hoy), [])
        self.assertEqual(revisar_vida_sensores(hoy=self.hoy + timedelta(days=802)), [])
        self.assertEqual(len(revisar_vida_sensores(hoy=self.hoy + timedelta(days=803))), 2)


class AvisosVidaSensorTests(PruebaBase):
    """Avisos del cambio preventivo: destinatarios, 30 días antes, 20 000 h y no repetir."""

    def setUp(self):
        self.e = Escenario()
        self.otro = Escenario("b")
        self.otro_admin = self.e.usuario(roles.ADMIN, "admin-2", area=None)
        self.super_otra_area = self.e.usuario(
            roles.SUPERVISOR, "super-2", area=self.e.otra_area
        )
        self.sensor = self.e.ccs811

    def fecha(self, dias):
        return timezone.localdate() - timedelta(days=dias)

    def poner_en_servicio(self, dias):
        Sensor.objects.filter(pk=self.sensor.pk).update(
            fecha_puesta_servicio=self.fecha(dias)
        )
        self.sensor.refresh_from_db()

    def avisos(self, usuario):
        return list(
            Aviso.objects.filter(usuario=usuario, tipo=Aviso.Tipo.DISPOSITIVO).order_by("num")
        )

    def test_avisa_30_dias_antes_a_admin_y_supervisores_del_area(self):
        self.poner_en_servicio(803)
        creados = revisar_vida_sensores(hoy=timezone.localdate())
        self.assertEqual(
            {a.usuario_id for a in creados},
            {self.e.admin.pk, self.otro_admin.pk, self.e.supervisor.pk},
        )
        aviso = self.avisos(self.e.admin)[0]
        self.assertEqual(aviso.nivel, Aviso.Nivel.ADVERTENCIA)
        self.assertIn("cumple 20 000 h", aviso.titulo)
        self.assertIn("faltan 30 días", aviso.detalle)
        self.assertEqual(aviso.ruta, f"/dispositivos/{self.e.dispositivo.pk}")
        # El operador y el analista no reciben este aviso; otra área y otra organización tampoco.
        for usuario in (self.e.operador, self.e.analista, self.super_otra_area):
            self.assertEqual(self.avisos(usuario), [])
        for usuario in (self.otro.admin, self.otro.supervisor):
            self.assertEqual(self.avisos(usuario), [])

    def test_avisa_al_llegar_a_las_20_000_h(self):
        self.poner_en_servicio(833)
        revisar_vida_sensores(hoy=timezone.localdate())
        aviso = self.avisos(self.e.admin)[0]
        self.assertEqual(aviso.nivel, Aviso.Nivel.PELIGRO)
        self.assertIn("ya cumplió 20 000 h de uso: cámbialo", aviso.titulo)
        self.assertIn("20 000 h", aviso.titulo)

    def test_no_avisa_antes_de_los_30_dias(self):
        self.poner_en_servicio(802)
        self.assertEqual(revisar_vida_sensores(hoy=timezone.localdate()), [])
        self.assertEqual(AvisoVidaSensor.objects.count(), 0)

    def test_no_repite_el_aviso_en_cada_revision(self):
        self.poner_en_servicio(810)
        self.assertEqual(len(revisar_vida_sensores(hoy=timezone.localdate())), 3)
        self.assertEqual(revisar_vida_sensores(hoy=timezone.localdate()), [])
        self.assertEqual(AvisoVidaSensor.objects.count(), 1)
        self.assertEqual(len(self.avisos(self.e.admin)), 1)
        # Al llegar a las 20 000 h sí hay otro aviso (es distinto del de 30 días antes).
        en_el_limite = timezone.localdate() + timedelta(days=23)
        self.assertEqual(len(revisar_vida_sensores(hoy=en_el_limite)), 3)
        self.assertEqual(AvisoVidaSensor.objects.count(), 2)
        self.assertEqual(len(self.avisos(self.e.admin)), 2)

    def test_al_reiniciar_la_cuenta_se_vuelve_a_avisar(self):
        self.poner_en_servicio(833)
        revisar_vida_sensores(hoy=timezone.localdate())
        r = cliente_de(self.e.admin).patch(
            f"/api/v1/sensores/{self.sensor.pk}/",
            {"fecha_puesta_servicio": timezone.localdate().isoformat()},
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.sensor.refresh_from_db()
        self.assertEqual(revisar_vida_sensores(hoy=timezone.localdate()), [])
        # 803 días después de la fecha nueva vuelve el aviso de 30 días antes.
        self.assertEqual(
            len(revisar_vida_sensores(hoy=timezone.localdate() + timedelta(days=803))), 3
        )
        self.assertEqual(len(self.avisos(self.e.admin)), 2)

    def test_un_sensor_sin_fecha_no_avisa(self):
        self.assertEqual(revisar_vida_sensores(hoy=timezone.localdate()), [])

    def test_un_equipo_dado_de_baja_no_avisa(self):
        self.poner_en_servicio(833)
        Dispositivo.objects.filter(pk=self.e.dispositivo.pk).update(
            estado_dispositivo_id=roles.DISPOSITIVO_BAJA
        )
        self.assertEqual(revisar_vida_sensores(hoy=timezone.localdate()), [])

    def test_el_comando_diario_crea_los_avisos(self):
        self.poner_en_servicio(833)
        salida = StringIO()
        call_command("revisar_vida_sensores", stdout=salida)
        self.assertIn("Avisos de cambio de sensor creados: 3", salida.getvalue())
        self.assertEqual(len(self.avisos(self.e.admin)), 1)

class EncargadosDeDispositivoTests(PruebaBase):
    """Encargados múltiples: validación, permisos, alcance y compatibilidad de la API."""

    def setUp(self):
        self.e = Escenario()
        self.url = f"/api/v1/dispositivos/{self.e.dispositivo.pk}/"
        self.admin = cliente_de(self.e.admin)
        self.supervisor = cliente_de(self.e.supervisor)
        self.oper2 = self.e.usuario(roles.OPERADOR, "oper2")
        self.super2 = self.e.usuario(roles.SUPERVISOR, "super2")

    def test_admin_asigna_varios_y_el_primero_es_operador_legado(self):
        r = self.admin.patch(
            self.url,
            {"encargados": [self.oper2.pk, self.super2.pk]},
            format="json",
        )
        self.assertEqual(r.status_code, 200, r.content)
        cuerpo = r.json()
        self.assertEqual(
            cuerpo["encargados"],
            [
                {
                    "num": self.oper2.pk,
                    "nombre": self.oper2.get_full_name(),
                    "foto_url": None,
                    "rol": roles.OPERADOR,
                },
                {
                    "num": self.super2.pk,
                    "nombre": self.super2.get_full_name(),
                    "foto_url": None,
                    "rol": roles.SUPERVISOR,
                },
            ],
        )
        self.assertEqual(cuerpo["operador"], self.oper2.pk)
        self.assertEqual(cuerpo["operador_nombre"], self.oper2.get_full_name())
        self.assertIsNone(cuerpo["operador_foto"])
        filas = list(
            self.e.dispositivo.asignaciones_encargado.order_by("fecha_asignacion", "num")
        )
        self.assertEqual([f.usuario_id for f in filas], [self.oper2.pk, self.super2.pk])
        self.assertTrue(all(f.fecha_asignacion for f in filas))

        self.oper2.foto = "fotos/0123456789abcdef0123456789abcdef.webp"
        self.oper2.save(update_fields=["foto"])
        r = self.admin.get(self.url)
        self.assertEqual(
            r.json()["encargados"][0]["foto_url"],
            "/api/v1/fotos/0123456789abcdef0123456789abcdef.webp",
        )
        self.assertEqual(r.json()["operador_foto"], r.json()["encargados"][0]["foto_url"])

    def test_quitar_todos_los_encargados_limpia_operador_legado(self):
        r = self.admin.patch(self.url, {"encargados": []}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["encargados"], [])
        self.assertIsNone(r.json()["operador"])
        self.assertEqual(r.json()["operador_nombre"], "")
        self.assertFalse(self.e.dispositivo.asignaciones_encargado.exists())

    def test_rechaza_encargados_inactivos_de_otro_rol_otra_area_u_organizacion(self):
        inactivo = self.e.usuario(roles.OPERADOR, "inactivo-encargado")
        inactivo.estado_usuario_id = roles.USUARIO_INACTIVO
        inactivo.save(update_fields=["estado_usuario"])
        ajeno = self.e.usuario(roles.OPERADOR, "ajeno-encargado", area=self.e.otra_area)
        otro = Escenario("b")
        casos = (
            inactivo,
            self.e.analista,
            self.e.admin,
            ajeno,
            otro.operador,
        )
        for usuario in casos:
            with self.subTest(usuario=usuario.pk):
                r = self.admin.patch(
                    self.url, {"encargados": [usuario.pk]}, format="json"
                )
                self.assertEqual(r.status_code, 400, r.content)
                self.assertIn("encargados", r.json())
        for cuerpo in ({"encargados": "x"}, {"encargados": [999999]}, {"encargados": [True]}):
            with self.subTest(cuerpo=cuerpo):
                r = self.admin.patch(self.url, cuerpo, format="json")
                self.assertEqual(r.status_code, 400, r.content)
                self.assertIn("encargados", r.json())
        self.e.dispositivo.refresh_from_db()
        self.assertEqual(self.e.dispositivo.operador, self.e.operador)

    def test_legacy_operador_equivale_a_un_encargado_y_no_se_mezclan(self):
        r = self.admin.patch(self.url, {"operador": self.oper2.pk}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["operador"], self.oper2.pk)
        self.assertEqual([u["num"] for u in r.json()["encargados"]], [self.oper2.pk])
        r = self.admin.patch(
            self.url,
            {"operador": self.oper2.pk, "encargados": [self.oper2.pk]},
            format="json",
        )
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("encargados", r.json())

    def test_supervisor_propio_cambia_encargados_y_no_mueve_area(self):
        r = self.supervisor.patch(
            self.url, {"encargados": [self.oper2.pk, self.super2.pk]}, format="json"
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["operador"], self.oper2.pk)
        r = self.supervisor.patch(self.url, {"area": self.e.otra_area.pk}, format="json")
        self.assertEqual(r.status_code, 403, r.content)
        r = self.supervisor.patch(
            self.url,
            {"encargados": [self.e.usuario(roles.OPERADOR, "otra-area", area=self.e.otra_area).pk]},
            format="json",
        )
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("encargados", r.json())

    def test_supervisor_ajeno_no_ve_ni_cambia_el_dispositivo(self):
        ajeno = self.e.usuario(roles.SUPERVISOR, "super-ajeno", area=self.e.otra_area)
        cliente = cliente_de(ajeno)
        self.assertEqual(cliente.get(self.url).status_code, 404)
        r = cliente.patch(self.url, {"encargados": [self.e.operador.pk]}, format="json")
        self.assertEqual(r.status_code, 404)

    def test_analista_y_operador_no_modifican_y_operador_ve_solo_sus_encargados(self):
        self.assertEqual(
            cliente_de(self.e.analista)
            .patch(self.url, {"encargados": []}, format="json")
            .status_code,
            403,
        )
        self.assertEqual(
            cliente_de(self.e.operador)
            .patch(self.url, {"encargados": []}, format="json")
            .status_code,
            403,
        )
        # oper2 queda encargado: ya ve el dispositivo; al quitarlo deja de verlo.
        self.admin.patch(
            self.url,
            {"encargados": [self.e.operador.pk, self.oper2.pk]},
            format="json",
        )
        for usuario in (self.e.operador, self.oper2):
            r = cliente_de(usuario).get("/api/v1/dispositivos/")
            self.assertEqual(r.status_code, 200)
            self.assertEqual([d["num"] for d in r.json()["results"]], [self.e.dispositivo.pk])
            self.assertEqual(
                cliente_de(usuario).get(self.url).status_code, 200
            )
        no_asignado = self.e.usuario(roles.OPERADOR, "no-asignado")
        self.assertEqual(cliente_de(no_asignado).get("/api/v1/dispositivos/").json()["results"], [])
        self.assertEqual(cliente_de(no_asignado).get(self.url).status_code, 404)
        self.admin.patch(self.url, {"encargados": [self.e.operador.pk]}, format="json")
        self.assertEqual(cliente_de(self.oper2).get("/api/v1/dispositivos/").json()["results"], [])
        self.assertEqual(cliente_de(self.oper2).get(self.url).status_code, 404)

    def test_mover_de_area_quita_encargados_de_otra_area(self):
        self.admin.patch(
            self.url, {"encargados": [self.oper2.pk, self.super2.pk]}, format="json"
        )
        r = self.admin.patch(
            self.url, {"area": self.e.otra_area.pk}, format="json"
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["encargados"], [])
        self.assertIsNone(r.json()["operador"])
        self.assertFalse(self.e.dispositivo.asignaciones_encargado.exists())

    def test_alta_de_dispositivo_con_encargados(self):
        r = self.admin.post(
            "/api/v1/dispositivos/",
            {
                "area": self.e.area.pk,
                "nombre": "Nodo con encargados",
                "codigo_mqtt": "NUC-ENC",
                "encargados": [self.oper2.pk, self.super2.pk],
            },
            format="json",
        )
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["operador"], self.oper2.pk)
        self.assertEqual(
            [u["num"] for u in r.json()["encargados"]], [self.oper2.pk, self.super2.pk]
        )

    def test_encargados_aparecen_en_destinatarios_de_alertas_y_avisos(self):
        from apps.alertas import services as alertas
        from apps.avisos import servicios as avisos

        self.admin.patch(
            self.url,
            {"encargados": [self.e.operador.pk, self.oper2.pk]},
            format="json",
        )
        esperados = {
            self.e.admin.pk,
            self.e.supervisor.pk,
            self.e.operador.pk,
            self.oper2.pk,
        }
        ids_alertas = {u.pk for u, _, _ in alertas.destinatarios(self.e.dispositivo)}
        self.assertTrue(esperados <= ids_alertas)
        ids_avisos = {u.pk for u in avisos.responsables_de(self.e.dispositivo)}
        self.assertTrue(esperados <= ids_avisos)


class AsignarDispositivosPorAreaTests(PruebaBase):
    """POST /areas/{num}/asignar-dispositivos/ mueve varios equipos de una vez."""

    def setUp(self):
        self.e = Escenario()
        self.admin = cliente_de(self.e.admin)
        self.url = f"/api/v1/areas/{self.e.otra_area.num}/asignar-dispositivos/"
        self.otro = Escenario("b")
        self.segundo = Dispositivo.objects.create(
            area=self.e.area,
            nombre="Nodo segundo",
            codigo_mqtt="NUC-SEG",
            registrado_por=self.e.admin,
        )

    def test_admin_mueve_varios_dispositivos_y_recalcula_umbrales_del_area(self):
        tipo = TipoArea.objects.create(
            organizacion=self.e.organizacion, nombre="destino-mover"
        )
        RangoTipoArea.objects.create(
            tipo_area=tipo,
            variable_id="TEMP",
            peligro_min=5,
            advertencia_min=6,
            advertencia_max=7,
            peligro_max=8,
        )
        self.e.otra_area.tipo = tipo
        self.e.otra_area.save(update_fields=["tipo"])
        self.e.umbral_temp.personalizado = False
        self.e.umbral_temp.save(update_fields=["personalizado"])
        r = self.admin.post(
            self.url,
            {"dispositivos": [self.e.dispositivo.pk, self.segundo.pk]},
            format="json",
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["area"], self.e.otra_area.num)
        self.assertEqual(
            {d["num"] for d in r.json()["dispositivos"]},
            {self.e.dispositivo.pk, self.segundo.pk},
        )
        self.e.dispositivo.refresh_from_db()
        self.segundo.refresh_from_db()
        self.assertEqual(self.e.dispositivo.area, self.e.otra_area)
        self.assertEqual(self.segundo.area, self.e.otra_area)
        umbral = Umbral.objects.get(dispositivo=self.e.dispositivo, variable_id="TEMP")
        self.assertEqual(
            (
                umbral.peligro_min,
                umbral.advertencia_min,
                umbral.advertencia_max,
                umbral.peligro_max,
            ),
            (5, 6, 7, 8),
        )
        self.assertFalse(umbral.personalizado)

    def test_mover_quita_encargados_que_no_son_del_area_destino(self):
        self.e.dispositivo.asignaciones_encargado.all().delete()
        DispositivoEncargado.objects.create(dispositivo=self.e.dispositivo, usuario=self.e.operador)
        r = self.admin.post(
            self.url, {"dispositivos": [self.e.dispositivo.pk]}, format="json"
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["dispositivos"][0]["encargados"], [])
        self.assertFalse(self.e.dispositivo.asignaciones_encargado.exists())

    def test_solo_admin_y_respeta_la_organizacion(self):
        for usuario in (self.e.supervisor, self.e.analista, self.e.operador):
            with self.subTest(rol=usuario.rol_id):
                r = cliente_de(usuario).post(
                    self.url,
                    {"dispositivos": [self.e.dispositivo.pk]},
                    format="json",
                )
                self.assertEqual(r.status_code, 403, r.content)
        r = self.admin.post(
            f"/api/v1/areas/{self.otro.area.num}/asignar-dispositivos/",
            {"dispositivos": [self.otro.dispositivo.pk]},
            format="json",
        )
        self.assertEqual(r.status_code, 404)
        r = self.admin.post(
            self.url,
            {"dispositivos": [self.otro.dispositivo.pk]},
            format="json",
        )
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("dispositivos", r.json())
        for cuerpo in ({"dispositivos": []}, {"dispositivos": "x"}, {"dispositivos": [True]}):
            with self.subTest(cuerpo=cuerpo):
                r = self.admin.post(self.url, cuerpo, format="json")
                self.assertEqual(r.status_code, 400, r.content)
                self.assertIn("dispositivos", r.json())
