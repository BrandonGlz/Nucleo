"""POST /usuarios/lote/: activar, desactivar y cambiar de área a varias cuentas."""

from unittest import mock

from rest_framework.test import APIClient

from apps.auditoria.models import RegistroAuditoria
from apps.avisos.models import Aviso
from apps.usuarios import views
from apps.usuarios.models import Sesion, TelefonoPush, Usuario
from common import roles
from common.autenticacion import crear_sesion
from common.testing import Escenario, PruebaBase, cliente_de

URL = "/api/v1/usuarios/lote/"


class LoteDeUsuariosTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.otro = Escenario("b")
        self.admin = cliente_de(self.e.admin)

    def enviar(self, accion, usuarios, estado=200, cliente=None, **extra):
        r = (cliente or self.admin).post(
            URL,
            {"accion": accion, "usuarios": [u.pk for u in usuarios], **extra},
            format="json",
        )
        self.assertEqual(r.status_code, estado, r.content)
        return r.json()

    def estado(self, usuario):
        return Usuario.objects.get(pk=usuario.pk).estado_usuario_id

    def motivos(self, datos):
        return {o["num"]: o["motivo"] for o in datos["omitidos"]}

    def test_solo_el_admin_de_la_organizacion(self):
        for usuario in (
            self.e.supervisor,
            self.e.analista,
            self.e.operador,
            self.e.plataforma,
        ):
            with self.subTest(rol=usuario.rol_id):
                self.enviar("desactivar", [self.e.operador], 403, cliente_de(usuario))
        self.assertEqual(self.estado(self.e.operador), roles.USUARIO_ACTIVO)

    def test_una_cuenta_de_otra_organizacion_rechaza_todo_el_lote(self):
        for ajeno in (self.otro.operador, self.e.plataforma):
            with self.subTest(ajeno=ajeno.correo):
                datos = self.enviar("desactivar", [self.e.operador, ajeno], 400)
                self.assertIn("usuarios", datos)
                self.assertEqual(self.estado(ajeno), roles.USUARIO_ACTIVO)
        self.assertEqual(self.estado(self.e.operador), roles.USUARIO_ACTIVO)

    def test_desactivar_cierra_sesiones_telefonos_y_avisa(self):
        segundo_admin = self.e.usuario(roles.ADMIN, "admin-2", area=None)
        _, clave = crear_sesion(self.e.operador)
        TelefonoPush.objects.create(
            usuario=self.e.operador, token_expo="ExponentPushToken[lote]", plataforma="ANDROID"
        )
        datos = self.enviar("desactivar", [self.e.operador, self.e.analista])
        self.assertEqual(datos["hechos"], [self.e.operador.pk, self.e.analista.pk])
        self.assertEqual({u["estado_usuario"] for u in datos["usuarios"]}, {"INA"})
        self.assertFalse(Sesion.objects.filter(usuario=self.e.operador).exists())
        self.assertFalse(self.e.operador.telefonos_push.exists())
        viejo = APIClient()
        viejo.credentials(HTTP_AUTHORIZATION=f"Token {clave}")
        self.assertEqual(viejo.get("/api/v1/auth/yo/").status_code, 401)
        # La sesión de quien lo pide sigue abierta y el otro administrador recibe los avisos.
        self.assertEqual(self.admin.get("/api/v1/auth/yo/").status_code, 200)
        self.assertEqual(
            Aviso.objects.filter(
                usuario=segundo_admin, titulo__startswith="Baja de usuario"
            ).count(),
            2,
        )
        self.assertEqual(
            RegistroAuditoria.objects.filter(
                recurso="usuario",
                usuario=self.e.admin,
                cambios__has_key="estado_usuario_id",
            ).count(),
            2,
        )

    def test_desactivar_omite_la_propia_y_las_inactivas(self):
        self.enviar("desactivar", [self.e.analista])
        datos = self.enviar(
            "desactivar", [self.e.admin, self.e.analista, self.e.operador]
        )
        self.assertEqual(datos["hechos"], [self.e.operador.pk])
        self.assertEqual(
            self.motivos(datos),
            {
                self.e.admin.pk: "No puedes desactivar tu propia cuenta.",
                self.e.analista.pk: "La cuenta ya está inactiva.",
            },
        )
        self.assertEqual(self.estado(self.e.admin), roles.USUARIO_ACTIVO)

    def test_activar_reactiva_inactivas_y_bloqueadas(self):
        for usuario, estado in (
            (self.e.operador, roles.USUARIO_INACTIVO),
            (self.e.analista, roles.USUARIO_BLOQUEADO),
        ):
            usuario.estado_usuario_id = estado
            usuario.save(update_fields=["estado_usuario"])
        datos = self.enviar(
            "activar", [self.e.operador, self.e.analista, self.e.supervisor]
        )
        self.assertEqual(datos["hechos"], [self.e.operador.pk, self.e.analista.pk])
        self.assertEqual(
            self.motivos(datos), {self.e.supervisor.pk: "La cuenta ya está activa."}
        )

    def test_cambiar_de_area_avisa_a_cada_persona(self):
        datos = self.enviar(
            "cambiar_area", [self.e.operador, self.e.analista], area=self.e.otra_area.pk
        )
        self.assertEqual({u["area"] for u in datos["usuarios"]}, {self.e.otra_area.pk})
        for usuario in (self.e.operador, self.e.analista):
            self.assertTrue(
                Aviso.objects.filter(
                    usuario=usuario, titulo="Cambiaron tu rol o tu área"
                ).exists()
            )

    def test_todas_las_areas_solo_para_los_roles_que_no_requieren_una(self):
        datos = self.enviar(
            "cambiar_area",
            [self.e.operador, self.e.supervisor, self.e.analista, self.e.admin],
            area=None,
        )
        self.assertEqual(datos["hechos"], [self.e.analista.pk])
        self.assertEqual(
            self.motivos(datos),
            {
                self.e.operador.pk: "Este rol requiere un área.",
                self.e.supervisor.pk: "Este rol requiere un área.",
                self.e.admin.pk: "Ya tiene todas las áreas.",
            },
        )

    def test_valida_el_area_y_la_accion(self):
        self.assertIn("area", self.enviar("cambiar_area", [self.e.operador], 400))
        self.assertIn(
            "area",
            self.enviar("cambiar_area", [self.e.operador], 400, area=self.otro.area.pk),
        )
        self.assertIn("accion", self.enviar("borrar", [self.e.operador], 400))
        self.assertIn("usuarios", self.enviar("activar", [], 400))

    def test_si_uno_falla_no_cambia_ninguno(self):
        original = views.UsuarioViewSet.perform_update

        def falla_en_el_segundo(vista, serializer):
            if serializer.instance.pk == self.e.analista.pk:
                raise RuntimeError("falla a medias")
            original(vista, serializer)

        crear_sesion(self.e.operador)
        self.admin.raise_request_exception = False
        with mock.patch.object(views.UsuarioViewSet, "perform_update", falla_en_el_segundo):
            r = self.admin.post(
                URL,
                {
                    "accion": "desactivar",
                    "usuarios": [self.e.operador.pk, self.e.analista.pk],
                },
                format="json",
            )
        self.assertEqual(r.status_code, 500)
        self.assertEqual(self.estado(self.e.operador), roles.USUARIO_ACTIVO)
        self.assertTrue(Sesion.objects.filter(usuario=self.e.operador).exists())
