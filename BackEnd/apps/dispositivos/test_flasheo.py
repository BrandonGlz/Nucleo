import ast
import tempfile
from pathlib import Path

from django.test import override_settings

from apps.auditoria.models import RegistroAuditoria
from common import roles
from common.testing import Escenario, PruebaBase, cliente_de

RUTA = "/api/v1/dispositivos/flasheo/"


class FlasheoOrganizacionTests(PruebaBase):
    """«Cargar firmware» en la web: solo el ADMIN y solo con los dispositivos de su organización."""

    def setUp(self):
        self.a = Escenario("a")
        self.b = Escenario("b")
        self.c = cliente_de(self.a.admin)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.passwd = Path(self.tmp.name) / "passwd"
        self.passwd.write_text("nucleo_backend:$7$101$x$y\n")
        ajustes = override_settings(
            NUCLEO_MOSQUITTO_PASSWD=str(self.passwd),
            NUCLEO_MOSQUITTO_CONTENEDOR="",
            IA_PUENTE_CLAVE="llave-de-prueba",
        )
        ajustes.enable()
        self.addCleanup(ajustes.disable)

    def configurar(self, cliente, dispositivo, **extra):
        cuerpo = {"dispositivo": dispositivo.pk, "redes": [{"ssid": "Oficina", "password": "x"}]}
        return cliente.post(f"{RUTA}configuracion/", {**cuerpo, **extra}, format="json")

    def test_el_administrador_ve_el_inventario_y_descarga_lo_necesario(self):
        r = self.c.get(RUTA)
        self.assertEqual(r.status_code, 200)
        chips = {x["chip"]: x for x in r.data["micropython"]}
        self.assertEqual(chips["ESP32"]["direccion"], 0x1000)
        self.assertTrue(r.data["version"])
        r = self.c.get(f"{RUTA}archivos/")
        rutas = {x["ruta"] for x in r.data["archivos"]}
        self.assertIn("main.py", rutas)
        self.assertNotIn("secrets.py", rutas)
        r = self.c.get(f"{RUTA}micropython/ESP32-S3/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r["Content-Type"], "application/octet-stream")
        self.assertEqual(self.c.get(f"{RUTA}micropython/ESP8266/").status_code, 404)

    def test_configuracion_de_un_dispositivo_propio(self):
        r = self.configurar(self.c, self.a.dispositivo, puente=True)
        self.assertEqual(r.status_code, 200, r.data)
        ast.parse(r.data["secrets"])
        valores = {}
        exec(r.data["secrets"], valores)  # noqa: S102 - texto generado por la propia API
        self.assertEqual(valores["CODIGO_MQTT"], self.a.dispositivo.codigo_mqtt)
        self.assertEqual(valores["MODO"], "puente")
        self.assertIn("la web de Núcleo", r.data["secrets"])
        lineas = self.passwd.read_text().splitlines()
        self.assertEqual(len(lineas), 2)
        self.assertTrue(lineas[1].startswith(f"{self.a.dispositivo.codigo_mqtt}:$7$101$"))
        registro = RegistroAuditoria.objects.get(
            recurso="dispositivo",
            recurso_num=str(self.a.dispositivo.pk),
            descripcion__contains="firmware",
        )
        self.assertEqual(registro.organizacion_id, self.a.organizacion.pk)
        self.assertEqual(registro.usuario_id, self.a.admin.pk)

    def test_un_dispositivo_de_otra_organizacion_se_niega(self):
        antes = self.passwd.read_text()
        r = self.configurar(self.c, self.b.dispositivo)
        self.assertEqual(r.status_code, 404)
        # Ni se creó la contraseña MQTT ni quedó rastro en la auditoría.
        self.assertEqual(self.passwd.read_text(), antes)
        self.assertFalse(
            RegistroAuditoria.objects.filter(descripcion__contains="firmware").exists()
        )
        # Y el administrador de la otra organización sí puede con el suyo.
        propio = self.configurar(cliente_de(self.b.admin), self.b.dispositivo)
        self.assertEqual(propio.status_code, 200)

    def test_un_dispositivo_inexistente_o_de_baja(self):
        r = self.c.post(
            f"{RUTA}configuracion/",
            {"dispositivo": 999999, "redes": [{"ssid": "a", "password": "b"}]},
            format="json",
        )
        self.assertEqual(r.status_code, 404)
        self.a.dispositivo.estado_dispositivo_id = roles.DISPOSITIVO_BAJA
        self.a.dispositivo.save(update_fields=["estado_dispositivo"])
        self.assertEqual(self.configurar(self.c, self.a.dispositivo).status_code, 400)
        r = self.c.post(
            f"{RUTA}configuracion/", {"dispositivo": self.a.dispositivo.pk, "redes": []}
        )
        self.assertEqual(r.status_code, 400)

    def test_los_demas_roles_reciben_403(self):
        for usuario in (self.a.supervisor, self.a.analista, self.a.operador):
            c = cliente_de(usuario)
            for ruta in ("", "archivos/", "micropython/ESP32/"):
                self.assertEqual(c.get(f"{RUTA}{ruta}").status_code, 403, (usuario.rol_id, ruta))
            self.assertEqual(self.configurar(c, self.a.dispositivo).status_code, 403)
        # El administrador de plataforma usa la consola, no esta ruta.
        self.assertEqual(cliente_de(self.a.plataforma).get(RUTA).status_code, 403)
        self.assertEqual(self.passwd.read_text(), "nucleo_backend:$7$101$x$y\n")

    def test_sin_sesion_pide_acceso(self):
        from rest_framework.test import APIClient

        self.assertEqual(APIClient().get(RUTA).status_code, 401)

    def test_la_consola_sigue_igual(self):
        consola = cliente_de(self.a.plataforma)
        self.assertEqual(consola.get("/api/v1/consola/flasheo/").status_code, 200)
        # El superusuario configura cualquier dispositivo y el texto conserva su origen.
        r = self.configurar_consola(consola, self.b.dispositivo)
        self.assertEqual(r.status_code, 200)
        self.assertIn("la consola de administración", r.data["secrets"])
        # El administrador de una organización no entra a la consola.
        self.assertEqual(self.c.get("/api/v1/consola/flasheo/").status_code, 403)

    def configurar_consola(self, cliente, dispositivo):
        return cliente.post(
            "/api/v1/consola/flasheo/configuracion/",
            {"dispositivo": dispositivo.pk, "redes": [{"ssid": "a", "password": "b"}]},
            format="json",
        )

    def test_la_ruta_no_choca_con_el_detalle_de_dispositivos(self):
        detalle = self.c.get(f"/api/v1/dispositivos/{self.a.dispositivo.pk}/")
        self.assertEqual(detalle.status_code, 200)
