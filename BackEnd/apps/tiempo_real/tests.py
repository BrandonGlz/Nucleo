import logging
import re
from datetime import timedelta

from asgiref.sync import sync_to_async
from channels.testing import WebsocketCommunicator
from django.core import mail
from django.utils import timezone
from rest_framework.test import APIClient

from apps.mediciones import services
from apps.usuarios.models import Sesion
from common import roles
from common.autenticacion import crear_sesion, hash_clave
from common.testing import CLAVE, Escenario, PruebaTransaccional, cliente_de

logger = logging.getLogger(__name__)


def mensaje(codigo, valor=22, **extra):
    return {
        "dispositivo": codigo,
        "lecturas": [{"sensor": "DHT22", "variable": "TEMP", "valor": valor}],
        **extra,
    }


class CanalEnVivoTests(PruebaTransaccional):
    def setUp(self):
        self.e = Escenario()
        self.e.dispositivo.estado_dispositivo_id = roles.DISPOSITIVO_EN_LINEA
        self.e.dispositivo.save()
        self.codigo = self.e.dispositivo.codigo_mqtt
        self.abiertos = []

    def token_de(self, usuario):
        return crear_sesion(usuario)[1]

    async def conectar_con(self, clave):
        from config.asgi import application

        canal = WebsocketCommunicator(application, f"/ws/panel/?token={clave}")
        conectado, _ = await canal.connect()
        if conectado:
            self.abiertos.append(canal)
            self.assertEqual((await canal.receive_json_from())["tipo"], "conectado")
        return canal, conectado

    async def conectar(self, usuario):
        clave = await sync_to_async(self.token_de)(usuario)
        return await self.conectar_con(clave)

    async def cerrar_todo(self):
        for canal in self.abiertos:
            try:
                await canal.disconnect()
            except Exception as error:
                # El servidor ya cerró el canal (p. ej. por una sesión cerrada).
                logger.debug("El canal ya estaba cerrado: %s", error)

    def ingestar(self, datos):
        return services.procesar_mensaje(datos)

    async def test_desactivar_una_cuenta_cierra_su_socket(self):
        canal, conectado = await self.conectar(self.e.operador)
        self.assertTrue(conectado)
        cliente = await sync_to_async(cliente_de)(self.e.admin)
        r = await sync_to_async(cliente.patch)(
            f"/api/v1/usuarios/{self.e.operador.pk}/",
            {"estado_usuario": roles.USUARIO_INACTIVO},
            format="json",
        )
        self.assertEqual(r.status_code, 200, r.content)
        salida = await canal.receive_output(timeout=2)
        self.assertEqual(salida["type"], "websocket.close")
        self.assertEqual(salida["code"], 4401)
        self.assertFalse(
            await sync_to_async(Sesion.objects.filter(usuario=self.e.operador).exists)()
        )
        await self.cerrar_todo()

    async def test_bloquear_una_cuenta_cierra_su_socket(self):
        canal, conectado = await self.conectar(self.e.operador)
        self.assertTrue(conectado)
        cliente = await sync_to_async(cliente_de)(self.e.admin)
        r = await sync_to_async(cliente.patch)(
            f"/api/v1/usuarios/{self.e.operador.pk}/",
            {"estado_usuario": roles.USUARIO_BLOQUEADO},
            format="json",
        )
        self.assertEqual(r.status_code, 200, r.content)
        salida = await canal.receive_output(timeout=2)
        self.assertEqual(salida["type"], "websocket.close")
        self.assertEqual(salida["code"], 4401)
        await self.cerrar_todo()

    async def test_cambiar_la_password_propia_cierra_el_socket(self):
        clave = await sync_to_async(self.token_de)(self.e.operador)
        canal, conectado = await self.conectar_con(clave)
        self.assertTrue(conectado)
        cliente = APIClient()
        cliente.credentials(HTTP_AUTHORIZATION=f"Token {clave}")
        r = await sync_to_async(cliente.post)(
            "/api/v1/auth/cambiar-password/",
            {"password_actual": CLAVE, "password_nueva": "Otra-clave-segura-77"},
            format="json",
        )
        self.assertEqual(r.status_code, 204, r.content)
        salida = await canal.receive_output(timeout=2)
        self.assertEqual(salida["type"], "websocket.close")
        self.assertEqual(salida["code"], 4401)
        await self.cerrar_todo()

    async def test_restablecer_la_password_cierra_el_socket(self):
        clave = await sync_to_async(self.token_de)(self.e.operador)
        canal, conectado = await self.conectar_con(clave)
        self.assertTrue(conectado)
        anonimo = APIClient()
        r = await sync_to_async(anonimo.post)(
            "/api/v1/auth/recuperar/", {"correo": self.e.operador.correo}, format="json"
        )
        self.assertEqual(r.status_code, 204, r.content)
        cuerpo = await sync_to_async(lambda: mail.outbox[-1].body)()
        uid, token = re.search(r"/restablecer/([\w-]+)\.([\w-]+)", cuerpo).groups()
        r = await sync_to_async(anonimo.post)(
            "/api/v1/auth/restablecer/",
            {"uid": uid, "token": token, "password_nueva": "Otra-clave-segura-77"},
            format="json",
        )
        self.assertEqual(r.status_code, 204, r.content)
        salida = await canal.receive_output(timeout=2)
        self.assertEqual(salida["type"], "websocket.close")
        self.assertEqual(salida["code"], 4401)
        await self.cerrar_todo()

    async def test_cerrar_una_sesion_desde_la_consola_cierra_el_socket(self):
        clave = await sync_to_async(self.token_de)(self.e.operador)
        sesion = await sync_to_async(Sesion.objects.get)(clave_hash=hash_clave(clave))
        canal, conectado = await self.conectar_con(clave)
        self.assertTrue(conectado)
        plataforma = await sync_to_async(cliente_de)(self.e.plataforma)
        r = await sync_to_async(plataforma.delete)(
            f"/api/v1/consola/sesiones/{sesion.pk}/"
        )
        self.assertEqual(r.status_code, 204, r.content)
        salida = await canal.receive_output(timeout=2)
        self.assertEqual(salida["type"], "websocket.close")
        self.assertEqual(salida["code"], 4401)
        self.assertFalse(
            await sync_to_async(Sesion.objects.filter(pk=sesion.pk).exists)()
        )
        await self.cerrar_todo()

    async def test_cambiar_password_desde_usuarios_cierra_el_socket(self):
        canal, conectado = await self.conectar(self.e.operador)
        self.assertTrue(conectado)
        cliente = await sync_to_async(cliente_de)(self.e.admin)
        r = await sync_to_async(cliente.patch)(
            f"/api/v1/usuarios/{self.e.operador.pk}/",
            {"password": "Otra-clave-segura-77"},
            format="json",
        )
        self.assertEqual(r.status_code, 200, r.content)
        salida = await canal.receive_output(timeout=2)
        self.assertEqual(salida["type"], "websocket.close")
        self.assertEqual(salida["code"], 4401)
        await self.cerrar_todo()

    async def test_sin_token_o_con_token_falso_se_rechaza(self):
        from config.asgi import application

        for ruta in ("/ws/panel/", "/ws/panel/?token=inventado"):
            canal = WebsocketCommunicator(application, ruta)
            conectado, codigo = await canal.connect()
            self.assertFalse(conectado)
            self.assertEqual(codigo, 4401)

    async def test_la_web_entra_con_la_cookie_solo_desde_su_origen(self):
        from config.asgi import application

        clave = await sync_to_async(self.token_de)(self.e.admin)
        cookie = (b"cookie", f"nucleo_sesion={clave}".encode())
        propio = WebsocketCommunicator(
            application,
            "/ws/panel/",
            headers=[cookie, (b"origin", b"https://bynucleo.com"), (b"host", b"bynucleo.com")],
        )
        conectado, _ = await propio.connect()
        self.assertTrue(conectado)
        self.assertEqual((await propio.receive_json_from())["tipo"], "conectado")
        await propio.disconnect()
        ajeno = WebsocketCommunicator(
            application,
            "/ws/panel/",
            headers=[cookie, (b"origin", b"https://ajeno.example"), (b"host", b"bynucleo.com")],
        )
        conectado, codigo = await ajeno.connect()
        self.assertFalse(conectado)
        self.assertEqual(codigo, 4401)

    async def test_un_token_caducado_se_rechaza(self):
        clave = await sync_to_async(self.token_de)(self.e.operador)
        await sync_to_async(Sesion.objects.filter(clave_hash=hash_clave(clave)).update)(
            ultimo_uso=timezone.now() - timedelta(days=8)
        )
        from config.asgi import application

        conectado, _ = await WebsocketCommunicator(
            application, f"/ws/panel/?token={clave}"
        ).connect()
        self.assertFalse(conectado)

    async def test_el_administrador_de_plataforma_no_se_conecta(self):
        _, conectado = await self.conectar(self.e.plataforma)
        self.assertFalse(conectado)

    async def test_responde_al_ping(self):
        canal, _ = await self.conectar(self.e.admin)
        await canal.send_json_to({"tipo": "ping"})
        self.assertEqual((await canal.receive_json_from())["tipo"], "pong")
        await self.cerrar_todo()

    async def test_una_alerta_nueva_llega_a_quien_la_puede_ver(self):
        admin, _ = await self.conectar(self.e.admin)
        analista, _ = await self.conectar(self.e.analista)
        operador, _ = await self.conectar(self.e.operador)
        await sync_to_async(self.ingestar)(mensaje(self.codigo, 29))
        for canal in (admin, analista, operador):
            evento = await canal.receive_json_from()
            self.assertEqual(evento["tipo"], "alerta.nueva")
            self.assertEqual(evento["datos"]["nivel"], "PELIGRO")
            self.assertEqual(evento["datos"]["variable"], "TEMP")
            self.assertEqual(evento["datos"]["valor"], "29.00")
            self.assertEqual(evento["datos"]["dispositivo"], self.e.dispositivo.pk)
        await self.cerrar_todo()

    async def test_no_llega_a_otra_organizacion_ni_a_otro_operador(self):
        otra = await sync_to_async(Escenario)("b")
        ajeno, _ = await self.conectar(otra.admin)
        ajeno_operador, _ = await self.conectar(otra.operador)
        await sync_to_async(self.ingestar)(mensaje(self.codigo, 29))
        self.assertTrue(await ajeno.receive_nothing(timeout=0.3))
        self.assertTrue(await ajeno_operador.receive_nothing(timeout=0.3))
        await self.cerrar_todo()

    async def test_el_operador_no_ve_los_eventos_de_otros_dispositivos(self):
        from apps.dispositivos.models import Dispositivo

        otro_operador = await sync_to_async(self.e.usuario)(roles.OPERADOR, "oper-2")
        otro = await sync_to_async(Dispositivo.objects.create)(
            area=self.e.area,
            estado_dispositivo_id=roles.DISPOSITIVO_EN_LINEA,
            operador=otro_operador,
            registrado_por=self.e.admin,
            nombre="Nodo 2",
            codigo_mqtt="NUC-002",
        )
        canal, _ = await self.conectar(otro_operador)
        await sync_to_async(self.ingestar)(mensaje(self.codigo, 29))
        self.assertTrue(await canal.receive_nothing(timeout=0.3))
        self.assertIsNotNone(otro.pk)
        await self.cerrar_todo()

    async def test_llega_a_cada_operador_encargado(self):
        segundo = await sync_to_async(self.e.usuario)(roles.OPERADOR, "oper-encargado-2")
        await sync_to_async(self.e.dispositivo.encargados.add)(segundo)
        primero, _ = await self.conectar(self.e.operador)
        otro, _ = await self.conectar(segundo)
        await sync_to_async(self.ingestar)(mensaje(self.codigo, 29))
        for canal in (primero, otro):
            self.assertEqual((await canal.receive_json_from())["tipo"], "alerta.nueva")
        await self.cerrar_todo()

    async def test_el_cambio_de_estado_del_dispositivo_se_publica(self):
        canal, _ = await self.conectar(self.e.supervisor)
        await sync_to_async(self.ingestar)(mensaje(self.codigo, aire_estabilizado=False))
        evento = await canal.receive_json_from()
        self.assertEqual(evento["tipo"], "dispositivo.estado")
        self.assertEqual(evento["datos"]["estado"], roles.DISPOSITIVO_CALENTANDO)
        # Otro mensaje en el mismo estado no repite el evento.
        await sync_to_async(self.ingestar)(mensaje(self.codigo, aire_estabilizado=False))
        self.assertTrue(await canal.receive_nothing(timeout=0.3))
        await self.cerrar_todo()

    async def test_atender_una_alerta_se_publica(self):
        await sync_to_async(self.ingestar)(mensaje(self.codigo, 29))
        canal, _ = await self.conectar(self.e.admin)
        from apps.alertas.models import Alerta

        alerta = await sync_to_async(Alerta.objects.get)()

        def atender():
            return cliente_de(self.e.supervisor).post(
                f"/api/v1/alertas/{alerta.pk}/atender/", {"observaciones": "Se ventiló el área"}
            )

        respuesta = await sync_to_async(atender)()
        self.assertEqual(respuesta.status_code, 200)
        evento = await canal.receive_json_from()
        self.assertEqual(evento["tipo"], "alerta.atendida")
        self.assertEqual(evento["datos"]["estado"], "ATENDIDA")
        await self.cerrar_todo()

    async def test_marcar_una_alerta_leida_avisa_al_usuario(self):
        await sync_to_async(self.ingestar)(mensaje(self.codigo, 29))
        from apps.alertas.models import Alerta

        alerta = await sync_to_async(Alerta.objects.get)()
        canal, _ = await self.conectar(self.e.admin)
        cliente = await sync_to_async(cliente_de)(self.e.admin)

        def marcar():
            return cliente.post(
                "/api/v1/alertas/marcar-leidas/",
                {"alertas": [alerta.pk]},
                format="json",
            )

        respuesta = await sync_to_async(marcar)()
        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        evento = await canal.receive_json_from()
        self.assertEqual(evento["tipo"], "alerta.leida")
        self.assertEqual(evento["datos"]["alertas"], [alerta.pk])
        await self.cerrar_todo()

    async def test_sin_conexion_se_publica(self):
        from apps.dispositivos.services import marcar_sin_conexion

        def preparar_y_marcar():
            self.e.dispositivo.ultima_conexion = timezone.now() - timedelta(hours=1)
            self.e.dispositivo.save()
            return marcar_sin_conexion()

        canal, _ = await self.conectar(self.e.admin)
        marcados = await sync_to_async(preparar_y_marcar)()
        self.assertEqual(len(marcados), 1)
        evento = await canal.receive_json_from()
        self.assertEqual(evento["datos"]["estado"], roles.DISPOSITIVO_SIN_CONEXION)
        await self.cerrar_todo()
