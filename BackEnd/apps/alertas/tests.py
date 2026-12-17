from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.alertas.models import Alerta, AlertaLeida, Notificacion
from apps.usuarios.models import Sesion, TelefonoPush
from common.testing import Escenario, PruebaBase, cliente_de


def crear_alerta(escenario, **extra):
    datos = {
        "umbral": escenario.umbral_temp,
        "lectura_num": 1,
        "lectura_fecha_hora": timezone.now(),
        "lectura_valor": 30,
        "nivel": Alerta.Nivel.PELIGRO,
        "tipo": Alerta.Tipo.POR_ENCIMA,
    }
    return Alerta.objects.create(**{**datos, **extra})


class AlertaApiTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.alerta = crear_alerta(self.e)

    def url(self, accion=""):
        return f"/api/v1/alertas/{self.alerta.pk}/{accion}"

    def test_listado_incluye_el_contexto_de_la_alerta(self):
        r = cliente_de(self.e.operador).get("/api/v1/alertas/", {"estado": "pendiente"})
        fila = r.json()["results"][0]
        self.assertEqual(fila["variable"], "TEMP")
        self.assertEqual(fila["lectura_valor"], "30.00")
        self.assertEqual(fila["nivel"], "PELIGRO")
        self.assertEqual(fila["advertencia_max"], "25.00")
        self.assertEqual(fila["peligro_max"], "28.00")

    def test_filtro_por_nivel(self):
        r = cliente_de(self.e.operador).get("/api/v1/alertas/", {"nivel": "advertencia"})
        self.assertEqual(r.json()["results"], [])

    def test_el_supervisor_atiende_la_alerta(self):
        r = cliente_de(self.e.supervisor).post(
            self.url("atender/"), {"observaciones": "Se abrió la ventana"}
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.alerta.refresh_from_db()
        self.assertEqual(self.alerta.estado, Alerta.Estado.ATENDIDA)
        self.assertEqual(self.alerta.atendida_por, self.e.supervisor)
        self.assertIsNotNone(self.alerta.fecha_atencion)
        self.assertEqual(self.alerta.observaciones, "Se abrió la ventana")
        self.assertEqual(r.json()["observaciones"], "Se abrió la ventana")
        self.assertEqual(r.json()["atendida_por_nombre"], self.e.supervisor.get_full_name())

    def test_descartar_guarda_el_motivo_sin_espacios_sobrantes(self):
        r = cliente_de(self.e.admin).post(
            self.url("descartar/"), {"observaciones": "  Puerta abierta en la carga  "}
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.alerta.refresh_from_db()
        self.assertEqual(self.alerta.estado, Alerta.Estado.DESCARTADA)
        self.assertEqual(self.alerta.observaciones, "Puerta abierta en la carga")

    def test_atender_o_descartar_exige_la_nota(self):
        cliente = cliente_de(self.e.supervisor)
        casos = (
            ("atender/", {}, "qué se hizo"),
            ("atender/", {"observaciones": "    "}, "qué se hizo"),
            ("descartar/", {}, "por qué se descarta"),
            ("descartar/", {"observaciones": ""}, "por qué se descarta"),
            ("atender/", {"observaciones": "ok"}, "al menos 5"),
            ("descartar/", {"observaciones": "x" * 501}, "500"),
        )
        for accion, datos, mensaje in casos:
            with self.subTest(accion=accion, datos=datos):
                r = cliente.post(self.url(accion), datos)
                self.assertEqual(r.status_code, 400, r.content)
                self.assertIn(mensaje, r.json()["observaciones"][0])
        self.alerta.refresh_from_db()
        self.assertEqual(self.alerta.estado, Alerta.Estado.PENDIENTE)
        self.assertIsNone(self.alerta.atendida_por)
        self.assertIsNone(self.alerta.observaciones)

    def test_una_alerta_resuelta_no_se_vuelve_a_resolver(self):
        cliente = cliente_de(self.e.admin)
        nota = {"observaciones": "Limpieza programada"}
        self.assertEqual(cliente.post(self.url("descartar/"), nota).status_code, 200)
        self.assertEqual(cliente.post(self.url("atender/"), nota).status_code, 409)

    def test_operador_y_analista_no_atienden(self):
        nota = {"observaciones": "Se abrió la ventana"}
        for usuario in (self.e.operador, self.e.analista):
            r = cliente_de(usuario).post(self.url("atender/"), nota)
            self.assertEqual(r.status_code, 403)

    def test_otra_organizacion_no_ve_la_alerta(self):
        otro = Escenario("b")
        self.assertEqual(cliente_de(otro.admin).get(self.url()).status_code, 404)

    def test_la_base_valida_tipo_y_estado(self):
        for campo, valor in (("tipo", "OTRO"), ("estado", "CERRADA"), ("nivel", "LEVE")):
            with self.assertRaises(IntegrityError), transaction.atomic():
                Alerta.objects.filter(pk=self.alerta.pk).update(**{campo: valor})

    def test_solo_una_alerta_pendiente_por_umbral_y_nivel(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            crear_alerta(self.e, lectura_num=2)
        crear_alerta(self.e, lectura_num=3, nivel=Alerta.Nivel.ADVERTENCIA)
        Alerta.objects.filter(pk=self.alerta.pk).update(estado=Alerta.Estado.ATENDIDA)
        crear_alerta(self.e, lectura_num=4)

    def test_bandeja_de_notificaciones_propia(self):
        Notificacion.objects.create(
            alerta=self.alerta, usuario=self.e.supervisor, canal="CORREO", estado_envio="ENVIADA"
        )
        propio = cliente_de(self.e.supervisor).get("/api/v1/notificaciones/").json()["results"]
        ajeno = cliente_de(self.e.operador).get("/api/v1/notificaciones/").json()["results"]
        self.assertEqual(len(propio), 1)
        self.assertEqual(ajeno, [])

    def test_el_push_se_registra_con_su_telefono_y_solo_en_ese_canal(self):
        telefono = TelefonoPush.objects.create(
            usuario=self.e.operador, token_expo="ExponentPushToken[x]", plataforma="ANDROID"
        )
        Notificacion.objects.create(
            alerta=self.alerta,
            usuario=self.e.operador,
            telefono_push=telefono,
            canal="PUSH",
            estado_envio="ENVIADA",
        )
        with self.assertRaises(IntegrityError), transaction.atomic():
            Notificacion.objects.create(
                alerta=self.alerta,
                usuario=self.e.operador,
                telefono_push=telefono,
                canal="CORREO",
                estado_envio="ENVIADA",
            )
        telefono.delete()
        self.assertIsNone(Notificacion.objects.get().telefono_push)


class AlertaLeidaTests(PruebaBase):
    """Marca de lectura por persona, compartida entre la web y la app."""

    def setUp(self):
        self.e = Escenario()
        self.alerta = crear_alerta(self.e)
        self.advertencia = crear_alerta(
            self.e, lectura_num=2, nivel=Alerta.Nivel.ADVERTENCIA
        )
        self.otro = Escenario("b")
        self.ajena = crear_alerta(self.otro)

    def url(self):
        return "/api/v1/alertas/marcar-leidas/"

    def leida(self, usuario, alerta=None):
        cliente = cliente_de(usuario)
        filas = cliente.get("/api/v1/alertas/").json()["results"]
        return next(
            fila["leida"] for fila in filas if fila["num"] == (alerta or self.alerta).pk
        )

    def test_marcar_una_alerta_es_por_persona(self):
        r = cliente_de(self.e.operador).post(
            self.url(), {"alertas": [self.alerta.pk]}, format="json"
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json(), {"marcadas": 1})
        self.assertTrue(self.leida(self.e.operador))
        self.assertFalse(self.leida(self.e.supervisor))
        self.assertFalse(self.leida(self.e.admin))
        self.assertEqual(
            AlertaLeida.objects.filter(
                usuario=self.e.operador, alerta=self.alerta
            ).count(),
            1,
        )

    def test_marcar_todas_sin_cuerpo_respeta_el_alcance(self):
        r = cliente_de(self.e.admin).post(self.url(), {}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json(), {"marcadas": 2})
        self.assertTrue(self.leida(self.e.admin, self.alerta))
        self.assertTrue(self.leida(self.e.admin, self.advertencia))
        self.assertFalse(
            AlertaLeida.objects.filter(
                usuario=self.e.admin, alerta=self.ajena
            ).exists()
        )
        self.assertEqual(
            AlertaLeida.objects.filter(usuario=self.e.admin).count(), 2
        )

    def test_no_marca_la_ajena_y_es_idempotente(self):
        cliente = cliente_de(self.e.operador)
        ajenas = cliente.post(
            self.url(),
            {"alertas": [self.ajena.pk, self.alerta.pk]},
            format="json",
        )
        self.assertEqual(ajenas.status_code, 200, ajenas.content)
        self.assertEqual(ajenas.json(), {"marcadas": 1})
        self.assertFalse(
            AlertaLeida.objects.filter(
                usuario=self.e.operador, alerta=self.ajena
            ).exists()
        )
        otra_vez = cliente.post(
            self.url(), {"alertas": [self.alerta.pk]}, format="json"
        )
        self.assertEqual(otra_vez.json(), {"marcadas": 0})
        self.assertEqual(
            AlertaLeida.objects.filter(
                usuario=self.e.operador, alerta=self.alerta
            ).count(),
            1,
        )

    def test_todos_los_roles_pueden_marcar_su_alerta(self):
        for usuario in (
            self.e.admin,
            self.e.supervisor,
            self.e.analista,
            self.e.operador,
        ):
            with self.subTest(usuario=usuario.rol_id):
                r = cliente_de(usuario).post(
                    self.url(), {"alertas": [self.alerta.pk]}, format="json"
                )
                self.assertEqual(r.status_code, 200, r.content)
                self.assertEqual(r.json(), {"marcadas": 1})
                self.assertTrue(self.leida(usuario))

    def test_cuerpo_invalido_y_lista_vacia(self):
        cliente = cliente_de(self.e.operador)
        for cuerpo in ({"alertas": "no"}, {"alertas": [0]}, {"alertas": [-1]}):
            with self.subTest(cuerpo=cuerpo):
                self.assertEqual(cliente.post(self.url(), cuerpo, format="json").status_code, 400)
        r = cliente.post(self.url(), {"alertas": []}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json(), {"marcadas": 0})
        self.assertFalse(AlertaLeida.objects.exists())


class PushExpoTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.alerta = crear_alerta(self.e)
        self.telefono = TelefonoPush.objects.create(
            usuario=self.e.supervisor, token_expo="ExponentPushToken[abc]", plataforma="ANDROID"
        )

    def enviar(self, respuesta=None, error=None):
        from unittest import mock

        from apps.alertas import notificaciones

        alerta = Alerta.objects.select_related("umbral__variable", "umbral__dispositivo__area").get(
            pk=self.alerta.pk
        )
        with mock.patch.object(
            notificaciones, "_post_expo", side_effect=error, return_value=respuesta
        ) as post:
            return notificaciones.enviar_push(self.telefono, alerta), post

    def test_omite_telefonos_de_sesiones_caducadas_y_conserva_el_legado(self):
        from django.test import override_settings

        from apps.alertas import services
        from common.autenticacion import crear_sesion

        vigente, _ = crear_sesion(self.e.supervisor)
        telefono_vigente = TelefonoPush.objects.create(
            usuario=self.e.supervisor,
            token_expo="ExponentPushToken[vigente]",
            plataforma="ANDROID",
            sesion=vigente,
        )
        caducada, _ = crear_sesion(self.e.operador)
        telefono_caducado = TelefonoPush.objects.create(
            usuario=self.e.operador,
            token_expo="ExponentPushToken[caducada]",
            plataforma="IOS",
            sesion=caducada,
        )
        Sesion.objects.filter(pk=caducada.pk).update(
            ultimo_uso=timezone.now() - timedelta(days=8)
        )
        with override_settings(NUCLEO_PUSH_HABILITADO=True):
            envios = services.destinatarios(self.e.dispositivo)
        tokens = [telefono.token_expo for _, canal, telefono in envios if canal == "PUSH"]
        self.assertIn(self.telefono.token_expo, tokens)  # legado, sin sesión
        self.assertIn(telefono_vigente.token_expo, tokens)
        self.assertNotIn(telefono_caducado.token_expo, tokens)

    def test_expo_acepta_el_mensaje(self):
        salio, post = self.enviar({"data": {"status": "ok", "id": "1"}})
        self.assertTrue(salio)
        carga = post.call_args.args[0]
        self.assertEqual(carga["to"], "ExponentPushToken[abc]")
        self.assertEqual(carga["priority"], "high")
        self.assertIn("Peligro", carga["title"])
        self.assertEqual(carga["data"], {"alerta": self.alerta.pk, "nivel": "PELIGRO"})

    def test_un_token_invalido_elimina_el_telefono(self):
        respuesta = {"data": {"status": "error", "details": {"error": "DeviceNotRegistered"}}}
        salio, _ = self.enviar(respuesta)
        self.assertFalse(salio)
        self.assertFalse(TelefonoPush.objects.filter(pk=self.telefono.pk).exists())

    def test_otro_error_de_expo_conserva_el_telefono(self):
        salio, _ = self.enviar({"data": {"status": "error", "message": "x"}})
        self.assertFalse(salio)
        self.assertTrue(TelefonoPush.objects.filter(pk=self.telefono.pk).exists())

    def test_una_falla_de_red_no_lanza_excepciones(self):
        salio, _ = self.enviar(error=OSError("sin red"))
        self.assertFalse(salio)

    def test_con_el_canal_habilitado_se_avisa_a_cada_telefono(self):
        from unittest import mock

        from django.test import override_settings

        from apps.alertas import services

        with override_settings(NUCLEO_PUSH_HABILITADO=True):
            envios = services.destinatarios(self.e.dispositivo)
        canales = sorted((u.pk, c) for u, c, _ in envios)
        # Correo a supervisor, administrador y operador; push solo a quien tiene teléfono.
        self.assertEqual(
            canales,
            sorted(
                [
                    (self.e.admin.pk, "CORREO"),
                    (self.e.supervisor.pk, "CORREO"),
                    (self.e.operador.pk, "CORREO"),
                    (self.e.supervisor.pk, "PUSH"),
                ]
            ),
        )
        with mock.patch("apps.alertas.notificaciones._post_expo") as post:
            envios = services.destinatarios(self.e.dispositivo)
            self.assertEqual(post.call_count, 0)
        self.assertEqual([c for _, c, _ in envios], ["CORREO", "CORREO", "CORREO"])

class DestinatariosDeEncargadosTests(PruebaBase):
    """Todos los encargados activos reciben la alerta por correo y push."""

    def setUp(self):
        self.e = Escenario()
        self.oper2 = self.e.usuario("OPER", "oper-encargado")
        self.inactivo = self.e.usuario("OPER", "oper-inactivo")
        self.e.dispositivo.asignaciones_encargado.all().delete()
        for usuario in (self.e.operador, self.oper2, self.inactivo):
            self.e.dispositivo.encargados.add(usuario)
        self.inactivo.estado_usuario_id = "INA"
        self.inactivo.save(update_fields=["estado_usuario"])

    def test_envia_a_todos_los_encargados_activos_y_conserva_sus_push(self):
        from django.test import override_settings

        from apps.alertas import services

        telefono = TelefonoPush.objects.create(
            usuario=self.oper2,
            token_expo="ExponentPushToken[encargado]",
            plataforma="ANDROID",
        )
        with override_settings(NUCLEO_PUSH_HABILITADO=True):
            envios = services.destinatarios(self.e.dispositivo)
        correos = {u.pk for u, canal, _ in envios if canal == "CORREO"}
        self.assertEqual(
            correos,
            {
                self.e.admin.pk,
                self.e.supervisor.pk,
                self.e.operador.pk,
                self.oper2.pk,
            },
        )
        self.assertNotIn(self.inactivo.pk, correos)
        pushes = [
            (u.pk, t.pk)
            for u, canal, t in envios
            if canal == "PUSH" and t is not None
        ]
        self.assertIn((self.oper2.pk, telefono.pk), pushes)

