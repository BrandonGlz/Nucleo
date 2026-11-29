"""Pruebas de las migraciones de datos de Analítica (7.5 y 7.6)."""

import copy
import importlib

from django.apps import apps as django_apps

from apps.analitica.models import TableroAnalitica, VersionTablero
from common.testing import Escenario, PruebaBase

MIGRACION_VARIABLES = importlib.import_module(
    "apps.analitica.migrations.0003_variables_tarjeta"
)
MIGRACION_ESQUEMA = importlib.import_module("apps.analitica.migrations.0004_esquema_2")


def _tarjeta(id_tarjeta, tipo, x, y, w, h, **opciones):
    return {
        "id": id_tarjeta,
        "tipo": tipo,
        "x": x,
        "y": y,
        "w": w,
        "h": h,
        "titulo": id_tarjeta,
        "opciones": opciones,
    }


def _conf(tarjetas, variable="HUM"):
    return {
        "esquema": 1,
        "filtros": {"periodo": "7d", "variable": variable},
        "paginas": [{"id": "p1", "nombre": "Resumen", "tarjetas": tarjetas}],
    }


class MigracionVariablesTests(PruebaBase):
    """7.5 · La variable del filtro global pasa a cada tarjeta y sale de ``filtros``."""

    def _migrar(self, tarjetas, variable="HUM"):
        return MIGRACION_VARIABLES.migrar_conf(_conf(tarjetas, variable))

    def test_las_tarjetas_que_admiten_todas_la_conservan(self):
        conf = self._migrar(
            [
                _tarjeta("t1", "kpi", 0, 0, 2, 1, indicador="alertas", variable="filtro"),
                _tarjeta("t2", "kpi", 2, 0, 2, 1, indicador="cumplimiento", variable="filtro"),
                _tarjeta("t3", "barras", 0, 1, 4, 2, metrica="lecturas", variable="filtro"),
                _tarjeta("t4", "ranking", 4, 1, 4, 2, metrica="alertas", variable="filtro"),
                _tarjeta(
                    "t5", "mapa_calor", 0, 3, 4, 2, variable="filtro", alertas=True
                ),
            ]
        )
        variables = [t["opciones"]["variable"] for t in conf["paginas"][0]["tarjetas"]]
        self.assertEqual(variables, ["todas", "todas", "todas", "todas", "todas"])

    def test_las_tarjetas_con_unidad_toman_la_variable_del_tablero(self):
        conf = self._migrar(
            [
                _tarjeta("t1", "kpi", 0, 0, 2, 1, indicador="promedio", variable="filtro"),
                _tarjeta("t2", "tendencia", 0, 1, 4, 2, variable="filtro"),
                _tarjeta("t3", "barras", 0, 3, 4, 2, metrica="disponibilidad", variable="filtro"),
                _tarjeta("t4", "medidor", 0, 5, 2, 2, variable="filtro"),
                _tarjeta("t5", "mapa_calor", 2, 5, 4, 2, variable="filtro", alertas=False),
            ],
            variable="AIRE",
        )
        variables = [t["opciones"]["variable"] for t in conf["paginas"][0]["tarjetas"]]
        self.assertEqual(variables, ["AIRE", "AIRE", "AIRE", "AIRE", "AIRE"])

    def test_quita_la_variable_del_filtro_y_respeta_las_fijas(self):
        conf = self._migrar(
            [
                _tarjeta("t1", "tendencia", 0, 0, 4, 2, variable="TEMP"),
                _tarjeta("t2", "texto", 0, 2, 4, 2, nota="Hola"),
            ]
        )
        self.assertEqual(conf["filtros"], {"periodo": "7d"})
        tarjetas = conf["paginas"][0]["tarjetas"]
        self.assertEqual(tarjetas[0]["opciones"]["variable"], "TEMP")
        self.assertNotIn("variable", tarjetas[1]["opciones"])

    def test_sin_variable_valida_usa_temperatura(self):
        conf = self._migrar(
            [_tarjeta("t1", "kpi", 0, 0, 2, 1, indicador="promedio", variable="filtro")],
            variable="OTRA",
        )
        self.assertEqual(conf["paginas"][0]["tarjetas"][0]["opciones"]["variable"], "TEMP")

    def test_forwards_crea_una_version_nueva_sin_tocar_la_anterior(self):
        e = Escenario()
        tablero = TableroAnalitica.objects.create(
            organizacion=e.organizacion, nombre="Viejo", creado_por=e.admin
        )
        original = _conf(
            [_tarjeta("t1", "kpi", 0, 0, 2, 1, indicador="alertas", variable="filtro")],
            variable="HUM",
        )
        VersionTablero.objects.create(
            tablero=tablero, numero=1, conf=copy.deepcopy(original), creada_por=e.admin
        )

        MIGRACION_VARIABLES.forwards(django_apps, None)

        versiones = list(tablero.versiones.order_by("numero"))
        self.assertEqual([version.numero for version in versiones], [1, 2])
        self.assertEqual(versiones[0].conf, original)
        self.assertEqual(versiones[1].conf["filtros"], {"periodo": "7d"})
        self.assertEqual(
            versiones[1].conf["paginas"][0]["tarjetas"][0]["opciones"]["variable"],
            "todas",
        )
        self.assertIsNone(versiones[1].creada_por)


class MigracionEsquemaTests(PruebaBase):
    """7.6 · Las coordenadas y tamaños pasan a la rejilla 24 × 12."""

    def test_duplica_coordenadas_y_tamanos(self):
        conf = MIGRACION_ESQUEMA.migrar_conf(_conf([_tarjeta("t1", "kpi", 3, 4, 2, 1)]))
        self.assertEqual(conf["esquema"], 2)
        tarjeta = conf["paginas"][0]["tarjetas"][0]
        self.assertEqual((tarjeta["x"], tarjeta["y"], tarjeta["w"], tarjeta["h"]), (6, 8, 4, 2))

    def test_no_muta_la_configuracion_original(self):
        original = _conf([_tarjeta("t1", "kpi", 1, 2, 2, 1)])
        copia = copy.deepcopy(original)
        MIGRACION_ESQUEMA.migrar_conf(original)
        self.assertEqual(original, copia)

    def test_forwards_crea_una_version_con_el_esquema_nuevo(self):
        e = Escenario()
        tablero = TableroAnalitica.objects.create(
            organizacion=e.organizacion, nombre="Viejo", creado_por=e.admin
        )
        VersionTablero.objects.create(
            tablero=tablero,
            numero=1,
            conf=_conf([_tarjeta("t1", "kpi", 1, 3, 2, 1)]),
            creada_por=e.admin,
        )

        MIGRACION_ESQUEMA.forwards(django_apps, None)

        versiones = list(tablero.versiones.order_by("numero"))
        self.assertEqual([version.numero for version in versiones], [1, 2])
        self.assertEqual(versiones[0].conf["esquema"], 1)
        self.assertEqual(versiones[1].conf["esquema"], 2)
        tarjeta = versiones[1].conf["paginas"][0]["tarjetas"][0]
        self.assertEqual((tarjeta["x"], tarjeta["y"], tarjeta["w"], tarjeta["h"]), (2, 6, 4, 2))
