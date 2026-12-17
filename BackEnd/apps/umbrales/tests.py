import importlib
from decimal import Decimal
from unittest import mock

from django.apps import apps as django_apps
from django.db import IntegrityError, transaction

from apps.auditoria.models import RegistroAuditoria
from apps.dispositivos.models import Dispositivo
from apps.organizaciones.models import TipoArea
from apps.umbrales import herencia
from apps.umbrales.models import RangoTipoArea, Umbral
from common import roles
from common.testing import Escenario, PruebaBase, cliente_de


class UmbralTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()

    def crear(self, **limites):
        datos = {"peligro_min": 20, "advertencia_min": 30, "advertencia_max": 60, "peligro_max": 70}
        return Umbral.objects.create(
            dispositivo=self.e.dispositivo,
            variable_id=roles.VARIABLE_HUMEDAD,
            configurado_por=self.e.admin,
            **{**datos, **limites},
        )

    def test_la_base_exige_el_orden_de_los_limites(self):
        invalidos = (
            {"advertencia_min": 60, "advertencia_max": 30},
            {"advertencia_min": 40, "advertencia_max": 40},  # advertencia mínima < máxima
            {"peligro_min": 35},  # peligro mínimo ≤ advertencia mínima
            {"peligro_max": 50},  # advertencia máxima ≤ peligro máximo
        )
        for limites in invalidos:
            with self.assertRaises(IntegrityError), transaction.atomic():
                self.crear(**limites)

    def test_el_peligro_puede_coincidir_con_la_advertencia(self):
        self.assertIsNotNone(self.crear(peligro_min=30, peligro_max=60).pk)

    def test_clasifica_normal_advertencia_y_peligro(self):
        umbral = self.e.umbral_temp  # advertencia 18–25, peligro 15–28
        casos = {
            18: None,
            25: None,
            22: None,
            25.5: ("ADVERTENCIA", "POR_ENCIMA"),
            28: ("ADVERTENCIA", "POR_ENCIMA"),
            28.5: ("PELIGRO", "POR_ENCIMA"),
            17: ("ADVERTENCIA", "POR_DEBAJO"),
            15: ("ADVERTENCIA", "POR_DEBAJO"),
            14.5: ("PELIGRO", "POR_DEBAJO"),
        }
        for valor, esperado in casos.items():
            self.assertEqual(umbral.clasificar(Decimal(str(valor))), esperado, valor)

    def test_un_umbral_por_variable_y_dispositivo(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Umbral.objects.create(
                dispositivo=self.e.dispositivo,
                variable_id=roles.VARIABLE_TEMPERATURA,
                configurado_por=self.e.admin,
                peligro_min=1,
                advertencia_min=2,
                advertencia_max=3,
                peligro_max=4,
            )

    def datos(self, **extra):
        base = {
            "dispositivo": self.e.dispositivo.pk,
            "variable": roles.VARIABLE_HUMEDAD,
            "peligro_min": "20",
            "advertencia_min": "30",
            "advertencia_max": "60",
            "peligro_max": "70",
        }
        return {**base, **extra}

    def test_supervisor_crea_umbrales_y_queda_registrado_quien_lo_hizo(self):
        r = cliente_de(self.e.supervisor).post("/api/v1/umbrales/", self.datos(), format="json")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["configurado_por"], self.e.supervisor.pk)

    def test_la_api_valida_el_orden_de_los_limites(self):
        r = cliente_de(self.e.admin).post(
            "/api/v1/umbrales/", self.datos(advertencia_min="65"), format="json"
        )
        self.assertEqual(r.status_code, 400)
        self.assertIn("advertencia_min", r.json())

    def test_la_api_valida_los_limites_al_modificar(self):
        r = cliente_de(self.e.supervisor).patch(
            f"/api/v1/umbrales/{self.e.umbral_temp.pk}/",
            {"peligro_max": "20"},
            format="json",
        )
        self.assertEqual(r.status_code, 400)

    def test_rechaza_umbral_duplicado(self):
        r = cliente_de(self.e.admin).post(
            "/api/v1/umbrales/", self.datos(variable=roles.VARIABLE_TEMPERATURA), format="json"
        )
        self.assertEqual(r.status_code, 400)

    def test_operador_y_analista_no_modifican_umbrales(self):
        for usuario in (self.e.operador, self.e.analista):
            r = cliente_de(usuario).post("/api/v1/umbrales/", self.datos(), format="json")
            self.assertEqual(r.status_code, 403)

    def test_el_operador_consulta_los_umbrales_de_su_dispositivo(self):
        r = cliente_de(self.e.operador).get("/api/v1/umbrales/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.json()["results"]), 1)

    def test_no_se_pueden_crear_umbrales_en_dispositivos_ajenos(self):
        otro = Escenario("b")
        r = cliente_de(self.e.admin).post(
            "/api/v1/umbrales/", self.datos(dispositivo=otro.dispositivo.pk), format="json"
        )
        self.assertEqual(r.status_code, 400)


def crear_tipo(organizacion, nombre="etapa29-tipo", **rangos):
    """Tipo propio con los rangos indicados (TEMP, HUM y AIRE por omisión)."""
    valores = {
        "TEMP": (10, 12, 20, 22),
        "HUM": (20, 25, 55, 60),
        "AIRE": (0, 0, 800, 900),
        **rangos,
    }
    tipo = TipoArea.objects.create(organizacion=organizacion, nombre=nombre)
    for variable, limites in valores.items():
        RangoTipoArea.objects.create(
            tipo_area=tipo,
            variable_id=variable,
            peligro_min=limites[0],
            advertencia_min=limites[1],
            advertencia_max=limites[2],
            peligro_max=limites[3],
        )
    return tipo


def limites_de(tipo, variable):
    rango = tipo.rangos.get(variable_id=variable)
    return (
        rango.peligro_min,
        rango.advertencia_min,
        rango.advertencia_max,
        rango.peligro_max,
    )


def limites_del_umbral(umbral):
    return (
        umbral.peligro_min,
        umbral.advertencia_min,
        umbral.advertencia_max,
        umbral.peligro_max,
    )


class TiposDeAreaModeloTests(PruebaBase):
    """29 · Modelos, catálogo global y migración de los tipos de área."""

    def setUp(self):
        self.e = Escenario()

    def test_el_catalogo_global_tiene_los_siete_tipos_con_sus_tres_variables(self):
        globales = TipoArea.objects.filter(organizacion__isnull=True)
        self.assertEqual(
            sorted(globales.values_list("nombre", flat=True)),
            sorted(
                [
                    "Cuarto frío",
                    "Escuela",
                    "Guardería",
                    "Laboratorio",
                    "Oficina",
                    "Producción de moldeo",
                    "Servidores",
                ]
            ),
        )
        for tipo in globales:
            self.assertEqual(
                sorted(tipo.rangos.values_list("variable_id", flat=True)),
                ["AIRE", "HUM", "TEMP"],
                tipo.nombre,
            )
            self.assertTrue(tipo.descripcion)

    def test_la_migracion_del_catalogo_es_idempotente(self):
        migracion = importlib.import_module(
            "apps.umbrales.migrations.0004_catalogo_tipos_area_globales"
        )
        antes = (TipoArea.objects.count(), RangoTipoArea.objects.count())
        migracion.actualizar_catalogo(django_apps, None)
        self.assertEqual((TipoArea.objects.count(), RangoTipoArea.objects.count()), antes)

    def test_el_nombre_es_unico_por_organizacion_y_entre_los_globales(self):
        TipoArea.objects.create(organizacion=self.e.organizacion, nombre="etapa29-unico")
        with self.assertRaises(IntegrityError), transaction.atomic():
            TipoArea.objects.create(organizacion=self.e.organizacion, nombre="etapa29-unico")
        TipoArea.objects.create(organizacion=None, nombre="etapa29-global-unico")
        with self.assertRaises(IntegrityError), transaction.atomic():
            TipoArea.objects.create(organizacion=None, nombre="etapa29-global-unico")

    def test_un_rango_por_variable_y_en_orden(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-rangos-modelo")
        with self.assertRaises(IntegrityError), transaction.atomic():
            RangoTipoArea.objects.create(
                tipo_area=tipo,
                variable_id="TEMP",
                peligro_min=1,
                advertencia_min=2,
                advertencia_max=3,
                peligro_max=4,
            )
        otro = crear_tipo(self.e.organizacion, nombre="etapa29-desordenado")
        with self.assertRaises(IntegrityError), transaction.atomic():
            RangoTipoArea.objects.filter(tipo_area=otro, variable_id="TEMP").update(
                advertencia_min=30, advertencia_max=20
            )

    def test_los_umbrales_existentes_quedan_personalizados(self):
        # El campo nuevo tiene default; un umbral creado sin indicarlo no se hereda.
        self.assertTrue(self.e.umbral_temp.personalizado)
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-sin-asignar")
        self.e.umbral_temp.refresh_from_db()
        self.assertEqual(limites_del_umbral(self.e.umbral_temp), (15, 18, 25, 28))
        self.assertTrue(self.e.umbral_temp.personalizado)
        self.assertIsNone(self.e.area.tipo)
        self.assertFalse(self.e.dispositivo.umbrales.filter(variable_id="HUM").exists())
        self.assertTrue(tipo.rangos.exists())


class HerenciaDeTiposDeAreaTests(PruebaBase):
    """29 · Herencia en una sola función: los cuatro disparadores, personalizado y volver."""

    def setUp(self):
        self.e = Escenario()
        self.admin = cliente_de(self.e.admin)
        self.publicar = mock.patch("apps.mediciones.mqtt.publicar_configuracion").start()
        self.addCleanup(mock.patch.stopall)

    def con_publicacion(self, peticion):
        self.publicar.reset_mock()
        with self.captureOnCommitCallbacks(execute=True):
            return peticion()

    def test_asignar_el_tipo_completa_los_umbrales_no_personalizados(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-asignar")
        self.e.umbral_temp.personalizado = False
        self.e.umbral_temp.save(update_fields=["personalizado"])
        r = self.con_publicacion(
            lambda: self.admin.patch(
                f"/api/v1/areas/{self.e.area.num}/", {"tipo": tipo.num}, format="json"
            )
        )
        self.assertEqual(r.status_code, 200, r.content)
        temp = Umbral.objects.get(dispositivo=self.e.dispositivo, variable_id="TEMP")
        self.assertEqual(limites_del_umbral(temp), limites_de(tipo, "TEMP"))
        self.assertFalse(temp.personalizado)
        self.assertEqual(temp.configurado_por, self.e.admin)
        hum = Umbral.objects.get(dispositivo=self.e.dispositivo, variable_id="HUM")
        self.assertEqual(limites_del_umbral(hum), limites_de(tipo, "HUM"))
        self.assertFalse(hum.personalizado)
        self.assertEqual(self.publicar.call_count, 1)
        self.assertEqual(self.publicar.call_args.args[0].pk, self.e.dispositivo.pk)
        self.assertTrue(
            RegistroAuditoria.objects.filter(
                accion="MODIFICAR", recurso="umbral", recurso_num=str(temp.num)
            ).exists()
        )

    def test_asignar_un_tipo_respeta_los_umbrales_personalizados(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-respeta")
        r = self.con_publicacion(
            lambda: self.admin.patch(
                f"/api/v1/areas/{self.e.area.num}/", {"tipo": tipo.num}, format="json"
            )
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.e.umbral_temp.refresh_from_db()
        self.assertEqual(limites_del_umbral(self.e.umbral_temp), (15, 18, 25, 28))
        self.assertTrue(self.e.umbral_temp.personalizado)
        # Las variables que faltaban sí se crean, ya heredadas.
        for variable in ("HUM", "AIRE"):
            umbral = self.e.dispositivo.umbrales.get(variable_id=variable)
            self.assertFalse(umbral.personalizado)
            self.assertEqual(limites_del_umbral(umbral), limites_de(tipo, variable))

    def test_la_respuesta_dice_cuantos_cambian_y_cuantos_se_conservan(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-conteo")
        r = self.con_publicacion(
            lambda: self.admin.patch(
                f"/api/v1/areas/{self.e.area.num}/", {"tipo": tipo.num}, format="json"
            )
        )
        self.assertEqual(r.status_code, 200, r.content)
        # TEMP personalizado se conserva; HUM y AIRE se crean heredados.
        self.assertEqual(
            r.json()["herencia"], {"dispositivos": 1, "umbrales": 2, "personalizados": 1}
        )

    def test_aplicar_tambien_a_los_personalizados_los_reemplaza(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-aplicar")
        r = self.con_publicacion(
            lambda: self.admin.patch(
                f"/api/v1/areas/{self.e.area.num}/",
                {"tipo": tipo.num, "aplicar_personalizados": True},
                format="json",
            )
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["herencia"]["personalizados"], 0)
        self.assertNotIn("aplicar_personalizados", r.json())
        self.e.umbral_temp.refresh_from_db()
        self.assertEqual(limites_del_umbral(self.e.umbral_temp), limites_de(tipo, "TEMP"))
        self.assertFalse(self.e.umbral_temp.personalizado)
        self.assertEqual(self.publicar.call_count, 1)

    def test_el_supervisor_no_asigna_el_tipo_403(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-super-asigna")
        cliente = cliente_de(self.e.supervisor)
        for datos in ({"tipo": tipo.num}, {"aplicar_personalizados": True}):
            r = cliente.patch(f"/api/v1/areas/{self.e.area.num}/", datos, format="json")
            self.assertEqual(r.status_code, 403, (datos, r.content))
        self.e.area.refresh_from_db()
        self.assertIsNone(self.e.area.tipo_id)

    def test_un_tipo_archivado_no_se_asigna_pero_el_area_lo_conserva(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-archivado")
        tipo.activo = False
        tipo.save(update_fields=["activo"])
        r = self.admin.patch(
            f"/api/v1/areas/{self.e.area.num}/", {"tipo": tipo.num}, format="json"
        )
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("archivado", r.json()["tipo"][0])
        # El área que ya lo tenía sigue guardando otros cambios sin perderlo.
        self.e.area.tipo = tipo
        self.e.area.save(update_fields=["tipo"])
        r = self.admin.patch(
            f"/api/v1/areas/{self.e.area.num}/",
            {"tipo": tipo.num, "descripcion": "Sigue igual"},
            format="json",
        )
        self.assertEqual(r.status_code, 200, r.content)

    def test_editar_los_rangos_del_tipo_actualiza_sus_equipos(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-editar")
        self.e.area.tipo = tipo
        self.e.area.save(update_fields=["tipo"])
        self.e.umbral_temp.personalizado = False
        self.e.umbral_temp.save(update_fields=["personalizado"])
        nuevos = {
            "rangos": [
                {
                    "variable": variable,
                    "peligro_min": str(limites[0] + 1),
                    "advertencia_min": str(limites[1] + 1),
                    "advertencia_max": str(limites[2] + 1),
                    "peligro_max": str(limites[3] + 1),
                }
                for variable, limites in (
                    ("TEMP", (10, 12, 20, 22)),
                    ("HUM", (20, 25, 55, 60)),
                    ("AIRE", (0, 0, 800, 900)),
                )
            ]
        }
        r = self.con_publicacion(
            lambda: self.admin.patch(
                f"/api/v1/tipos-area/{tipo.num}/", nuevos, format="json"
            )
        )
        self.assertEqual(r.status_code, 200, r.content)
        temp = Umbral.objects.get(dispositivo=self.e.dispositivo, variable_id="TEMP")
        self.assertEqual(limites_del_umbral(temp), (11, 13, 21, 23))
        self.assertEqual(self.publicar.call_count, 1)
        self.assertTrue(
            RegistroAuditoria.objects.filter(recurso="rangotipoarea", accion="MODIFICAR").exists()
        )

    def test_editar_los_rangos_no_toca_los_personalizados(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-editar-respeta")
        self.e.area.tipo = tipo
        self.e.area.save(update_fields=["tipo"])
        r = self.con_publicacion(
            lambda: self.admin.patch(
                f"/api/v1/tipos-area/{tipo.num}/",
                {
                    "rangos": [
                        {
                            "variable": "TEMP",
                            "peligro_min": "11",
                            "advertencia_min": "13",
                            "advertencia_max": "21",
                            "peligro_max": "23",
                        }
                    ]
                },
                format="json",
            )
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.e.umbral_temp.refresh_from_db()
        self.assertEqual(limites_del_umbral(self.e.umbral_temp), (15, 18, 25, 28))
        self.assertTrue(self.e.umbral_temp.personalizado)
        # El rango de TEMP cambió: el umbral personalizado no se publicó.
        self.assertEqual(self.publicar.call_count, 0)

    def test_mover_el_dispositivo_de_area_toma_el_tipo_del_destino(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-mover")
        self.e.otra_area.tipo = tipo
        self.e.otra_area.save(update_fields=["tipo"])
        self.e.umbral_temp.personalizado = False
        self.e.umbral_temp.save(update_fields=["personalizado"])
        r = self.con_publicacion(
            lambda: self.admin.patch(
                f"/api/v1/dispositivos/{self.e.dispositivo.num}/",
                {"area": self.e.otra_area.num},
                format="json",
            )
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.e.dispositivo.refresh_from_db()
        self.assertEqual(self.e.dispositivo.area, self.e.otra_area)
        temp = Umbral.objects.get(dispositivo=self.e.dispositivo, variable_id="TEMP")
        self.assertEqual(limites_del_umbral(temp), limites_de(tipo, "TEMP"))
        self.assertFalse(temp.personalizado)
        self.assertEqual(self.publicar.call_count, 1)

    def test_dar_de_alta_un_dispositivo_en_un_area_con_tipo(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-alta")
        self.e.area.tipo = tipo
        self.e.area.save(update_fields=["tipo"])
        r = self.con_publicacion(
            lambda: self.admin.post(
                "/api/v1/dispositivos/",
                {
                    "area": self.e.area.num,
                    "nombre": "Núcleo etapa29",
                    "codigo_mqtt": "ETAPA29-ALTA",
                    "intervalo_muestreo_seg": 60,
                },
                format="json",
            )
        )
        self.assertEqual(r.status_code, 201, r.content)
        nuevo = Dispositivo.objects.get(pk=r.json()["num"])
        self.assertEqual(nuevo.umbrales.count(), 3)
        for variable in ("TEMP", "HUM", "AIRE"):
            umbral = nuevo.umbrales.get(variable_id=variable)
            self.assertFalse(umbral.personalizado)
            self.assertEqual(limites_del_umbral(umbral), limites_de(tipo, variable))
            self.assertEqual(umbral.configurado_por, self.e.admin)
        self.assertEqual(self.publicar.call_count, 1)
        self.assertEqual(self.publicar.call_args.args[0].pk, nuevo.pk)

    def test_volver_al_tipo_devuelve_el_umbral(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-volver")
        self.e.area.tipo = tipo
        self.e.area.save(update_fields=["tipo"])
        self.e.umbral_temp.peligro_min = 11
        self.e.umbral_temp.advertencia_min = 13
        self.e.umbral_temp.advertencia_max = 21
        self.e.umbral_temp.peligro_max = 23
        self.e.umbral_temp.personalizado = True
        self.e.umbral_temp.save()
        r = self.con_publicacion(
            lambda: self.admin.post(
                f"/api/v1/umbrales/{self.e.umbral_temp.num}/volver-al-tipo/"
            )
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["personalizado"], False)
        self.e.umbral_temp.refresh_from_db()
        self.assertEqual(limites_del_umbral(self.e.umbral_temp), limites_de(tipo, "TEMP"))
        self.assertFalse(self.e.umbral_temp.personalizado)
        self.assertEqual(self.publicar.call_count, 1)

    def test_volver_al_tipo_sin_tipo_o_sin_rango_responde_400(self):
        r = self.admin.post(f"/api/v1/umbrales/{self.e.umbral_temp.num}/volver-al-tipo/")
        self.assertEqual(r.status_code, 400)
        tipo = TipoArea.objects.create(
            organizacion=self.e.organizacion, nombre="etapa29-solo-temp"
        )
        RangoTipoArea.objects.create(
            tipo_area=tipo,
            variable_id="TEMP",
            peligro_min=10,
            advertencia_min=12,
            advertencia_max=20,
            peligro_max=22,
        )
        self.e.area.tipo = tipo
        self.e.area.save(update_fields=["tipo"])
        hum = Umbral.objects.create(
            dispositivo=self.e.dispositivo,
            variable_id="HUM",
            configurado_por=self.e.admin,
            peligro_min=20,
            advertencia_min=25,
            advertencia_max=55,
            peligro_max=60,
        )
        r = self.admin.post(f"/api/v1/umbrales/{hum.num}/volver-al-tipo/")
        self.assertEqual(r.status_code, 400)

    def test_el_umbral_dice_su_origen_y_si_puede_volver(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-origen")
        self.e.area.tipo = tipo
        self.e.area.save(update_fields=["tipo"])
        self.e.umbral_temp.personalizado = False
        self.e.umbral_temp.save(update_fields=["personalizado"])
        Umbral.objects.create(
            dispositivo=self.e.dispositivo,
            variable_id="HUM",
            configurado_por=self.e.admin,
            peligro_min=20,
            advertencia_min=25,
            advertencia_max=55,
            peligro_max=60,
            personalizado=True,
        )
        umbrales = {
            u["variable"]: u
            for u in self.admin.get(
                f"/api/v1/umbrales/?dispositivo={self.e.dispositivo.num}"
            ).json()["results"]
        }
        self.assertFalse(umbrales["TEMP"]["personalizado"])
        self.assertEqual(umbrales["TEMP"]["tipo_area"], tipo.num)
        self.assertEqual(umbrales["TEMP"]["tipo_area_nombre"], "etapa29-origen")
        self.assertTrue(umbrales["TEMP"]["puede_volver"])
        self.assertTrue(umbrales["HUM"]["personalizado"])
        self.assertTrue(umbrales["HUM"]["puede_volver"])
        # Un tipo sin el rango de la variable no se puede «volver» a él.
        tipo_sin_aire = TipoArea.objects.create(
            organizacion=self.e.organizacion, nombre="etapa29-sin-aire"
        )
        RangoTipoArea.objects.create(
            tipo_area=tipo_sin_aire,
            variable_id="TEMP",
            peligro_min=10,
            advertencia_min=12,
            advertencia_max=20,
            peligro_max=22,
        )
        self.e.area.tipo = tipo_sin_aire
        self.e.area.save(update_fields=["tipo"])
        aire = Umbral.objects.create(
            dispositivo=self.e.dispositivo,
            variable_id="AIRE",
            configurado_por=self.e.admin,
            peligro_min=0,
            advertencia_min=0,
            advertencia_max=800,
            peligro_max=900,
        )
        r = self.admin.get(f"/api/v1/umbrales/{aire.num}/")
        self.assertFalse(r.json()["puede_volver"])
        self.assertEqual(r.json()["tipo_area_nombre"], "etapa29-sin-aire")

    def test_el_alcance_avisa_cuantos_cambian_antes_de_aplicar(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-alcance")
        # El área aún no tiene el tipo: se cuenta lo que cambiaría al asignarlo.
        r = self.admin.get(
            f"/api/v1/areas/{self.e.area.num}/alcance-tipo/?tipo={tipo.num}"
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["dispositivos"], 1)
        self.assertEqual(r.json()["umbrales"], 2)  # TEMP es personalizado; HUM y AIRE faltan
        self.assertEqual(r.json()["personalizados"], 1)
        # Con el tipo ya aplicado y TEMP personalizado, el borrador de HUM cambia un umbral.
        self.e.area.tipo = tipo
        self.e.area.save(update_fields=["tipo"])
        herencia.aplicar_tipo_area(self.e.area, self.e.admin, tipo=tipo)
        r = self.admin.get(f"/api/v1/tipos-area/{tipo.num}/alcance/")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["umbrales"], 0)
        self.assertEqual(r.json()["personalizados"], 1)
        r = self.admin.post(
            f"/api/v1/tipos-area/{tipo.num}/alcance/",
            {
                "rangos": [
                    {
                        "variable": "TEMP",
                        "peligro_min": "10",
                        "advertencia_min": "12",
                        "advertencia_max": "20",
                        "peligro_max": "22",
                    },
                    {
                        "variable": "HUM",
                        "peligro_min": "21",
                        "advertencia_min": "26",
                        "advertencia_max": "56",
                        "peligro_max": "61",
                    },
                    {
                        "variable": "AIRE",
                        "peligro_min": "0",
                        "advertencia_min": "0",
                        "advertencia_max": "800",
                        "peligro_max": "900",
                    },
                ]
            },
            format="json",
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["dispositivos"], 1)
        self.assertEqual(r.json()["umbrales"], 1)
        self.assertEqual(r.json()["personalizados"], 1)

    def test_editar_los_rangos_publica_una_vez_por_equipo(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-dos-equipos")
        self.e.area.tipo = tipo
        self.e.area.save(update_fields=["tipo"])
        herencia.aplicar_tipo_area(self.e.area, self.e.admin, tipo=tipo)
        segundo = Dispositivo.objects.create(
            area=self.e.area,
            nombre="Núcleo etapa29 segundo",
            codigo_mqtt="ETAPA29-SEGUNDO",
            registrado_por=self.e.admin,
        )
        herencia.aplicar_tipo_area(self.e.area, self.e.admin, tipo=tipo)
        r = self.con_publicacion(
            lambda: self.admin.patch(
                f"/api/v1/tipos-area/{tipo.num}/",
                {
                    "rangos": [
                        {
                            "variable": "AIRE",
                            "peligro_min": "0",
                            "advertencia_min": "0",
                            "advertencia_max": "850",
                            "peligro_max": "950",
                        }
                    ]
                },
                format="json",
            )
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(self.publicar.call_count, 2)
        pks = {llamada.args[0].pk for llamada in self.publicar.call_args_list}
        self.assertEqual(pks, {self.e.dispositivo.pk, segundo.pk})

    def test_el_supervisor_puede_volver_pero_no_editar_tipos(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-super-volver")
        self.e.area.tipo = tipo
        self.e.area.save(update_fields=["tipo"])
        cliente = cliente_de(self.e.supervisor)
        r = cliente.post(f"/api/v1/tipos-area/{tipo.num}/duplicar/", {}, format="json")
        self.assertEqual(r.status_code, 403)
        r = cliente.patch(f"/api/v1/tipos-area/{tipo.num}/", {"activo": False}, format="json")
        self.assertEqual(r.status_code, 403)
        with self.captureOnCommitCallbacks(execute=True):
            r = cliente.post(f"/api/v1/umbrales/{self.e.umbral_temp.num}/volver-al-tipo/")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertFalse(r.json()["personalizado"])

    def test_el_operador_no_puede_volver_al_tipo(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-oper")
        self.e.area.tipo = tipo
        self.e.area.save(update_fields=["tipo"])
        r = cliente_de(self.e.operador).post(
            f"/api/v1/umbrales/{self.e.umbral_temp.num}/volver-al-tipo/"
        )
        self.assertEqual(r.status_code, 403)

    def test_volver_al_tipo_marca_no_personalizado_aunque_los_valores_coincidan(self):
        tipo = crear_tipo(self.e.organizacion, nombre="etapa29-volver-igual")
        self.e.area.tipo = tipo
        self.e.area.save(update_fields=["tipo"])
        self.e.umbral_temp.peligro_min = 10
        self.e.umbral_temp.advertencia_min = 12
        self.e.umbral_temp.advertencia_max = 20
        self.e.umbral_temp.peligro_max = 22
        self.e.umbral_temp.personalizado = True
        self.e.umbral_temp.save()
        r = self.con_publicacion(
            lambda: self.admin.post(
                f"/api/v1/umbrales/{self.e.umbral_temp.num}/volver-al-tipo/"
            )
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertFalse(r.json()["personalizado"])
        self.e.umbral_temp.refresh_from_db()
        self.assertFalse(self.e.umbral_temp.personalizado)
        self.assertEqual(limites_del_umbral(self.e.umbral_temp), limites_de(tipo, "TEMP"))

class MigracionCatalogoGlobalTests(PruebaBase):
    """La migración de datos mueve áreas, copia tipos propios y recalcula solo los heredados."""

    def setUp(self):
        from apps.organizaciones.models import Area

        self.e = Escenario()
        self.otro = Escenario("b")
        # Dejar el catálogo anterior como estaba antes de la migración.
        TipoArea.objects.filter(organizacion__isnull=True).delete()
        migracion_vieja = importlib.import_module(
            "apps.umbrales.migrations.0003_catalogo_tipos_area"
        )
        migracion_vieja.cargar_tipos(django_apps, None)
        self.migracion = importlib.import_module(
            "apps.umbrales.migrations.0004_catalogo_tipos_area_globales"
        )

        def global_viejo(nombre):
            return TipoArea.objects.get(organizacion__isnull=True, nombre=nombre)

        self.area_aula = Area.objects.create(
            organizacion=self.e.organizacion,
            nombre="Aula 1",
            tipo=global_viejo("Aula o guardería"),
        )
        self.area_prod = Area.objects.create(
            organizacion=self.e.organizacion,
            nombre="Planta",
            tipo=global_viejo("Producción"),
        )
        self.area_cons = Area.objects.create(
            organizacion=self.e.organizacion,
            nombre="Consultorio 1",
            tipo=global_viejo("Consultorio"),
        )
        self.area_alm = Area.objects.create(
            organizacion=self.e.organizacion,
            nombre="Bodega",
            tipo=global_viejo("Almacén"),
        )
        self.area_cons_otra = Area.objects.create(
            organizacion=self.otro.organizacion,
            nombre="Consultorio b",
            tipo=global_viejo("Consultorio"),
        )
        self.disp_aula = Dispositivo.objects.create(
            area=self.area_aula,
            nombre="Nodo aula",
            codigo_mqtt="MIG-AULA",
            registrado_por=self.e.admin,
        )
        self.disp_prod = Dispositivo.objects.create(
            area=self.area_prod,
            nombre="Nodo planta",
            codigo_mqtt="MIG-PROD",
            registrado_por=self.e.admin,
        )
        self.disp_cons = Dispositivo.objects.create(
            area=self.area_cons,
            nombre="Nodo consultorio",
            codigo_mqtt="MIG-CONS",
            registrado_por=self.e.admin,
        )
        # Heredados con los rangos viejos del tipo.
        self.umbral_hum = Umbral.objects.create(
            dispositivo=self.disp_aula,
            variable_id="HUM",
            configurado_por=self.e.admin,
            personalizado=False,
            peligro_min=30,
            advertencia_min=35,
            advertencia_max=57,
            peligro_max=60,
        )
        self.personalizado = Umbral.objects.create(
            dispositivo=self.disp_aula,
            variable_id="TEMP",
            configurado_por=self.e.admin,
            personalizado=True,
            peligro_min=10,
            advertencia_min=12,
            advertencia_max=20,
            peligro_max=22,
        )
        self.umbral_prod = Umbral.objects.create(
            dispositivo=self.disp_prod,
            variable_id="TEMP",
            configurado_por=self.e.admin,
            personalizado=False,
            peligro_min=18,
            advertencia_min=20,
            advertencia_max=Decimal("26.5"),
            peligro_max=28,
        )
        self.umbral_cons = Umbral.objects.create(
            dispositivo=self.disp_cons,
            variable_id="TEMP",
            configurado_por=self.e.admin,
            personalizado=False,
            peligro_min=19,
            advertencia_min=21,
            advertencia_max=25,
            peligro_max=27,
        )

    def test_mueve_areas_crea_copias_y_recalcula_solo_los_heredados(self):
        self.migracion.actualizar_catalogo(django_apps, None)

        nombres = sorted(
            TipoArea.objects.filter(organizacion__isnull=True).values_list("nombre", flat=True)
        )
        self.assertEqual(
            nombres,
            sorted(
                [
                    "Cuarto frío",
                    "Escuela",
                    "Guardería",
                    "Laboratorio",
                    "Oficina",
                    "Producción de moldeo",
                    "Servidores",
                ]
            ),
        )
        self.assertEqual(
            TipoArea.objects.filter(
                organizacion__isnull=True,
                nombre__in=["Aula o guardería", "Producción", "Consultorio", "Almacén"],
            ).count(),
            0,
        )
        rangos_esperados = {
            "Escuela": (
                ("TEMP", (18, 20, 26, 28)),
                ("HUM", (30, 35, 60, 65)),
                ("AIRE", (0, 0, 900, 1000)),
            ),
            "Guardería": (
                ("TEMP", (20, 21, 25, 27)),
                ("HUM", (35, 40, 55, 60)),
                ("AIRE", (0, 0, 800, 1000)),
            ),
            "Oficina": (
                ("TEMP", (18, 20, 26, 28)),
                ("HUM", (30, 35, 60, 65)),
                ("AIRE", (0, 0, 900, 1000)),
            ),
            "Laboratorio": (
                ("TEMP", (16, 18, 24, 26)),
                ("HUM", (35, 38, 57, 60)),
                ("AIRE", (0, 0, 900, 1000)),
            ),
            "Servidores": (
                ("TEMP", (15, 18, 27, 32)),
                ("HUM", (20, 30, 60, 70)),
                ("AIRE", (0, 0, 1000, 1500)),
            ),
            "Cuarto frío": (
                ("TEMP", (0, 2, 8, 10)),
                ("HUM", (40, 50, 70, 80)),
                ("AIRE", (0, 0, 1000, 1500)),
            ),
            "Producción de moldeo": (
                ("TEMP", (16, 18, 28, 32)),
                ("HUM", (30, 40, 60, 70)),
                ("AIRE", (0, 0, 1000, 1500)),
            ),
        }
        for nombre, esperados in rangos_esperados.items():
            tipo = TipoArea.objects.get(organizacion__isnull=True, nombre=nombre)
            for variable, limites in esperados:
                self.assertEqual(
                    tuple(Decimal(v) for v in limites_de(tipo, variable)),
                    tuple(Decimal(str(v)) for v in limites),
                    (nombre, variable),
                )

        self.area_aula.refresh_from_db()
        self.assertEqual(self.area_aula.tipo.nombre, "Escuela")
        self.area_prod.refresh_from_db()
        self.assertEqual(self.area_prod.tipo.nombre, "Producción de moldeo")

        # Copias propias con los mismos rangos que el global viejo.
        for area, organizacion in (
            (self.area_cons, self.e.organizacion),
            (self.area_cons_otra, self.otro.organizacion),
        ):
            area.refresh_from_db()
            self.assertEqual(area.tipo.nombre, "Consultorio")
            self.assertEqual(area.tipo.organizacion_id, organizacion.pk)
            self.assertEqual(limites_de(area.tipo, "TEMP"), (19, 21, 25, 27))
            self.assertEqual(limites_de(area.tipo, "AIRE"), (0, 0, 1000, 1500))
        self.area_alm.refresh_from_db()
        self.assertEqual(self.area_alm.tipo.nombre, "Almacén")
        self.assertEqual(self.area_alm.tipo.organizacion_id, self.e.organizacion.pk)
        self.assertEqual(limites_de(self.area_alm.tipo, "TEMP"), (10, 15, 30, 35))
        # La organización sin áreas de Almacén no recibe copia.
        self.assertFalse(
            TipoArea.objects.filter(organizacion=self.otro.organizacion, nombre="Almacén").exists()
        )

        self.umbral_hum.refresh_from_db()
        self.assertEqual(limites_del_umbral(self.umbral_hum), (30, 35, 60, 65))
        self.assertFalse(self.umbral_hum.personalizado)
        # Se crea el umbral heredado que faltaba (AIRE) y no se toca el personalizado.
        aire = Umbral.objects.get(dispositivo=self.disp_aula, variable_id="AIRE")
        self.assertEqual(limites_del_umbral(aire), (0, 0, 900, 1000))
        self.assertFalse(aire.personalizado)
        self.personalizado.refresh_from_db()
        self.assertEqual(limites_del_umbral(self.personalizado), (10, 12, 20, 22))
        self.assertTrue(self.personalizado.personalizado)
        self.umbral_prod.refresh_from_db()
        self.assertEqual(limites_del_umbral(self.umbral_prod), (16, 18, 28, 32))
        self.assertFalse(self.umbral_prod.personalizado)
        self.umbral_cons.refresh_from_db()
        self.assertEqual(limites_del_umbral(self.umbral_cons), (19, 21, 25, 27))

        # Volver a correrla no duplica copias ni tipos.
        antes = (TipoArea.objects.count(), RangoTipoArea.objects.count())
        self.migracion.actualizar_catalogo(django_apps, None)
        self.assertEqual((TipoArea.objects.count(), RangoTipoArea.objects.count()), antes)

    def test_el_reverso_restaura_el_catalogo_y_las_areas(self):
        self.migracion.actualizar_catalogo(django_apps, None)
        self.migracion.restaurar_catalogo(django_apps, None)
        nombres = sorted(
            TipoArea.objects.filter(organizacion__isnull=True).values_list("nombre", flat=True)
        )
        self.assertEqual(
            nombres,
            sorted(
                [
                    "Almacén",
                    "Aula o guardería",
                    "Consultorio",
                    "Cuarto frío",
                    "Laboratorio",
                    "Oficina",
                    "Producción",
                ]
            ),
        )
        self.area_aula.refresh_from_db()
        self.assertEqual(self.area_aula.tipo.nombre, "Aula o guardería")
        self.area_prod.refresh_from_db()
        self.assertEqual(self.area_prod.tipo.nombre, "Producción")
        self.area_cons.refresh_from_db()
        self.assertIsNone(self.area_cons.tipo.organizacion_id)
        self.assertEqual(self.area_cons.tipo.nombre, "Consultorio")
        self.assertFalse(
            TipoArea.objects.filter(organizacion=self.e.organizacion, nombre="Consultorio").exists()
        )
        self.umbral_hum.refresh_from_db()
        self.assertEqual(limites_del_umbral(self.umbral_hum), (30, 35, 57, 60))
        self.personalizado.refresh_from_db()
        self.assertEqual(limites_del_umbral(self.personalizado), (10, 12, 20, 22))

    def test_no_pisa_un_tipo_propio_con_el_mismo_nombre_y_el_reverso_lo_conserva(self):
        from apps.organizaciones.models import Area

        # La otra organización ya tenía un «Consultorio» propio con otros rangos.
        propio = TipoArea.objects.create(
            organizacion=self.otro.organizacion, nombre="Consultorio", descripcion="Nuestro"
        )
        RangoTipoArea.objects.create(
            tipo_area=propio,
            variable_id="TEMP",
            peligro_min=5,
            advertencia_min=6,
            advertencia_max=7,
            peligro_max=8,
        )
        self.migracion.actualizar_catalogo(django_apps, None)

        self.area_cons_otra.refresh_from_db()
        self.assertEqual(self.area_cons_otra.tipo.nombre, "Consultorio (Núcleo)")
        self.assertEqual(self.area_cons_otra.tipo.organizacion_id, self.otro.organizacion.pk)
        self.assertEqual(limites_de(self.area_cons_otra.tipo, "TEMP"), (19, 21, 25, 27))
        self.assertEqual(limites_de(propio, "TEMP"), (5, 6, 7, 8))

        # Áreas creadas después de la migración con los tipos nuevos.
        bebes = Area.objects.create(
            organizacion=self.e.organizacion,
            nombre="Sala bebés",
            tipo=TipoArea.objects.get(organizacion__isnull=True, nombre="Guardería"),
        )
        site = Area.objects.create(
            organizacion=self.e.organizacion,
            nombre="Site",
            tipo=TipoArea.objects.get(organizacion__isnull=True, nombre="Servidores"),
        )
        self.migracion.restaurar_catalogo(django_apps, None)

        self.assertTrue(TipoArea.objects.filter(pk=propio.pk).exists())
        self.assertFalse(
            TipoArea.objects.filter(
                organizacion=self.otro.organizacion, nombre="Consultorio (Núcleo)"
            ).exists()
        )
        self.area_cons_otra.refresh_from_db()
        self.assertIsNone(self.area_cons_otra.tipo.organizacion_id)
        bebes.refresh_from_db()
        self.assertEqual(bebes.tipo.nombre, "Aula o guardería")
        site.refresh_from_db()
        self.assertEqual(site.tipo.nombre, "Servidores")
