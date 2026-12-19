"""POST /dispositivos/lote/: mover de área y asignar encargados a varios dispositivos."""

from unittest import mock

from apps.auditoria.models import RegistroAuditoria
from apps.dispositivos import views
from apps.dispositivos.models import Dispositivo
from apps.organizaciones.models import TipoArea
from apps.umbrales.models import RangoTipoArea, Umbral
from common import roles
from common.lotes import MAXIMO_POR_LOTE
from common.testing import Escenario, PruebaBase, cliente_de

URL = "/api/v1/dispositivos/lote/"


class LoteDeDispositivosBase(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.otro = Escenario("b")
        self.admin = cliente_de(self.e.admin)
        self.uno = self.e.dispositivo
        self.dos = self.nodo("dos", self.e.area)

    def nodo(self, alias, area):
        return Dispositivo.objects.create(
            area=area,
            nombre=f"Nodo {alias}",
            codigo_mqtt=f"NUC-{alias.upper()}",
            registrado_por=self.e.admin,
        )

    def enviar(self, estado=200, cliente=None, **cuerpo):
        r = (cliente or self.admin).post(URL, cuerpo, format="json")
        self.assertEqual(r.status_code, estado, r.content)
        return r.json()

    def mover(self, dispositivos, area, **extra):
        nums = [d.pk for d in dispositivos]
        return self.enviar(accion="mover_area", dispositivos=nums, area=area.pk, **extra)

    def asignar(self, dispositivos, usuarios, estado=200, **extra):
        return self.enviar(
            estado,
            accion="encargados",
            dispositivos=[d.pk for d in dispositivos],
            encargados=[u.pk for u in usuarios],
            **extra,
        )

    def encargados(self, dispositivo):
        return list(
            dispositivo.asignaciones_encargado.order_by("num").values_list("usuario_id", flat=True)
        )


class PermisosDelLoteTests(LoteDeDispositivosBase):
    def test_solo_el_admin_de_la_organizacion(self):
        cuerpo = {
            "accion": "mover_area",
            "dispositivos": [self.uno.pk],
            "area": self.e.otra_area.pk,
        }
        for usuario in (
            self.e.supervisor,
            self.e.analista,
            self.e.operador,
            self.e.plataforma,
        ):
            with self.subTest(rol=usuario.rol_id):
                self.enviar(403, cliente_de(usuario), **cuerpo)
        self.uno.refresh_from_db()
        self.assertEqual(self.uno.area_id, self.e.area.pk)

    def test_un_equipo_de_otra_organizacion_rechaza_todo_el_lote(self):
        ajeno = self.otro.dispositivo
        datos = self.enviar(
            400,
            accion="mover_area",
            dispositivos=[self.uno.pk, ajeno.pk],
            area=self.e.otra_area.pk,
        )
        self.assertIn("dispositivos", datos)
        self.uno.refresh_from_db()
        ajeno.refresh_from_db()
        self.assertEqual(self.uno.area_id, self.e.area.pk)
        self.assertEqual(ajeno.area_id, self.otro.area.pk)

    def test_un_area_o_encargado_de_otra_organizacion_no_sirve(self):
        datos = self.enviar(
            400, accion="mover_area", dispositivos=[self.uno.pk], area=self.otro.area.pk
        )
        self.assertIn("area", datos)
        self.assertIn("encargados", self.asignar([self.uno], [self.otro.operador], 400))

    def test_valida_la_entrada(self):
        base = {"accion": "mover_area", "dispositivos": [self.uno.pk], "area": self.e.area.pk}
        casos = (
            ("accion", {"accion": "borrar"}),
            ("dispositivos", {"dispositivos": []}),
            ("dispositivos", {"dispositivos": "x"}),
            ("dispositivos", {"dispositivos": [True]}),
            ("dispositivos", {"dispositivos": list(range(1, MAXIMO_POR_LOTE + 2))}),
            ("encargados", {"accion": "encargados"}),
            ("encargados", {"accion": "encargados", "encargados": []}),
            ("modo", {"accion": "encargados", "encargados": [1], "modo": "otro"}),
        )
        for campo, cambios in casos:
            with self.subTest(cambios=str(cambios)[:60]):
                self.assertIn(campo, self.enviar(400, **{**base, **cambios}))
        sin_area = {k: v for k, v in base.items() if k != "area"}
        self.assertIn("area", self.enviar(400, **sin_area))


class MoverVariosTests(LoteDeDispositivosBase):
    def test_mueve_con_los_mismos_efectos_que_uno_por_uno(self):
        tipo = TipoArea.objects.create(organizacion=self.e.organizacion, nombre="destino-lote")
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
        self.e.area.puente_nico = self.uno
        self.e.area.save(update_fields=["puente_nico"])
        Umbral.objects.filter(pk=self.e.umbral_temp.pk).update(personalizado=False)

        datos = self.mover([self.uno, self.dos], self.e.otra_area)

        self.assertEqual(datos["hechos"], [self.uno.pk, self.dos.pk])
        self.assertEqual(datos["omitidos"], [])
        self.assertEqual({d["area"] for d in datos["dispositivos"]}, {self.e.otra_area.pk})
        # Los encargados que no son del área nueva dejan de serlo.
        self.assertEqual([d["encargados"] for d in datos["dispositivos"]], [[], []])
        self.assertEqual(self.encargados(self.uno), [])
        # El área anterior suelta su ESP de Nico y los dos equipos heredan el tipo nuevo.
        self.e.area.refresh_from_db()
        self.assertIsNone(self.e.area.puente_nico_id)
        self.assertEqual(
            set(Umbral.objects.filter(variable_id="TEMP").exclude(
                dispositivo=self.otro.dispositivo
            ).values_list("dispositivo_id", "peligro_max")),
            {(self.uno.pk, 8), (self.dos.pk, 8)},
        )
        # Queda en la bitácora quién movió cada equipo.
        self.assertEqual(
            RegistroAuditoria.objects.filter(
                recurso="dispositivo", usuario=self.e.admin, cambios__has_key="area_id"
            ).count(),
            2,
        )

    def test_conserva_al_encargado_que_ya_es_del_area_nueva(self):
        self.e.operador.area = self.e.otra_area
        self.e.operador.save(update_fields=["area"])
        self.mover([self.uno], self.e.otra_area)
        self.assertEqual(self.encargados(self.uno), [self.e.operador.pk])

    def test_omite_con_motivo_los_que_ya_estan(self):
        tres = self.nodo("tres", self.e.otra_area)
        datos = self.mover([tres, self.uno], self.e.otra_area)
        self.assertEqual(datos["hechos"], [self.uno.pk])
        self.assertEqual(
            datos["omitidos"],
            [{"num": tres.pk, "nombre": "Nodo tres", "motivo": "Ya está en Otra a."}],
        )

    def test_si_uno_falla_no_se_mueve_ninguno(self):
        original = views.mover_a_area

        def falla_en_el_segundo(dispositivo, area, actor):
            if dispositivo.pk == self.dos.pk:
                raise RuntimeError("falla a medias")
            original(dispositivo, area, actor)

        self.admin.raise_request_exception = False
        with mock.patch.object(views, "mover_a_area", falla_en_el_segundo):
            r = self.admin.post(
                URL,
                {
                    "accion": "mover_area",
                    "dispositivos": [self.uno.pk, self.dos.pk],
                    "area": self.e.otra_area.pk,
                },
                format="json",
            )
        self.assertEqual(r.status_code, 500)
        self.uno.refresh_from_db()
        self.assertEqual(self.uno.area_id, self.e.area.pk)
        self.assertEqual(self.encargados(self.uno), [self.e.operador.pk])


class EncargadosDeVariosTests(LoteDeDispositivosBase):
    def test_agregar_es_lo_normal_y_conserva_a_los_que_ya_estan(self):
        datos = self.asignar([self.uno, self.dos], [self.e.supervisor])
        self.assertEqual(datos["hechos"], [self.uno.pk, self.dos.pk])
        self.assertEqual(
            self.encargados(self.uno), [self.e.operador.pk, self.e.supervisor.pk]
        )
        self.assertEqual(self.encargados(self.dos), [self.e.supervisor.pk])
        nombres = {d["num"]: len(d["encargados"]) for d in datos["dispositivos"]}
        self.assertEqual(nombres, {self.uno.pk: 2, self.dos.pk: 1})

    def test_reemplazar_deja_solo_a_los_elegidos(self):
        self.asignar([self.uno, self.dos], [self.e.supervisor], modo="reemplazar")
        self.assertEqual(self.encargados(self.uno), [self.e.supervisor.pk])
        self.assertEqual(self.encargados(self.dos), [self.e.supervisor.pk])

    def test_omite_los_que_ya_los_tenian(self):
        datos = self.asignar([self.uno, self.dos], [self.e.operador])
        self.assertEqual(datos["hechos"], [self.dos.pk])
        self.assertEqual(
            [(o["num"], o["motivo"]) for o in datos["omitidos"]],
            [(self.uno.pk, "Ya tenía esos encargados.")],
        )

    def test_el_encargado_debe_servir_para_todos(self):
        tres = self.nodo("tres", self.e.otra_area)
        inactivo = self.e.usuario(roles.OPERADOR, "oper-ina")
        inactivo.estado_usuario_id = roles.USUARIO_INACTIVO
        inactivo.save(update_fields=["estado_usuario"])
        for dispositivos, usuario in (
            ([self.dos, tres], self.e.supervisor),
            ([self.dos], self.e.analista),
            ([self.dos], inactivo),
        ):
            with self.subTest(usuario=usuario.correo):
                self.assertIn("encargados", self.asignar(dispositivos, [usuario], 400))
        self.assertEqual(self.encargados(self.dos), [])
