import tempfile
from datetime import UTC, datetime, time, timedelta
from io import StringIO
from pathlib import Path
from threading import Event, Thread
from unittest import mock

from django.conf import settings
from django.core import mail
from django.core.management import call_command
from django.db import IntegrityError, connections, transaction
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.alertas.models import Alerta
from apps.dispositivos.models import Dispositivo, Sensor
from apps.mediciones.models import Lectura
from apps.organizaciones.models import Area
from apps.reportes import agente, aprendizaje, carga, formatos, herramientas, ia, puente, servicios
from apps.reportes.models import (
    EnvioReporte,
    FormatoReporte,
    PreguntaAgente,
    ProgramacionReporte,
    Reporte,
    RespuestaAprendida,
    VersionFormato,
)
from apps.reportes.titulos import titulo_reporte
from apps.umbrales.models import Umbral
from common import roles
from common.testing import Escenario, PruebaBase, PruebaTransaccional, cliente_de


def fijar_reloj(prueba, ancla=None):
    """Fija ``timezone.now`` para la prueba: arranca en ``ancla`` y avanza con el reloj real.

    Sin ``ancla`` se usa el mediodía local más reciente. Las pruebas del agente crean lecturas
    «hace N minutos» y preguntan por «hoy», «esta semana» o «este mes»; con el reloj real, cerca
    de la medianoche local (o del lunes, o del día 1) parte de esas lecturas caía en el periodo
    anterior y la prueba fallaba según la hora a la que se corría. A mediodía, unos minutos
    atrás siempre son el mismo día, semana y mes.
    """
    real = timezone.now
    inicio = real()
    if ancla is None:
        local = timezone.localtime(inicio)
        ancla = local.replace(hour=12, minute=0, second=0, microsecond=0)
        if ancla > local:
            ancla -= timedelta(days=1)
    parche = mock.patch.object(timezone, "now", lambda: ancla + (real() - inicio))
    parche.start()
    prueba.addCleanup(parche.stop)
    return ancla


class ReporteTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.ahora = timezone.now()
        valores = (20, 24, 30)
        lecturas = [
            Lectura.objects.create(
                sensor_num=self.e.dht22.pk,
                variable_codigo="TEMP",
                valor=valor,
                fecha_hora=self.ahora - timedelta(hours=3 - i),
            )
            for i, valor in enumerate(valores)
        ]
        # Una lectura del calentamiento del CCS811 no entra en los reportes.
        Lectura.objects.create(
            sensor_num=self.e.ccs811.pk,
            variable_codigo="AIRE",
            valor=9000,
            fecha_hora=self.ahora - timedelta(hours=1),
            estabilizada=False,
        )
        Alerta.objects.create(
            umbral=self.e.umbral_temp,
            lectura_num=lecturas[2].num,
            lectura_fecha_hora=lecturas[2].fecha_hora,
            lectura_valor=lecturas[2].valor,
            nivel=Alerta.Nivel.PELIGRO,
            tipo=Alerta.Tipo.POR_ENCIMA,
        )
        self.inicio = self.ahora - timedelta(days=1)
        self.solicitud = {
            "periodo_inicio": self.inicio.isoformat(),
            "periodo_fin": self.ahora.isoformat(),
        }

    def _procesar(self):
        call_command("procesar_reportes", "--una-vez", stdout=StringIO())

    def _completar(self, cliente, respuesta):
        self._procesar()
        return cliente.get(f"/api/v1/reportes/{respuesta.json()['num']}/").json()

    def test_las_cifras_se_calculan_en_el_backend(self):
        cifras = servicios.calcular_cifras(self.e.organizacion, None, self.inicio, self.ahora)
        temperatura = cifras["variables"]["TEMP"]
        self.assertEqual(temperatura["promedio"], 24.67)
        self.assertEqual(temperatura["minimo"], 20.0)
        self.assertEqual(temperatura["maximo"], 30.0)
        self.assertEqual(temperatura["muestras"], 3)
        self.assertEqual(cifras["alertas"]["total"], 1)
        self.assertEqual(cifras["alertas"]["por_tipo"], {"POR_ENCIMA": 1})
        self.assertEqual(cifras["alertas"]["por_nivel"], {"PELIGRO": 1})
        self.assertNotIn("AIRE", cifras["variables"])
        self.assertEqual(cifras["intervalo_serie"], "hora")
        serie = cifras["series"]["TEMP"]
        self.assertEqual([p["maximo"] for p in serie], [20.0, 24.0, 30.0])
        self.assertNotIn("AIRE", cifras["series"])
        self.assertEqual(
            cifras["dispositivos"][self.e.dispositivo.codigo_mqtt]["TEMP"]["promedio"], 24.67
        )

    def test_las_cifras_de_otra_area_o_organizacion_no_se_mezclan(self):
        otro = Escenario("b")
        Lectura.objects.create(
            sensor_num=otro.dht22.pk, variable_codigo="TEMP", valor=70, fecha_hora=self.ahora
        )
        cifras = servicios.calcular_cifras(self.e.organizacion, None, self.inicio, self.ahora)
        self.assertEqual(cifras["variables"]["TEMP"]["maximo"], 30.0)
        de_otra_area = servicios.calcular_cifras(
            self.e.organizacion, self.e.otra_area, self.inicio, self.ahora
        )
        self.assertEqual(de_otra_area["variables"], {})

    def _lectura_en_otra_area(self, valor=40):
        """Segundo dispositivo de la organización, en otra área, con una lectura de TEMP."""
        self.e.area.nombre = "Laboratorio"
        self.e.area.save(update_fields=["nombre"])
        self.e.otra_area.nombre = "Moldeo"
        self.e.otra_area.save(update_fields=["nombre"])
        dispositivo = Dispositivo.objects.create(
            area=self.e.otra_area,
            nombre="Nodo Moldeo",
            codigo_mqtt="NUC-MOLDEO",
            operador=self.e.operador,
            registrado_por=self.e.admin,
        )
        sensor = Sensor.objects.create(dispositivo=dispositivo, modelo="DHT22")
        Lectura.objects.create(
            sensor_num=sensor.pk,
            variable_codigo="TEMP",
            valor=valor,
            fecha_hora=self.ahora - timedelta(hours=1),
        )
        return dispositivo

    def test_varias_areas_suman_en_un_solo_reporte(self):
        otro = self._lectura_en_otra_area()
        with (
            tempfile.TemporaryDirectory() as carpeta,
            override_settings(MEDIA_ROOT=carpeta),
            mock.patch.object(ia, "redactar", return_value="Reporte de dos áreas."),
        ):
            r = cliente_de(self.e.admin).post(
                "/api/v1/reportes/",
                {
                    **self.solicitud,
                    "areas": [self.e.area.pk, self.e.otra_area.pk],
                },
                format="json",
            )

        self.assertEqual(r.status_code, 201, r.content)
        cliente = cliente_de(self.e.admin)
        cuerpo = self._completar(cliente, r)
        self.assertIsNone(cuerpo["area"])
        self.assertEqual(cuerpo["areas"], [self.e.area.pk, self.e.otra_area.pk])
        self.assertEqual(cuerpo["cifras"]["alcance"], "Laboratorio y Moldeo")
        temperatura = cuerpo["cifras"]["variables"]["TEMP"]
        self.assertEqual(temperatura["muestras"], 4)
        self.assertEqual(temperatura["promedio"], 28.5)
        self.assertEqual(temperatura["maximo"], 40.0)
        self.assertIn(otro.codigo_mqtt, cuerpo["cifras"]["dispositivos"])

    def test_varias_areas_con_una_sola_se_guarda_como_area(self):
        with (
            tempfile.TemporaryDirectory() as carpeta,
            override_settings(MEDIA_ROOT=carpeta),
            mock.patch.object(ia, "redactar", return_value="Reporte de un área."),
        ):
            r = cliente_de(self.e.admin).post(
                "/api/v1/reportes/",
                {**self.solicitud, "areas": [self.e.area.pk]},
                format="json",
            )

        self.assertEqual(r.status_code, 201, r.content)
        cliente = cliente_de(self.e.admin)
        cuerpo = self._completar(cliente, r)
        self.assertEqual(cuerpo["area"], self.e.area.pk)
        self.assertEqual(cuerpo["areas"], [])
        self.assertEqual(cuerpo["cifras"]["alcance"], self.e.area.nombre)

    def test_toda_la_organizacion_en_un_solo_reporte(self):
        otro = self._lectura_en_otra_area()
        with (
            tempfile.TemporaryDirectory() as carpeta,
            override_settings(MEDIA_ROOT=carpeta),
            mock.patch.object(ia, "redactar", return_value="Reporte de toda la organización."),
        ):
            r = cliente_de(self.e.admin).post("/api/v1/reportes/", self.solicitud, format="json")

        self.assertEqual(r.status_code, 201, r.content)
        cliente = cliente_de(self.e.admin)
        cuerpo = self._completar(cliente, r)
        self.assertIsNone(cuerpo["area"])
        self.assertEqual(cuerpo["areas"], [])
        self.assertEqual(cuerpo["cifras"]["alcance"], "Toda la organización")
        self.assertEqual(cuerpo["cifras"]["variables"]["TEMP"]["muestras"], 4)
        self.assertIn(otro.codigo_mqtt, cuerpo["cifras"]["dispositivos"])

    def test_el_periodo_personalizado_no_pasa_de_31_dias(self):
        r = cliente_de(self.e.admin).post(
            "/api/v1/reportes/",
            {
                "periodo_inicio": (self.ahora - timedelta(days=31, minutes=1)).isoformat(),
                "periodo_fin": self.ahora.isoformat(),
            },
            format="json",
        )
        self.assertEqual(r.status_code, 400)
        self.assertIn("31", r.json()["periodo_fin"][0])

    def test_el_area_ajena_se_rechaza(self):
        otro = Escenario("b")
        cliente = cliente_de(self.e.admin)
        r = cliente.post(
            "/api/v1/reportes/", {**self.solicitud, "area": otro.area.pk}, format="json"
        )
        self.assertEqual(r.status_code, 400)
        self.assertIn("area", r.json())
        r = cliente.post(
            "/api/v1/reportes/", {**self.solicitud, "areas": [otro.area.pk]}, format="json"
        )
        self.assertEqual(r.status_code, 400)
        self.assertIn("areas", r.json())

    def test_el_supervisor_solo_pide_sus_areas(self):
        cliente = cliente_de(self.e.supervisor)
        r = cliente.post(
            "/api/v1/reportes/",
            {**self.solicitud, "area": self.e.otra_area.pk},
            format="json",
        )
        self.assertEqual(r.status_code, 400)
        r = cliente.post(
            "/api/v1/reportes/",
            {**self.solicitud, "areas": [self.e.otra_area.pk]},
            format="json",
        )
        self.assertEqual(r.status_code, 400)

        with (
            tempfile.TemporaryDirectory() as carpeta,
            override_settings(MEDIA_ROOT=carpeta),
            mock.patch.object(ia, "redactar", return_value="Reporte del área."),
        ):
            r = cliente.post("/api/v1/reportes/", self.solicitud, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["area"], self.e.area.pk)

    def test_vista_previa_calcula_las_cifras_sin_guardar(self):
        self._lectura_en_otra_area()
        with override_settings(IA_PROVEEDOR=""):
            r = cliente_de(self.e.admin).get(
                "/api/v1/reportes/vista-previa/",
                {
                    "areas": f"{self.e.area.pk},{self.e.otra_area.pk}",
                    "desde": self.inicio.isoformat(),
                    "hasta": self.ahora.isoformat(),
                },
            )

        self.assertEqual(r.status_code, 200, r.content)
        cuerpo = r.json()
        self.assertEqual(cuerpo["areas"], [self.e.area.pk, self.e.otra_area.pk])
        self.assertEqual(cuerpo["cifras"]["alcance"], "Laboratorio y Moldeo")
        self.assertEqual(cuerpo["cifras"]["variables"]["TEMP"]["muestras"], 4)
        self.assertFalse(Reporte.objects.exists())

    def test_vista_previa_de_un_area_respeta_el_alcance_del_usuario(self):
        self._lectura_en_otra_area()
        cliente = cliente_de(self.e.analista)
        r = cliente.get(
            "/api/v1/reportes/vista-previa/",
            {"desde": self.inicio.isoformat(), "hasta": self.ahora.isoformat()},
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["areas"], [self.e.area.pk])
        self.assertEqual(r.json()["cifras"]["alcance"], "Laboratorio")

        r = cliente.get(
            "/api/v1/reportes/vista-previa/",
            {
                "areas": str(self.e.otra_area.pk),
                "desde": self.inicio.isoformat(),
                "hasta": self.ahora.isoformat(),
            },
        )
        self.assertEqual(r.status_code, 400)

    def test_vista_previa_valida_el_periodo(self):
        r = cliente_de(self.e.admin).get(
            "/api/v1/reportes/vista-previa/",
            {
                "desde": (self.ahora - timedelta(days=32)).isoformat(),
                "hasta": self.ahora.isoformat(),
            },
        )
        self.assertEqual(r.status_code, 400)
        self.assertIn("hasta", r.json())

    @override_settings(IA_PROVEEDOR="")
    def test_sin_servicio_de_ia_deja_el_reporte_en_fallo(self):
        cliente = cliente_de(self.e.analista)
        r = cliente.post("/api/v1/reportes/", self.solicitud, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()["estado"], "GENERANDO")
        self._procesar()
        reporte = Reporte.objects.get(pk=r.json()["num"])
        self.assertEqual(reporte.estado, "FALLO")
        self.assertIn("inteligencia artificial", reporte.error)

    def test_genera_reporte_con_texto_de_la_ia_y_pdf(self):
        with (
            tempfile.TemporaryDirectory() as carpeta,
            override_settings(IA_PROVEEDOR="prueba", MEDIA_ROOT=carpeta),
        ):
            ia.PROVEEDORES["prueba"] = lambda instrucciones, cifras: "La temperatura subió a 30 °C."
            self.addCleanup(ia.PROVEEDORES.pop, "prueba")
            cliente = cliente_de(self.e.analista)

            r = cliente.post("/api/v1/reportes/", self.solicitud, format="json")
            self.assertEqual(r.status_code, 201, r.content)
            self.assertEqual(r.json()["estado"], "GENERANDO")
            self._procesar()
            cuerpo = cliente.get(f"/api/v1/reportes/{r.json()['num']}/").json()
            self.assertEqual(cuerpo["estado"], "LISTO")
            self.assertEqual(cuerpo["contenido"], "La temperatura subió a 30 °C.")
            self.assertEqual(cuerpo["origen"], "MANUAL")
            self.assertEqual(cuerpo["cifras"]["variables"]["TEMP"]["maximo"], 30.0)
            self.assertTrue((Path(carpeta) / cuerpo["archivo_pdf"]).exists())

            pdf = cliente.get(f"/api/v1/reportes/{cuerpo['num']}/pdf/")
            self.assertEqual(pdf.status_code, 200)
            self.assertEqual(pdf["Content-Type"], "application/pdf")
            self.assertTrue(pdf.content.startswith(b"%PDF"))

    def test_el_operador_no_accede_a_reportes(self):
        self.assertEqual(cliente_de(self.e.operador).get("/api/v1/reportes/").status_code, 403)

    def test_la_busqueda_encuentra_por_formato_area_y_folio(self):
        cliente = cliente_de(self.e.admin)
        general = cliente.post("/api/v1/reportes/", self.solicitud, format="json")
        self.assertEqual(general.status_code, 201, general.content)
        del_area = cliente.post(
            "/api/v1/reportes/",
            {**self.solicitud, "area": self.e.area.pk},
            format="json",
        )
        self.assertEqual(del_area.status_code, 201, del_area.content)
        varias = cliente.post(
            "/api/v1/reportes/",
            {**self.solicitud, "areas": [self.e.area.pk, self.e.otra_area.pk]},
            format="json",
        )
        self.assertEqual(varias.status_code, 201, varias.content)
        ajena = cliente.post(
            "/api/v1/reportes/",
            {**self.solicitud, "area": self.e.otra_area.pk},
            format="json",
        )
        self.assertEqual(ajena.status_code, 201, ajena.content)
        almacen = Area.objects.create(
            organizacion=self.e.organizacion, nombre="Almacén"
        )
        del_almacen = cliente.post(
            "/api/v1/reportes/",
            {**self.solicitud, "area": almacen.pk},
            format="json",
        )
        self.assertEqual(del_almacen.status_code, 201, del_almacen.content)
        # `cifras.titulo` legado también se busca sin acentos: se extrae del JSON antes de
        # aplicar `unaccent` (si no, Django lo leería como la clave «unaccent»).
        reporte_area = Reporte.objects.get(num=del_area.json()["num"])
        reporte_area.cifras = {**reporte_area.cifras, "titulo": "Resumen de gestión"}
        reporte_area.save(update_fields=["cifras"])
        datos = del_area.json()
        formato = datos["formato_nombre"] or "Operativo detallado"
        folio = datos["num"]

        def buscar(texto, usuario=None):
            respuesta = cliente_de(usuario or self.e.admin).get(
                "/api/v1/reportes/", {"q": texto}
            )
            self.assertEqual(respuesta.status_code, 200, respuesta.content)
            return {item["num"] for item in respuesta.json()["results"]}

        self.assertIn(folio, buscar(formato))
        self.assertIn(folio, buscar(self.e.area.nombre))
        self.assertNotIn(general.json()["num"], buscar(self.e.area.nombre))
        self.assertIn(folio, buscar(str(folio)))
        self.assertIn(folio, buscar(f"R-{folio:04d}"))
        self.assertIn(folio, buscar("area a"))
        self.assertIn(folio, buscar("ÁREA A"))
        self.assertIn(folio, buscar("gestion"))
        self.assertIn(folio, buscar("GESTIÓN"))
        self.assertIn(del_almacen.json()["num"], buscar("almacen"))
        self.assertIn(del_almacen.json()["num"], buscar("Almacén"))
        self.assertEqual(buscar("zzzz"), set())
        # El rótulo «Toda la organización» (con o sin acento/mayúsculas) encuentra los
        # reportes sin área; un SUPER no ve el área ajena ni sus reportes.
        for texto in ("Toda la organización", "organizacion", "TODA LA ORGANIZACIÓN"):
            self.assertIn(general.json()["num"], buscar(texto))
            self.assertIn(varias.json()["num"], buscar(texto))
        self.assertNotIn(ajena.json()["num"], buscar(self.e.otra_area.nombre, self.e.supervisor))
        self.assertIn(ajena.json()["num"], buscar(self.e.otra_area.nombre, self.e.admin))
        # El reporte de varias áreas (sin área única) también se rotula «Toda la organización»
        # y el SUPER lo ve si una de sus áreas está incluida.
        self.assertIn(varias.json()["num"], buscar("Toda la organización", self.e.supervisor))
        self.assertNotIn(ajena.json()["num"], buscar("Toda la organización", self.e.supervisor))

    def test_periodo_invalido(self):
        invalido = {
            "periodo_inicio": self.ahora.isoformat(),
            "periodo_fin": self.inicio.isoformat(),
        }
        r = cliente_de(self.e.admin).post("/api/v1/reportes/", invalido, format="json")
        self.assertEqual(r.status_code, 400)

    def test_la_base_valida_el_periodo(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Reporte.objects.create(
                organizacion=self.e.organizacion,
                origen="MANUAL",
                periodo_inicio=self.ahora,
                periodo_fin=self.inicio,
                cifras={},
                contenido="x",
            )


class ProgramacionTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.ahora = timezone.now()

    def datos(self, **extra):
        base = {
            "frecuencia": "SEMANAL",
            "dia_semana": 0,
            "destinatarios": [self.e.supervisor.pk, self.e.analista.pk],
        }
        return {**base, **extra}

    def test_crea_una_programacion_con_proxima_ejecucion_por_defecto(self):
        r = cliente_de(self.e.supervisor).post(
            "/api/v1/programaciones-reporte/", self.datos(), format="json"
        )
        self.assertEqual(r.status_code, 201, r.content)
        cuerpo = r.json()
        self.assertEqual(cuerpo["creada_por"], self.e.supervisor.pk)
        self.assertTrue(cuerpo["activa"])
        self.assertEqual(
            cuerpo["area"], self.e.area.pk
        )  # el supervisor con área solo programa la suya

    def test_el_administrador_programa_toda_la_organizacion(self):
        r = cliente_de(self.e.admin).post(
            "/api/v1/programaciones-reporte/", self.datos(area=None), format="json"
        )
        self.assertEqual(r.status_code, 201, r.content)
        self.assertIsNone(r.json()["area"])

    def test_varias_areas_con_una_sola_se_guarda_como_area(self):
        r = cliente_de(self.e.admin).post(
            "/api/v1/programaciones-reporte/",
            self.datos(areas=[self.e.area.pk]),
            format="json",
        )
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["area"], self.e.area.pk)
        self.assertEqual(r.json()["areas"], [])

    def test_los_destinatarios_deben_ser_de_la_misma_organizacion(self):
        otro = Escenario("b")
        r = cliente_de(self.e.admin).post(
            "/api/v1/programaciones-reporte/",
            self.datos(destinatarios=[otro.admin.pk]),
            format="json",
        )
        self.assertEqual(r.status_code, 400)
        self.assertIn("destinatarios", r.json())

    def test_exige_destinatarios_y_frecuencia_valida(self):
        cliente = cliente_de(self.e.admin)
        self.assertEqual(
            cliente.post(
                "/api/v1/programaciones-reporte/", self.datos(destinatarios=[]), format="json"
            ).status_code,
            400,
        )
        self.assertEqual(
            cliente.post(
                "/api/v1/programaciones-reporte/", self.datos(frecuencia="HORARIA"), format="json"
            ).status_code,
            400,
        )

    def test_la_base_exige_destinatarios(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            ProgramacionReporte.objects.create(
                organizacion=self.e.organizacion,
                creada_por=self.e.admin,
                frecuencia="DIARIA",
                destinatarios=[],
                proxima_ejecucion=self.ahora,
            )

    def test_el_operador_no_programa_reportes(self):
        r = cliente_de(self.e.operador).post(
            "/api/v1/programaciones-reporte/", self.datos(), format="json"
        )
        self.assertEqual(r.status_code, 403)

    def test_cada_organizacion_ve_solo_sus_programaciones(self):
        cliente_de(self.e.admin).post(
            "/api/v1/programaciones-reporte/", self.datos(), format="json"
        )
        otro = Escenario("b")
        r = cliente_de(otro.admin).get("/api/v1/programaciones-reporte/")
        self.assertEqual(r.json()["results"], [])

    def test_desplazar_respeta_el_fin_de_mes(self):
        from datetime import datetime

        fecha = datetime(2026, 1, 31, 8, 0, tzinfo=UTC)
        self.assertEqual(servicios.desplazar(fecha, "MENSUAL", 1).date().isoformat(), "2026-02-28")
        self.assertEqual(servicios.desplazar(fecha, "MENSUAL", -1).date().isoformat(), "2025-12-31")
        self.assertEqual(servicios.desplazar(fecha, "SEMANAL", 1).date().isoformat(), "2026-02-07")
        self.assertEqual(servicios.desplazar(fecha, "DIARIA", -1).date().isoformat(), "2026-01-30")

    def test_la_tarea_genera_envia_y_reprograma(self):
        programacion = ProgramacionReporte.objects.create(
            organizacion=self.e.organizacion,
            creada_por=self.e.analista,
            frecuencia="DIARIA",
            destinatarios=[self.e.supervisor.pk, self.e.operador.pk],
            proxima_ejecucion=self.ahora - timedelta(hours=1),
        )
        futura = ProgramacionReporte.objects.create(
            organizacion=self.e.organizacion,
            creada_por=self.e.analista,
            frecuencia="DIARIA",
            destinatarios=[self.e.admin.pk],
            proxima_ejecucion=self.ahora + timedelta(days=1),
        )
        with (
            tempfile.TemporaryDirectory() as carpeta,
            override_settings(IA_PROVEEDOR="prueba", MEDIA_ROOT=carpeta),
        ):
            ia.PROVEEDORES["prueba"] = lambda instrucciones, cifras: "Todo normal."
            self.addCleanup(ia.PROVEEDORES.pop, "prueba")
            call_command("generar_reportes_programados", stdout=StringIO())
            call_command("procesar_reportes", "--una-vez", stdout=StringIO())

        reporte = Reporte.objects.get()
        self.assertEqual(reporte.origen, "PROGRAMADO")
        self.assertEqual(reporte.generado_por, self.e.analista)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(
            sorted(mail.outbox[0].to), sorted([self.e.supervisor.correo, self.e.operador.correo])
        )
        self.assertEqual(mail.outbox[0].attachments[0][0], f"reporte-{reporte.num}.pdf")
        programacion.refresh_from_db()
        futura.refresh_from_db()
        self.assertIsNotNone(programacion.ultima_ejecucion)
        self.assertGreater(programacion.proxima_ejecucion, self.ahora)
        self.assertIsNone(futura.ultima_ejecucion)

    @override_settings(IA_PROVEEDOR="")
    def test_sin_ia_el_reporte_programado_queda_en_fallo(self):
        programacion = ProgramacionReporte.objects.create(
            organizacion=self.e.organizacion,
            creada_por=self.e.analista,
            frecuencia="DIARIA",
            destinatarios=[self.e.admin.pk],
            proxima_ejecucion=self.ahora - timedelta(hours=1),
        )
        call_command("generar_reportes_programados", stdout=StringIO())
        call_command("procesar_reportes", "--una-vez", stdout=StringIO())
        programacion.refresh_from_db()
        reporte = Reporte.objects.get()
        self.assertEqual(reporte.estado, "FALLO")
        self.assertIsNotNone(programacion.ultima_ejecucion)
        self.assertEqual(mail.outbox, [])


class ProgramacionHorarioTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.ahora = timezone.now()

    def _local(self, anio, mes, dia, hora, minuto=0):
        return timezone.make_aware(
            datetime(anio, mes, dia, hora, minuto),
            timezone.get_current_timezone(),
        )

    def test_siguiente_ejecucion_diaria_respeta_la_hora(self):
        antes = servicios.siguiente_ejecucion(
            "DIARIA", time(8, 0), desde=self._local(2026, 2, 27, 7, 0)
        )
        despues = servicios.siguiente_ejecucion(
            "DIARIA", time(8, 0), desde=self._local(2026, 2, 27, 9, 0)
        )

        self.assertEqual(timezone.localtime(antes).strftime("%Y-%m-%d %H:%M"), "2026-02-27 08:00")
        self.assertEqual(timezone.localtime(despues).strftime("%Y-%m-%d %H:%M"), "2026-02-28 08:00")

    def test_siguiente_ejecucion_semanal_usa_el_dia(self):
        desde = self._local(2026, 11, 23, 10, 0)
        self.assertEqual(timezone.localtime(desde).weekday(), 0)  # lunes

        proxima = servicios.siguiente_ejecucion("SEMANAL", time(9, 30), dia_semana=4, desde=desde)

        self.assertEqual(timezone.localtime(proxima).strftime("%Y-%m-%d %H:%M"), "2026-11-27 09:30")

    def test_siguiente_ejecucion_mensual_usa_el_dia_28_en_febrero(self):
        proxima = servicios.siguiente_ejecucion(
            "MENSUAL", time(8, 0), dia_mes=28, desde=self._local(2026, 1, 31, 12, 0)
        )

        self.assertEqual(timezone.localtime(proxima).strftime("%Y-%m-%d %H:%M"), "2026-02-28 08:00")

    def test_semanal_sin_dia_semana_se_rechaza(self):
        r = cliente_de(self.e.admin).post(
            "/api/v1/programaciones-reporte/",
            {
                "frecuencia": "SEMANAL",
                "destinatarios": [self.e.supervisor.pk],
            },
            format="json",
        )

        self.assertEqual(r.status_code, 400)
        self.assertIn("dia_semana", r.json())

    def test_analista_no_crea_ni_pausa_programaciones(self):
        analista = cliente_de(self.e.analista)
        r = analista.post(
            "/api/v1/programaciones-reporte/",
            {
                "frecuencia": "DIARIA",
                "destinatarios": [self.e.analista.pk],
            },
            format="json",
        )
        self.assertEqual(r.status_code, 403)

        programacion = ProgramacionReporte.objects.create(
            organizacion=self.e.organizacion,
            area=self.e.area,
            creada_por=self.e.admin,
            frecuencia="DIARIA",
            hora=time(8, 0),
            dia_semana=0,
            dia_mes=1,
            destinatarios=[self.e.analista.pk],
            proxima_ejecucion=self.ahora,
        )
        r = analista.patch(
            f"/api/v1/programaciones-reporte/{programacion.num}/",
            {"activa": False},
            format="json",
        )
        self.assertEqual(r.status_code, 403)

    def test_reanudar_recalcula_la_proxima_ejecucion(self):
        programacion = ProgramacionReporte.objects.create(
            organizacion=self.e.organizacion,
            creada_por=self.e.admin,
            frecuencia="DIARIA",
            hora=time(8, 0),
            dia_semana=0,
            dia_mes=1,
            destinatarios=[self.e.admin.pk],
            activa=False,
            proxima_ejecucion=self.ahora - timedelta(days=10),
        )

        r = cliente_de(self.e.admin).patch(
            f"/api/v1/programaciones-reporte/{programacion.num}/",
            {"activa": True},
            format="json",
        )
        self.assertEqual(r.status_code, 200, r.content)
        programacion.refresh_from_db()
        self.assertTrue(programacion.activa)
        self.assertGreater(programacion.proxima_ejecucion, timezone.now())

    def test_delete_esta_deshabilitado(self):
        programacion = ProgramacionReporte.objects.create(
            organizacion=self.e.organizacion,
            creada_por=self.e.admin,
            frecuencia="DIARIA",
            hora=time(8, 0),
            dia_semana=0,
            dia_mes=1,
            destinatarios=[self.e.admin.pk],
            proxima_ejecucion=self.ahora,
        )

        r = cliente_de(self.e.admin).delete(f"/api/v1/programaciones-reporte/{programacion.num}/")
        self.assertEqual(r.status_code, 405)

    def test_probar_envia_solo_al_solicitante_y_no_mueve_fechas(self):
        formato = FormatoReporte.objects.create(
            organizacion=self.e.organizacion,
            nombre="Formato de prueba",
        )
        VersionFormato.objects.create(
            formato=formato,
            numero=1,
            conf=formatos.CONF_OPERATIVO,
        )
        programacion = ProgramacionReporte.objects.create(
            organizacion=self.e.organizacion,
            creada_por=self.e.admin,
            formato=formato,
            frecuencia="DIARIA",
            hora=time(8, 0),
            dia_semana=0,
            dia_mes=1,
            destinatarios=[self.e.supervisor.pk, self.e.analista.pk],
            proxima_ejecucion=self.ahora + timedelta(days=1),
        )
        proxima = programacion.proxima_ejecucion

        with (
            tempfile.TemporaryDirectory() as carpeta,
            override_settings(MEDIA_ROOT=carpeta),
            mock.patch.object(ia, "redactar", return_value="Prueba sin IA."),
        ):
            r = cliente_de(self.e.admin).post(
                f"/api/v1/programaciones-reporte/{programacion.num}/probar/",
                {},
                format="json",
            )

        self.assertEqual(r.status_code, 201, r.content)
        call_command("procesar_reportes", "--una-vez", stdout=StringIO())
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, [self.e.admin.correo])
        self.assertTrue(mail.outbox[0].subject.startswith("[Prueba]"))
        programacion.refresh_from_db()
        self.assertEqual(programacion.proxima_ejecucion, proxima)
        self.assertIsNone(programacion.ultima_ejecucion)
        reporte = Reporte.objects.get()
        self.assertEqual(reporte.formato_version.formato_id, formato.pk)

    def test_la_tarea_programada_usa_el_formato(self):
        formato = FormatoReporte.objects.create(
            organizacion=self.e.organizacion,
            nombre="Formato de la tarea",
        )
        VersionFormato.objects.create(
            formato=formato,
            numero=1,
            conf=formatos.CONF_OPERATIVO,
        )
        programacion = ProgramacionReporte.objects.create(
            organizacion=self.e.organizacion,
            creada_por=self.e.admin,
            formato=formato,
            frecuencia="DIARIA",
            hora=time(8, 0),
            dia_semana=0,
            dia_mes=1,
            destinatarios=[self.e.admin.pk],
            proxima_ejecucion=self.ahora - timedelta(hours=1),
        )

        with (
            tempfile.TemporaryDirectory() as carpeta,
            override_settings(MEDIA_ROOT=carpeta),
            mock.patch.object(ia, "redactar", return_value="Tarea con formato."),
        ):
            reporte, _ = servicios.ejecutar_programacion(programacion, self.ahora)

        self.assertEqual(reporte.formato_version.formato_id, formato.pk)


class AgenteTests(PruebaBase):
    def setUp(self):
        # Los reportes que genera el agente guardan su PDF: van a una carpeta temporal
        carpeta = tempfile.mkdtemp()
        medios = override_settings(MEDIA_ROOT=carpeta)
        medios.enable()
        self.addCleanup(medios.disable)
        fijar_reloj(self)
        self.e = Escenario()
        ahora = timezone.now()
        for i, valor in enumerate((22, 26.4, 23)):
            Lectura.objects.create(
                sensor_num=self.e.dht22.pk,
                variable_codigo="TEMP",
                valor=valor,
                fecha_hora=ahora - timedelta(minutes=5 - i),
            )
        self.pregunta = {
            "pregunta": "¿Hubo picos de temperatura?",
            "dispositivo": self.e.dispositivo.pk,
        }

    def test_responde_con_las_lecturas_del_dispositivo(self):
        r = cliente_de(self.e.analista).post("/api/v1/agente/", self.pregunta, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        cuerpo = r.json()
        self.assertEqual(cuerpo["picos"][0]["valor"], 26.4)
        self.assertEqual(cuerpo["maximo"], 25.0)
        self.assertIn("Ahora marca 23.0 °C", cuerpo["texto"])

    def test_pregunta_fuera_de_tema(self):
        r = cliente_de(self.e.supervisor).post(
            "/api/v1/agente/",
            {**self.pregunta, "pregunta": "¿Quién ganó el partido?"},
            format="json",
        )
        self.assertEqual(r.status_code, 200)
        self.assertIn("Solo puedo responder", r.json()["texto"])

    def test_operador_necesita_permiso(self):
        cliente = cliente_de(self.e.operador)
        self.assertEqual(
            cliente.post("/api/v1/agente/", self.pregunta, format="json").status_code, 403
        )
        self.e.operador.acceso_agente = True
        self.e.operador.save(update_fields=["acceso_agente"])
        self.assertEqual(
            cliente.post("/api/v1/agente/", self.pregunta, format="json").status_code, 200
        )

    def _preguntar(self, usuario, pregunta):
        r = cliente_de(usuario).post(
            "/api/v1/agente/", {**self.pregunta, "pregunta": pregunta}, format="json"
        )
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def test_grafica_suelta_sin_generar_reporte(self):
        cuerpo = self._preguntar(
            self.e.analista, "Muéstrame solo la gráfica de temperatura de los últimos 2 días"
        )
        grafica = cuerpo["grafica"]
        self.assertEqual((grafica["elemento"], grafica["variable"]), ("serie", "TEMP"))
        self.assertEqual(grafica["cifras"]["variables"]["TEMP"]["maximo"], 26.4)
        self.assertIn("máximo de 26.4 °C", cuerpo["texto"])
        self.assertFalse(Reporte.objects.exists())

    def test_dashboard_y_seguimiento_sin_tema(self):
        cuerpo = self._preguntar(self.e.analista, "dame un dashboard de la temperatura")
        self.assertEqual(cuerpo["grafica"]["variable"], "TEMP")
        r = cliente_de(self.e.analista).post(
            "/api/v1/agente/",
            {
                **self.pregunta,
                "pregunta": "¿y el dashboard?",
                "anterior": "¿cómo estuvo la temperatura?",
            },
            format="json",
        )
        self.assertEqual(r.json()["grafica"]["variable"], "TEMP")
        # Con tema propio no se mezcla con la anterior.
        r = cliente_de(self.e.analista).post(
            "/api/v1/agente/",
            {**self.pregunta, "pregunta": "¿y las alertas?", "anterior": "dame un dashboard"},
            format="json",
        )
        self.assertNotIn("grafica", r.json())

    def test_ultimo_dia_registrado_y_por_dispositivo(self):
        cuerpo = self._preguntar(
            self.e.analista, "dame la temperatura del ultimo dia registrado en una grafica"
        )
        grafica = cuerpo["grafica"]
        self.assertIn("último día registrado", grafica["descripcion"])
        self.assertEqual(grafica["donde"], self.e.dispositivo.nombre)
        self.assertEqual(grafica["cifras"]["intervalo_serie"], "hora")
        area = self._preguntar(self.e.analista, "gráfica de temperatura de toda el área")
        self.assertEqual(area["grafica"]["donde"], self.e.dispositivo.area.nombre)

    def test_ultimo_mes_registrado_y_periodos_relativos(self):
        cuerpo = self._preguntar(
            self.e.analista, "dame una grafica de la temperatura del ultimo mes registrado"
        )
        self.assertIn("último mes registrado", cuerpo["grafica"]["descripcion"])
        hoy = timezone.localtime()
        self.assertEqual(
            timezone.localtime(
                timezone.datetime.fromisoformat(cuerpo["grafica"]["periodo_inicio"])
            ).day,
            1,
        )
        for frase, dias in (("último mes", 30), ("últimas 2 semanas", 14), ("último año", 365)):
            inicio, fin, _ = agente.periodo_de(f"temperatura del {frase}", ahora=hoy)
            self.assertEqual((fin - inicio).days, dias, frase)

    def test_grafica_de_alertas(self):
        cuerpo = self._preguntar(self.e.supervisor, "Gráfica de alertas del reporte")
        self.assertEqual(cuerpo["grafica"]["elemento"], "alertas")
        self.assertFalse(Reporte.objects.exists())

    def test_comparativa_de_periodos(self):
        for frase in ("Compara la temperatura con la semana anterior", "Haz una cooperativa"):
            cuerpo = self._preguntar(self.e.analista, frase)
            comparativa = cuerpo["comparativa"]
            self.assertEqual(comparativa["tipo"], "periodos")
            fila = comparativa["filas"][0]
            self.assertEqual(
                (fila["variable"], fila["a"]["maximo"], fila["b"]["maximo"]), ("TEMP", 26.4, None)
            )
            self.assertIn("promedió", cuerpo["texto"])
        self.assertFalse(Reporte.objects.exists())

    def test_comparativa_entre_dispositivos_pide_dos(self):
        cuerpo = self._preguntar(self.e.supervisor, "Compara los dispositivos del área")
        self.assertNotIn("comparativa", cuerpo)
        self.assertIn("al menos dos dispositivos", cuerpo["texto"])

    def test_operador_ve_graficas_solo_de_su_dispositivo(self):
        self.e.operador.acceso_agente = True
        self.e.operador.save(update_fields=["acceso_agente"])
        cuerpo = self._preguntar(self.e.operador, "Gráfica de temperatura")
        self.assertEqual(cuerpo["grafica"]["donde"], self.e.dispositivo.nombre)
        cuerpo = self._preguntar(self.e.operador, "Compara los dispositivos")
        self.assertIn("no otros dispositivos", cuerpo["texto"])

    def _reporte_confirmado(self, usuario, pedido):
        cliente = cliente_de(usuario)
        r = cliente.post("/api/v1/agente/", {**self.pregunta, "pregunta": pedido}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIn("¿Lo genero?", r.json()["texto"])
        self.assertIn("accion", r.json())
        self.assertFalse(Reporte.objects.exists())  # preparar no guarda nada
        return cliente.post(
            "/api/v1/agente/",
            {**self.pregunta, "pregunta": "sí", "anterior": pedido},
            format="json",
        )

    @override_settings(IA_PROVEEDOR="local")
    def test_genera_un_reporte_del_area_cuando_se_le_pide(self):
        r = self._reporte_confirmado(self.e.supervisor, "Hazme un reporte de la temperatura de hoy")
        self.assertEqual(r.status_code, 200, r.content)
        reporte = Reporte.objects.get(pk=r.json()["reporte"]["num"])
        self.assertEqual(reporte.origen, Reporte.Origen.AGENTE)
        self.assertEqual(reporte.area, self.e.dispositivo.area)
        self.assertEqual(reporte.generado_por, self.e.supervisor)
        resumen = r.json()["reporte"]
        self.assertEqual(resumen["titulo"].split(" · ")[0], self.e.dispositivo.area.nombre)
        self.assertEqual(resumen["lecturas"], 3)
        temperatura = next(v for v in resumen["variables"] if v["variable"] == "TEMP")
        self.assertEqual((temperatura["minimo"], temperatura["maximo"]), (22.0, 26.4))
        self.assertTrue(resumen["resumen"])

    def _justo_despues_de_medianoche(self):
        """Reloj a las 00:03 locales de un lunes 1.º de mes: «hoy», «esta semana» y «este mes»
        empiezan hace 3 minutos. Una lectura de las 23:58 de ayer y otra de las 00:01 de hoy."""
        ancla = timezone.make_aware(timezone.datetime(2026, 6, 1, 0, 3))
        fijar_reloj(self, ancla)
        Lectura.objects.all().delete()  # las de setUp son de otra fecha
        for minutos, valor in ((5, 30), (2, 21)):
            Lectura.objects.create(
                sensor_num=self.e.dht22.pk,
                variable_codigo="TEMP",
                valor=valor,
                fecha_hora=ancla - timedelta(minutes=minutos),
            )
        return ancla

    def test_hoy_empieza_a_la_medianoche_local(self):
        ancla = self._justo_despues_de_medianoche()
        inicio, fin, texto = agente.periodo_de("temperatura de hoy")
        self.assertEqual((inicio, texto), (ancla - timedelta(minutes=3), "hoy"))
        self.assertGreaterEqual(fin, ancla)
        cuerpo = self._preguntar(self.e.analista, "¿cuál fue la temperatura máxima de hoy?")
        self.assertIn("21.0 °C", cuerpo["texto"])
        self.assertNotIn("30.0 °C", cuerpo["texto"])  # la de ayer a las 23:58 no es de hoy

    @override_settings(IA_PROVEEDOR="local")
    def test_reporte_de_hoy_justo_despues_de_medianoche(self):
        self._justo_despues_de_medianoche()
        r = self._reporte_confirmado(self.e.supervisor, "Hazme un reporte de la temperatura de hoy")
        self.assertEqual(r.status_code, 200, r.content)
        resumen = r.json()["reporte"]
        self.assertEqual(resumen["lecturas"], 1)
        temperatura = next(v for v in resumen["variables"] if v["variable"] == "TEMP")
        self.assertEqual((temperatura["minimo"], temperatura["maximo"]), (21.0, 21.0))

    def test_reporte_de_hoy_sin_lecturas_de_hoy(self):
        ancla = timezone.make_aware(timezone.datetime(2026, 6, 1, 0, 3))
        fijar_reloj(self, ancla)
        Lectura.objects.all().delete()
        Lectura.objects.create(
            sensor_num=self.e.dht22.pk,
            variable_codigo="TEMP",
            valor=30,
            fecha_hora=ancla - timedelta(minutes=5),
        )
        cuerpo = self._preguntar(self.e.supervisor, "Hazme un reporte de la temperatura de hoy")
        self.assertEqual(cuerpo["codigo"], "sin_datos")
        self.assertIn(f"No hay lecturas de {self.e.dispositivo.area.nombre} hoy.", cuerpo["texto"])
        self.assertNotIn("accion", cuerpo)

    @override_settings(IA_PROVEEDOR="local")
    def test_operador_no_genera_reportes(self):
        self.e.operador.acceso_agente = True
        self.e.operador.save(update_fields=["acceso_agente"])
        r = cliente_de(self.e.operador).post(
            "/api/v1/agente/", {**self.pregunta, "pregunta": "Dame un reporte"}, format="json"
        )
        self.assertEqual(r.status_code, 200)
        self.assertNotIn("reporte", r.json())
        self.assertFalse(Reporte.objects.exists())

    @override_settings(IA_PROVEEDOR="")
    def test_reporte_sin_ia_no_se_guarda(self):
        r = self._reporte_confirmado(self.e.analista, "informe de hoy")
        self.assertEqual(r.status_code, 200)
        self.assertIn("no está disponible", r.json()["texto"])
        self.assertEqual(r.json()["codigo"], "ia_no_disponible")
        self.assertFalse(Reporte.objects.exists())

    def test_periodos_que_entiende(self):
        ahora = timezone.make_aware(timezone.datetime(2026, 11, 10, 12, 0))
        inicio, fin, texto = agente.periodo_de("reporte de octubre", ahora)
        self.assertEqual((inicio.month, inicio.day, fin.month, fin.day), (10, 1, 11, 1))
        self.assertEqual(texto, "octubre de 2026")
        inicio, _, texto = agente.periodo_de("reporte de diciembre", ahora)
        self.assertEqual((inicio.year, inicio.month), (2025, 12))
        inicio, fin, texto = agente.periodo_de("reporte de los últimos 3 días", ahora)
        self.assertEqual(fin - inicio, timedelta(days=3))
        _, _, texto = agente.periodo_de("un reporte", ahora)
        self.assertEqual(texto, "los últimos 7 días")
        _, _, texto = agente.periodo_de("reporte mensual", ahora)
        self.assertEqual(texto, "noviembre de 2026")

    def test_reconoce_peticiones_de_reporte(self):
        for pregunta in (
            "reporte de la semana",
            "Informe semanal",
            "resumen de esta semana",
            "repote de la semana",
            "genera el de la semana pasada",
            "hazme uno del mes pasado",
        ):
            self.assertTrue(agente.pide_reporte(pregunta), pregunta)
        for pregunta in ("¿cuál fue la temperatura máxima?", "¿está conectado?", "dame la humedad"):
            self.assertFalse(agente.pide_reporte(pregunta), pregunta)

    def test_dispositivo_de_otra_organizacion_no_existe(self):
        otra = Escenario("b")
        r = cliente_de(self.e.admin).post(
            "/api/v1/agente/", {**self.pregunta, "dispositivo": otra.dispositivo.pk}, format="json"
        )
        self.assertEqual(r.status_code, 404)

    def test_supervisor_concede_el_agente_a_un_operador(self):
        r = cliente_de(self.e.supervisor).patch(
            f"/api/v1/usuarios/{self.e.operador.pk}/", {"acceso_agente": True}, format="json"
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.e.operador.refresh_from_db()
        self.assertTrue(self.e.operador.acceso_agente)


class NicoAprendeTests(PruebaBase):
    """Puente del ESP32, IA, registro de preguntas y banco que aprende de las reacciones."""

    def setUp(self):
        AgenteTests.setUp(self)  # mismo escenario, sin volver a correr las pruebas de AgenteTests
        puente._cola = None
        self.addCleanup(setattr, puente, "_cola", None)
        self.cliente = cliente_de(self.e.analista)

    def _pedir(self, pregunta, estado=200):
        r = self.cliente.post(
            "/api/v1/agente/", {**self.pregunta, "pregunta": pregunta}, format="json"
        )
        self.assertEqual(r.status_code, estado, r.content)
        return r.json()

    def _esp(self, responder):
        """Un ESP32 simulado: firma la siguiente petición (como por MQTT) y la IA del servidor
        contesta ``responder(trabajo)``."""
        import threading

        def ia(trabajo, espera):
            return {
                "texto": responder(trabajo),
                "error": None,
                "tokens_entrada": 120,
                "tokens_salida": 18,
            }

        parche = mock.patch.object(puente, "_llamar_ia", side_effect=ia)
        parche.start()
        self.addCleanup(parche.stop)
        codigo = self.e.dispositivo.codigo_mqtt

        def correr():
            salida = puente.cola().siguiente_salida(5)
            if salida:
                carga = salida[1]
                puente.recibir_autorizacion(
                    codigo,
                    {"id": carga["id"], "firma": puente.firma(codigo, carga["id"], carga["reto"])},
                )

        hilo = threading.Thread(target=correr)
        hilo.start()
        return hilo

    def test_sin_puente_registra_y_responde_predefinida(self):
        cuerpo = self._pedir("¿Hubo picos de temperatura?")
        self.assertEqual(cuerpo["via"], "PREDEFINIDA")
        registro = PreguntaAgente.objects.get(pk=cuerpo["registro"])
        self.assertEqual((registro.tema, registro.usuario), ("TEMP", self.e.analista))
        self.assertEqual(self._pedir("¿quién ganó el partido?")["via"], "NO_ENTENDIDA")

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k")
    def test_esp_inactivo_deshabilita_el_agente(self):
        cuerpo = self._pedir("¿Hubo picos de temperatura?", 503)
        self.assertTrue(cuerpo["inactivo"])
        estado = self.cliente.get("/api/v1/agente/estado/").json()
        self.assertEqual(
            estado,
            {
                "puente": True,
                "activos": [],
                "fisicos": [self.e.dispositivo.pk],
                "exige_puente": True,
                "disponibles": [],
                "disponible": None,
                "motivo": "",
            },
        )

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k")
    def test_esp_inactivo_solo_bloquea_a_supervisor_analista_y_operador(self):
        self.e.operador.acceso_agente = True
        self.e.operador.save(update_fields=["acceso_agente"])
        for usuario in (self.e.supervisor, self.e.analista, self.e.operador):
            cliente = cliente_de(usuario)
            r = cliente.post("/api/v1/agente/", self.pregunta, format="json")
            self.assertEqual(r.status_code, 503, usuario.rol_id)
            self.assertTrue(r.json()["inactivo"])
            self.assertIn("no está activo", r.json()["detail"])
            estado = cliente.get("/api/v1/agente/estado/").json()
            self.assertEqual((estado["exige_puente"], estado["disponibles"]), (True, []))

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k", IA_ESPERA_SEGUNDOS=5)
    def test_admin_usa_a_nico_con_el_esp_apagado(self):
        # Modo de pruebas: responde, y la IA del servidor no espera la firma del ESP.
        cliente = cliente_de(self.e.admin)
        estado = cliente.get("/api/v1/agente/estado/").json()
        self.assertEqual(estado["activos"], [])
        self.assertEqual(
            (estado["exige_puente"], estado["disponibles"]), (False, [self.e.dispositivo.pk])
        )
        with (
            mock.patch.object(
                puente,
                "_llamar_ia",
                return_value={"texto": "", "error": None, "tokens_entrada": 1, "tokens_salida": 1},
            ) as ia,
            mock.patch.object(puente, "_autorizar") as autorizar,
        ):
            r = cliente.post(
                "/api/v1/agente/",
                {**self.pregunta, "pregunta": "explícame la temperatura"},
                format="json",
            )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()["modo_pruebas"])
        ia.assert_called()
        autorizar.assert_not_called()
        # El superusuario de la consola tampoco necesita el ESP.
        consola = cliente_de(self.e.plataforma)
        r = consola.post("/api/v1/nico/chat/", self.pregunta, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()["modo_pruebas"])
        self.assertFalse(consola.get("/api/v1/nico/estado/").json()["exige_puente"])

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k")
    def test_esp_activo_responde_a_todos_los_roles(self):
        self.e.operador.acceso_agente = True
        self.e.operador.save(update_fields=["acceso_agente"])
        puente.cola().visto(self.e.dispositivo.codigo_mqtt)
        for usuario in (self.e.admin, self.e.supervisor, self.e.analista, self.e.operador):
            cliente = cliente_de(usuario)
            r = cliente.post(
                "/api/v1/agente/", {**self.pregunta, "pregunta": "hola"}, format="json"
            )
            self.assertEqual(r.status_code, 200, (usuario.rol_id, r.content))
            self.assertNotIn("modo_pruebas", r.json())
            estado = cliente.get("/api/v1/agente/estado/").json()
            self.assertEqual(estado["disponibles"], [self.e.dispositivo.pk])

    @override_settings(IA_PUENTE_DISPOSITIVOS=["OTRO"], IA_PUENTE_CLAVE="k")
    def test_dispositivo_simulado_siempre_activo_y_sin_ia(self):
        cuerpo = self._pedir("explícame la temperatura")
        self.assertEqual(cuerpo["via"], "PREDEFINIDA")
        estado = self.cliente.get("/api/v1/agente/estado/").json()
        self.assertEqual(estado["activos"], [self.e.dispositivo.pk])

    def test_peticion_a_ollama_sin_razonamiento(self):
        # Los modelos que «piensan» gastarían la espera antes de responder.
        cuerpo = puente._cuerpo(self.e.dispositivo, [{"role": "user", "content": "hola"}], 10)
        self.assertIs(cuerpo["think"], False)
        self.assertEqual(cuerpo["model"], settings.IA_MODELO_LOCAL)

    def test_ia_solo_dice_lo_que_dicen_los_hechos(self):
        # Respuestas reales del modelo en el servidor: solo pasan las fieles a los hechos.
        hechos = (
            "Revisé de nuevo y no hay un área «ventas» registrada en tu organización, así que no "
            "tengo lecturas suyas. Si el área existe, un administrador debe darla de alta en "
            "Organización y asignarle un dispositivo."
        )
        self.assertFalse(puente._fiel("¡Hola! Estoy bien.", hechos, "si, si tengo"))
        self.assertTrue(
            puente._fiel(
                "Entiendo, pero «Ventas» no aparece registrada en tu organización; si existe, un "
                "administrador debe darla de alta en Organización.",
                hechos,
                "si, si tengo",
            )
        )
        medicion = (
            "Lo reviso con los sensores. La última medición de Núcleo A-01 fue del Lun 9 · 02:21: "
            "temperatura 16.1 °C, dentro del rango (14–25 °C)."
        )
        self.assertFalse(
            puente._fiel(medicion + " Hasta ahora, el ambiente es muy caloroso.", medicion, "")
        )
        equipo = "Reviso el equipo. Sensores: DHT22 operando, CCS811 operando."
        self.assertFalse(
            puente._fiel(
                "El sensor DHT22 y CCS811 están funcionando correctamente, pero fallan.", equipo
            )
        )

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k", IA_ESPERA_SEGUNDOS=5)
    def test_ia_conversa_cuando_el_usuario_insiste(self):
        codigo = self.e.dispositivo.codigo_mqtt
        anterior = "como esta la temperatura del departamento de ventas"
        puente.cola().visto(codigo)
        vistos = []

        def responder(trabajo):
            vistos.append(trabajo["cuerpo"]["messages"][-1]["content"])
            return (
                "Entiendo, pero «ventas» no aparece registrada en tu organización; si existe, "
                "un administrador debe darla de alta en Organización."
            )

        hilo = self._esp(responder)
        r = self.cliente.post(
            "/api/v1/agente/",
            {**self.pregunta, "pregunta": "si si tengo uno", "anterior": anterior},
            format="json",
        ).json()
        hilo.join()
        self.assertEqual(r["via"], "IA")
        self.assertIn("no aparece registrada", r["texto"])
        self.assertIn("Hechos: Revisé de nuevo", vistos[0])
        self.assertIn("Usuario: si si tengo uno", vistos[0])
        registro = PreguntaAgente.objects.get(pk=r["registro"])
        self.assertEqual(registro.tokens_salida, 18)
        # Si la IA inventa una cifra, se queda el texto de las reglas.
        puente.cola().visto(codigo)
        hilo = self._esp(lambda t: "Ventas marca 31 °C ahora mismo.")
        r = self.cliente.post(
            "/api/v1/agente/",
            {**self.pregunta, "pregunta": "pero si existe", "anterior": anterior},
            format="json",
        ).json()
        hilo.join()
        self.assertNotEqual(r["via"], "IA")
        self.assertIn("Revisé de nuevo", r["texto"])

    @override_settings(
        IA_VOTOS_PARA_APRENDER=1,
        IA_PUENTE_DISPOSITIVOS=["NUC-A"],
        IA_PUENTE_CLAVE="k",
        IA_ESPERA_SEGUNDOS=5,
    )
    def test_ia_por_el_esp_y_banco_con_reacciones(self):
        puente.cola().visto(self.e.dispositivo.codigo_mqtt)
        hilo = self._esp(lambda t: "Ahora está en 23 °C y el máximo fue 26.4 °C; no es grave.")
        cuerpo = self._pedir("explícame la temperatura")
        hilo.join()
        self.assertEqual(cuerpo["via"], "IA")
        self.assertIn("no es grave", cuerpo["texto"])
        # 👍: se guarda como plantilla con las cifras como espacios.
        r = self.cliente.post(
            "/api/v1/agente/calificar/",
            {"registro": cuerpo["registro"], "voto": "si"},
            format="json",
        )
        self.assertTrue(r.json()["aprendida"])
        aprendida = RespuestaAprendida.objects.get()
        self.assertEqual(
            aprendida.plantilla,
            "Ahora está en {actual} °C y el máximo fue {maximo} °C; no es grave.",
        )
        # La misma pregunta sale del banco, sin IA y con la lectura nueva.
        Lectura.objects.create(
            sensor_num=self.e.dht22.pk,
            variable_codigo="TEMP",
            valor=24.5,
            fecha_hora=timezone.now(),
        )
        self._pedir("¿hay alertas?")  # corta la racha: si no, sería una petición repetida
        otra = self._pedir("Oye, explícame la temperatura")
        self.assertEqual(otra["via"], "BANCO")
        self.assertIn("Ahora está en 24.5 °C", otra["texto"])
        # 👎 la saca del banco.
        self.cliente.post(
            "/api/v1/agente/calificar/", {"registro": otra["registro"], "voto": "no"}, format="json"
        )
        aprendida.refresh_from_db()
        self.assertFalse(aprendida.activa)

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k", IA_ESPERA_SEGUNDOS=5)
    def test_banco_pide_dos_confirmaciones_y_preguntas_concretas(self):
        puente.cola().visto(self.e.dispositivo.codigo_mqtt)
        ruta = '{"herramienta": "variable", "variable": "temperatura", "periodo": "ahora"}'

        def votar(pregunta, anterior=""):
            hilo = self._esp(lambda t: ruta)
            r = self.cliente.post(
                "/api/v1/agente/",
                {**self.pregunta, "pregunta": pregunta, "anterior": anterior},
                format="json",
            ).json()
            hilo.join()
            voto = self.cliente.post(
                "/api/v1/agente/calificar/",
                {"registro": r["registro"], "voto": "si"},
                format="json",
            ).json()
            return r, voto

        # Un 👍 deja la ruta en espera; quitarlo y ponerlo de nuevo no cuenta doble.
        r, voto = votar("¿cómo anda la cosa en la bodega?")
        self.assertEqual(r["via"], "ENRUTADA")
        self.assertFalse(voto["aprendida"])
        for v in (None, "si"):
            self.cliente.post(
                "/api/v1/agente/calificar/", {"registro": r["registro"], "voto": v}, format="json"
            )
        self.assertFalse(RespuestaAprendida.objects.get().activa)
        # Un segundo 👍, en otra ocasión y con la misma ruta, la activa.
        self._pedir("¿hay alertas?")
        _, voto = votar("¿Cómo anda la cosa en la bodega?")
        self.assertTrue(voto["aprendida"])
        self._pedir("¿hay alertas?")
        self.assertEqual(self._pedir("¿cómo anda la cosa en la bodega?")["via"], "BANCO")
        # Frases cortas no se aprenden.
        _, voto = votar("¿y la cosa?")
        self.assertEqual(RespuestaAprendida.objects.count(), 1)

    def test_por_que_y_gravedad_sin_ia(self):
        r = self._pedir("¿por qué subió la temperatura?")
        self.assertEqual(r["via"], "PREDEFINIDA")
        self.assertIn("no indican la causa", r["texto"])
        self.assertIn("La máxima de temperatura", r["texto"])
        r = self._pedir("¿es grave la temperatura?")
        self.assertEqual(r["via"], "PREDEFINIDA")
        self.assertTrue(r["texto"].startswith(("No hay de qué", "Conviene revisarlo")))

    def test_herramientas_posibles_segun_la_pregunta(self):
        self.assertEqual(
            puente.herramientas_posibles("¿qué tan alto llegó?"), ["variable", "ninguna"]
        )
        self.assertIn("alertas", puente.herramientas_posibles("¿sonó algo raro?"))
        self.assertNotIn("reporte", puente.herramientas_posibles("¿cómo anda la cosa?"))

    def test_conversacion_si_a_lo_que_propuso(self):
        from apps.reportes.models import PreguntaAgente

        r = self._pedir("¿cómo está la humedad?")
        registro = PreguntaAgente.objects.get(pk=r["registro"])
        registro.datos = {**registro.datos, "propuesta": "última medición de temperatura"}
        registro.save()
        r = self._pedir("sí")
        self.assertIn("última medición", r["texto"])
        self.assertIn("temperatura", r["texto"])
        r = self._pedir("sí")  # ya no hay propuesta pendiente: conversación normal
        self.assertIn("Qué más quieres saber", r["texto"])
        registro = PreguntaAgente.objects.order_by("-num").first()
        registro.datos = {**registro.datos, "propuesta": "gráfica de humedad"}
        registro.save()
        r = self._pedir("no era eso")
        self.assertIn("no era eso", r["texto"])

    def test_otra_area_nombrada_sin_decir_area(self):
        self.e.otra_area.nombre = "Moldeo"
        self.e.otra_area.save()
        r = self._pedir("¿Cómo estuvo la temperatura en Moldeo esta semana?")
        self.assertIn("Para Moldeo, abre el agente", r["texto"])
        self.assertIn("Encontré el área Moldeo", r["pasos"])

    def test_el_de_este_area_retoma_la_peticion(self):
        self.e.otra_area.nombre = "Moldeo"
        self.e.otra_area.save()
        self.e.area.nombre = "Almacén"
        self.e.area.save()
        q = "¿Cómo estuvo la temperatura en Moldeo esta semana?"
        self.assertIn("Para Moldeo", self._pedir(q)["texto"])
        for seguimiento in (
            "bueno, entonces dame el de este area",
            "te dije que me dieras el de este area, eres el agente del almacen, debiste darme "
            "lo del almacen",
        ):
            r = self.cliente.post(
                "/api/v1/agente/",
                {**self.pregunta, "pregunta": seguimiento, "anterior": q},
                format="json",
            ).json()
            self.assertIn("temperatura", r["texto"].lower())
            self.assertIn("esta semana", r["texto"])
            self.assertNotIn("Moldeo", r["texto"])
            self.assertIn("Entendí que te refieres al área Almacén de Nodo a", r["pasos"])

    def test_ia_no_relaciona_lo_que_los_hechos_no_relacionan(self):
        hechos = (
            "Este agente es de Núcleo A-01 y solo ve sus sensores, que están en el área "
            "Almacén. Para Moldeo, abre el agente de uno de los dispositivos de esa área."
        )
        entidades = ["nucleo a-01", "almacen", "moldeo"]
        self.assertFalse(
            puente._relaciones(
                "El área Moldeo de Núcleo A-01 tiene un agente de Moldeo.", hechos, entidades
            )
        )
        self.assertTrue(
            puente._relaciones(
                "Este agente solo ve Núcleo A-01, en el área Almacén.", hechos, entidades
            )
        )

    def test_ofrece_la_ultima_medicion_si_no_hay_del_periodo(self):
        Lectura.objects.filter(sensor_num=self.e.dht22.pk).delete()
        Lectura.objects.create(
            sensor_num=self.e.dht22.pk,
            variable_codigo="TEMP",
            valor=21,
            fecha_hora=timezone.now() - timedelta(days=20),
        )
        r = self._pedir("¿cómo estuvo la temperatura esta semana?")
        self.assertIn("¿Quieres que te la muestre?", r["texto"])
        r = self._pedir("sí")
        self.assertIn("última medición", r["texto"])
        self.assertIn("temperatura", r["texto"])

    def test_insiste_en_un_area_que_no_existe(self):
        r = self._pedir("como esta la temperatura del departamento de ventas")
        self.assertIn("No hay un área llamada «ventas»", r["texto"])
        r = self.cliente.post(
            "/api/v1/agente/",
            {
                **self.pregunta,
                "pregunta": "si si tengo uno",
                "anterior": "como esta la temperatura del departamento de ventas",
            },
            format="json",
        ).json()
        self.assertIn("Revisé de nuevo", r["texto"])
        self.assertNotIn("promedió", r["texto"])
        self.assertEqual(
            r["pasos"],
            [
                "Retomé tu mensaje anterior",
                "Busqué «ventas» entre las áreas de tu organización",
                "No la encontré",
                "Revisé las áreas que puedes consultar",
            ],
        )
        r = self._pedir("¿cuál fue la humedad máxima de hoy?")
        self.assertIn("Entendí que pides máxima de humedad de hoy", r["pasos"])
        self.assertIn(
            "Revisé las lecturas de humedad de hoy y las comparé con los umbrales", r["pasos"]
        )

    def test_entiende_antes_de_responder(self):
        r = self._pedir("anskjndiaidsbajswdbjBK")
        self.assertTrue(r["texto"].startswith("No entendí"))
        r = self._pedir("anskjndiaidsbajswdbjBK primer sensor")
        self.assertTrue(r["texto"].startswith("Ignoré «anskjndiaidsbajswdbjBK»"))
        self.assertIn("Sensor", r["texto"])
        r = self._pedir("dame medidas de un sensor del área de ventas")
        self.assertIn("No hay un área llamada «ventas»", r["texto"])
        r = self._pedir("¿qué sensores tiene?")
        self.assertIn("sensor", r["texto"])
        r = self._pedir("dame las medidas del sensor")
        self.assertIn("promedió", r["texto"])
        self.assertIn("Pregúntame por una variable", r["texto"])

    def test_peticion_repetida(self):
        primera = self._pedir("¿cómo está la temperatura?")
        self.assertNotEqual(primera["via"], "REPETIDA")
        # Una precarga de sugerencias no cuenta como repetición.
        self.cliente.post(
            "/api/v1/agente/",
            {**self.pregunta, "pregunta": "¿cómo está la temperatura?", "precarga": True},
            format="json",
        )
        segunda = self._pedir("¿Cómo está la temperatura")
        self.assertEqual(segunda["via"], "REPETIDA")
        self.assertTrue(segunda["texto"].startswith("Repetiste la misma petición"))
        self.assertIn(primera["texto"], segunda["texto"])
        tercera = self._pedir("¿cómo está la temperatura?")
        self.assertEqual(tercera["via"], "REPETIDA")
        self.assertTrue(tercera["texto"].startswith("Omito esta petición"))
        # Otra pregunta corta la racha.
        self._pedir("¿hay alertas?")
        self.assertNotEqual(self._pedir("¿cómo está la temperatura?")["via"], "REPETIDA")

    def test_grafica_repetida_vuelve_con_la_grafica(self):
        self._pedir("gráfica de la temperatura")
        r = self._pedir("gráfica de la temperatura")
        self.assertEqual(r["via"], "REPETIDA")
        self.assertIn("grafica", r)

    def test_ultima_medicion_correccion_y_comentarios(self):
        r = self._pedir("¿cuál fue la última medición del aire?")
        self.assertIn("todavía no tiene lecturas de calidad del aire", r["texto"])
        r = self._pedir("¿cuál fue la última medición de la temperatura?")
        self.assertIn("La última medición de", r["texto"])
        self.assertNotIn("promedió", r["texto"])
        r = self._pedir("dame la última medición")
        self.assertIn("temperatura", r["texto"])
        # Corrección: toma la variable de la pregunta anterior y su propio periodo, sin lo negado.
        r = self.cliente.post(
            "/api/v1/agente/",
            {
                **self.pregunta,
                "pregunta": "te pedí de la última medición, no de los últimos 7 días",
                "anterior": "¿cómo estuvo la temperatura?",
            },
            format="json",
        ).json()
        self.assertIn("La última medición de", r["texto"])
        self.assertIn("temperatura", r["texto"])
        self.assertTrue(PreguntaAgente.objects.get(pk=r["registro"]).datos["contexto"])
        # Un comentario sobre la respuesta no se vuelve a responder con datos.
        r = self.cliente.post(
            "/api/v1/agente/",
            {
                **self.pregunta,
                "pregunta": "pues solo dame eso cuando te lo pida",
                "anterior": "te pedí de la última medición",
            },
            format="json",
        ).json()
        self.assertIn("Entendido", r["texto"])

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k", IA_ESPERA_SEGUNDOS=1)
    def test_ia_tarda_responde_predefinida(self):
        puente.cola().visto(self.e.dispositivo.codigo_mqtt)
        cuerpo = self._pedir("explícame la temperatura")
        self.assertEqual(cuerpo["via"], "PREDEFINIDA")

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k", IA_ESPERA_SEGUNDOS=5)
    def test_ia_que_inventa_cifras_usa_la_predefinida(self):
        puente.cola().visto(self.e.dispositivo.codigo_mqtt)
        hilo = self._esp(lambda t: "Mañana subirá a 31.7 °C. Es grave.")
        cuerpo = self._pedir("explícame la temperatura")
        hilo.join()
        self.assertEqual(cuerpo["via"], "PREDEFINIDA")
        self.assertNotIn("31.7", cuerpo["texto"])

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k")
    def test_ia_no_juzga_cifras_hipoteticas_del_usuario(self):
        """«¿Es grave si llega a 29?» con rango hasta 27: el modelo chico respondió «no es
        grave». Una cifra que no sale de los datos descarta el texto de la IA."""
        pregunta = "¿es grave si llega a 29 grados?"
        base, datos = "La temperatura está en 24 °C, dentro del rango (18–27 °C).", {"actual": 24.0}
        with mock.patch.object(
            puente, "_ejecutar", lambda *a: {"texto": "No, 29 grados no es grave."}
        ):
            texto, _ = puente.redactar(self.e.dispositivo, pregunta, base, datos)
        self.assertIsNone(texto)

    def test_errores_de_dedo_y_dato_pedido(self):
        self.assertEqual(agente._tema("como esta la temperatrua"), "TEMP")
        cuerpo = self._pedir("¿cuál fue la temperatura máxima?")
        self.assertTrue(cuerpo["texto"].startswith("La máxima de temperatura"))
        self.assertIn(
            "26.4 °C", cuerpo["texto"].split(".")[0] + "." + cuerpo["texto"].split(".")[1]
        )

    def test_solo_espanol(self):
        for pregunta in ("What is the temperature now?", "Show me the humidity chart", "hello"):
            cuerpo = self._pedir(pregunta)
            self.assertEqual(cuerpo["texto"], agente.SOLO_ESPANOL, pregunta)
            self.assertEqual(cuerpo["via"], "NO_ENTENDIDA")
        self.assertTrue(agente.es_espanol("¿Cuál fue la máxima de CO2 la semana pasada?"))
        self.assertTrue(agente.es_espanol("gráfica de alertas por sensor"))

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k", IA_ESPERA_SEGUNDOS=5)
    def test_ia_que_responde_en_ingles_usa_la_predefinida(self):
        puente.cola().visto(self.e.dispositivo.codigo_mqtt)
        hilo = self._esp(lambda t: "It is not serious, the temperature is fine now.")
        cuerpo = self._pedir("explícame la temperatura")
        hilo.join()
        self.assertEqual(cuerpo["via"], "PREDEFINIDA")

    def test_no_responde_sobre_el_futuro(self):
        for pregunta in (
            "¿Cómo estará la temperatura mañana?",
            "Pronóstico de humedad",
            "¿Subirá el CO2?",
            "Gráfica de la próxima semana",
            "Reporte de 2099",
        ):
            cuerpo = self._pedir(pregunta)
            self.assertIn("No puedo responder sobre el futuro", cuerpo["texto"], pregunta)
            self.assertNotIn("grafica", cuerpo)
            self.assertNotIn("reporte", cuerpo)
        self.assertFalse(Reporte.objects.exists())
        # «por la mañana» y «dentro del rango» no son futuro.
        self.assertFalse(agente.pide_futuro("¿cómo estuvo la temperatura por la mañana?"))
        self.assertFalse(agente.pide_futuro("¿está dentro del rango?"))

    def test_hoy_sin_lecturas_no_responde_con_otro_dia(self):
        # Las lecturas de temperatura pasan a ser de hace dos días.
        Lectura.objects.filter(variable_codigo="TEMP").delete()
        Lectura.objects.create(
            sensor_num=self.e.dht22.pk,
            variable_codigo="TEMP",
            valor=22,
            fecha_hora=timezone.now() - timedelta(days=2),
        )
        texto = self._pedir("¿Cómo está la temperatura hoy?")["texto"]
        self.assertTrue(texto.startswith("Hoy todavía no hay lecturas de temperatura"), texto)
        self.assertIn("La última es del", texto)
        self.assertNotIn("Ahora marca", texto)
        alertas = self._pedir("¿Hubo alertas hoy?")["texto"]
        self.assertIn("no tuvo alertas hoy", alertas)

    @override_settings(
        IA_VOTOS_PARA_APRENDER=1,
        IA_PUENTE_DISPOSITIVOS=["NUC-A"],
        IA_PUENTE_CLAVE="k",
        IA_ESPERA_SEGUNDOS=5,
    )
    def test_ia_elige_la_herramienta_y_aprende_la_ruta(self):
        puente.cola().visto(self.e.dispositivo.codigo_mqtt)
        vistos = []

        def clasificar(trabajo):
            vistos.append(trabajo["cuerpo"])
            return '{"herramienta": "variable", "variable": "temperatura", "periodo": "ahora"}'

        hilo = self._esp(clasificar)
        cuerpo = self._pedir("¿cómo anda la cosa en la bodega?")
        hilo.join()
        self.assertEqual(cuerpo["via"], "ENRUTADA")
        self.assertIn("26.4 °C", cuerpo["texto"])  # cifras de la función de siempre
        self.assertIn("format", vistos[0])
        registro = PreguntaAgente.objects.get(pk=cuerpo["registro"])
        self.assertEqual((registro.tokens_entrada, registro.tokens_salida), (120, 18))
        self.cliente.post(
            "/api/v1/agente/calificar/", {"registro": registro.num, "voto": "si"}, format="json"
        )
        # Con el 👍 la ruta queda aprendida: ya no se pregunta a la IA.
        self._pedir("¿hay alertas?")  # corta la racha: si no, sería una petición repetida
        otra = self._pedir("¿Cómo anda la cosa en la bodega?")
        self.assertEqual(otra["via"], "BANCO")
        self.assertIn("26.4 °C", otra["texto"])

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k", IA_ESPERA_SEGUNDOS=5)
    def test_ia_dice_ninguna_herramienta(self):
        puente.cola().visto(self.e.dispositivo.codigo_mqtt)
        hilo = self._esp(
            lambda t: '{"herramienta": "ninguna", "variable": "ninguna", "periodo": "ahora"}'
        )
        cuerpo = self._pedir("¿qué opinas del clima político?")
        hilo.join()
        self.assertEqual(cuerpo["via"], "NO_ENTENDIDA")

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k", IA_ESPERA_SEGUNDOS=5)
    def test_ia_elige_el_dato_pedido(self):
        puente.cola().visto(self.e.dispositivo.codigo_mqtt)
        hilo = self._esp(
            lambda t: (
                '{"herramienta": "variable", "variable": "temperatura", '
                '"periodo": "los ultimos 7 dias", "dato": "maximo"}'
            )
        )
        cuerpo = self._pedir("¿hasta dónde llegó la cosa en la bodega?")
        hilo.join()
        self.assertEqual(cuerpo["via"], "ENRUTADA")
        registro = PreguntaAgente.objects.get(pk=cuerpo["registro"])
        self.assertIn("maximo", registro.datos["ruta"])

    def test_ia_no_inventa_fechas_ni_causas(self):
        self.assertIsNone(
            puente._limpiar("Llegó a 26.4 °C el 7 de septiembre.", {26.4, 7.0}, "26.4 °C")
        )
        self.assertIsNone(puente._limpiar("Subió debido al sol.", set(), ""))
        self.assertTrue(puente._limpiar("Llegó a 26.4 °C el lunes.", {26.4}, "el Lunes"))
        self.assertTrue(puente._limpiar("Llegó a 26.4 °C.", {26.4}, "26.4 °C"))

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k")
    def test_fuera_del_dominio_no_gasta_tokens(self):
        puente.cola().visto(self.e.dispositivo.codigo_mqtt)
        cuerpo = self._pedir("¿quién ganó el partido?")
        self.assertEqual(cuerpo["via"], "NO_ENTENDIDA")
        self.assertEqual(puente.cola().pendientes(self.e.dispositivo.codigo_mqtt), 0)

    def test_cifra_inventada_no_entra_al_banco(self):
        self.assertIsNone(aprendizaje.a_plantilla("Subirá a 31 °C.", {"actual": 23.0}))
        self.assertEqual(aprendizaje.rellenar("{actual} °C", {"actual": 22.5}), "22.5 °C")

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k")
    def test_puente_pide_clave(self):
        r = self.client.get(
            "/api/v1/puente/tomar/",
            {"dispositivo": self.e.dispositivo.codigo_mqtt},
            HTTP_X_PUENTE_CLAVE="mala",
        )
        self.assertEqual(r.status_code, 403)

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k", IA_ESPERA_SEGUNDOS=5)
    def test_sin_firma_valida_no_se_usa_la_ia(self):

        codigo = self.e.dispositivo.codigo_mqtt
        puente.recibir_latido(codigo, {"diag": "red=UTT;rssi=-72;rec=2;falla=ninguna;mem=180000"})
        self.assertTrue(puente.activo(self.e.dispositivo))
        diag = puente.diagnostico(codigo)["datos"]
        self.assertEqual((diag["red"], diag["rssi"]), ("UTT", "-72"))
        with (
            mock.patch.object(puente, "ESPERA_AUTORIZA", 1),
            mock.patch.object(puente, "_llamar_ia") as ia,
        ):
            import threading

            def falsificar():
                carga = puente.cola().siguiente_salida(3)[1]
                self.assertFalse(
                    puente.recibir_autorizacion(codigo, {"id": carga["id"], "firma": "mala"})
                )

            hilo = threading.Thread(target=falsificar)
            hilo.start()
            texto, _ = puente.redactar(self.e.dispositivo, "¿es grave?", "Está en 23 °C.", {})
            hilo.join()
        self.assertIsNone(texto)
        ia.assert_not_called()

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k")
    def test_el_ultimo_mensaje_del_esp_lo_desactiva(self):
        codigo = self.e.dispositivo.codigo_mqtt
        puente.recibir_latido(codigo, {})
        self.assertTrue(puente.activo(self.e.dispositivo))
        puente.recibir_latido(codigo, {"estado": "offline"})
        self.assertFalse(puente.activo(self.e.dispositivo))

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k")
    def test_respaldo_https_marca_activo_y_autoriza(self):
        codigo = self.e.dispositivo.codigo_mqtt
        puente.cola().guardar_reto("t1", codigo, "abc")
        r = self.client.get(
            "/api/v1/puente/tomar/",
            {"dispositivo": codigo},
            HTTP_X_PUENTE_CLAVE="k",
            HTTP_X_PUENTE_DIAG="red=UTT;rssi=-70;falla=mqtt_bloqueado",
        )
        self.assertEqual(r.json(), {"autorizadas": 1})
        self.assertTrue(puente.cola().esperar_autorizacion("t1", 1))
        self.assertTrue(puente.activo(self.e.dispositivo))
        self.assertEqual(puente.diagnostico(codigo)["datos"]["falla"], "mqtt_bloqueado")

    def test_grafica_general_del_dispositivo(self):
        cuerpo = self._pedir("dame una grafica general del dispositivo")
        self.assertEqual(cuerpo["grafica"]["elemento"], "general")
        self.assertEqual(cuerpo["grafica"]["donde"], self.e.dispositivo.nombre)


class RedaccionLocalTests(PruebaBase):
    def test_redacta_con_las_cifras(self):
        e = Escenario()
        ahora = timezone.now()
        Lectura.objects.create(
            sensor_num=e.dht22.pk, variable_codigo="TEMP", valor=29, fecha_hora=ahora
        )
        cifras = servicios.calcular_cifras(
            e.organizacion, None, ahora - timedelta(hours=1), ahora + timedelta(minutes=1)
        )
        with override_settings(IA_PROVEEDOR="local"):
            texto = ia.redactar(cifras)
        self.assertIn("29.0 °C", texto)


class CasosAgenteTests(PruebaBase):
    """El banco de casos de ``casos_agente.py``: cada cambio al agente debe seguir cumpliéndolo."""

    def test_banco_de_casos(self):
        from apps.reportes.evaluacion import evaluar

        fijar_reloj(self)
        e = Escenario()
        ahora = timezone.now()
        for i, (codigo, sensor, valor) in enumerate(
            (("TEMP", e.dht22, 22), ("HUM", e.dht22, 50), ("AIRE", e.ccs811, 600))
        ):
            Lectura.objects.create(
                sensor_num=sensor.pk,
                variable_codigo=codigo,
                valor=valor,
                fecha_hora=ahora - timedelta(minutes=5 - i),
            )
        e.dht22.funcion = "Temperatura y humedad relativa"
        e.dht22.save()
        e.ccs811.funcion = "Calidad del aire (eCO2)"
        e.ccs811.save()
        fallas = [
            f"{r.caso['pregunta']!r}: {'; '.join(r.fallas)} → {r.respuesta[:140]}"
            for r in evaluar(e.admin, e.dispositivo)
            if not r.ok
        ]
        self.assertEqual(fallas, [], "\n" + "\n".join(fallas))


class HerramientasAgenteTests(PruebaBase):
    """Catálogo de herramientas de Nico AI: banco de memoria, pendientes, detalle de alertas,
    programaciones y el reporte en dos pasos (preparar, confirmar, cancelar, vencer)."""

    def setUp(self):
        carpeta = tempfile.mkdtemp()
        medios = override_settings(MEDIA_ROOT=carpeta)
        medios.enable()
        self.addCleanup(medios.disable)
        fijar_reloj(self)
        self.e = Escenario()
        self.ahora = timezone.now()
        self.lectura = Lectura.objects.create(
            sensor_num=self.e.dht22.pk,
            variable_codigo="TEMP",
            valor=31,
            fecha_hora=self.ahora - timedelta(minutes=3),
        )

    def _pedir(self, usuario, pregunta, anterior=""):
        r = cliente_de(usuario).post(
            "/api/v1/agente/",
            {"pregunta": pregunta, "dispositivo": self.e.dispositivo.pk, "anterior": anterior},
            format="json",
        )
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def _alerta(self, umbral=None, **campos):
        return Alerta.objects.create(
            umbral=umbral or self.e.umbral_temp,
            lectura_num=self.lectura.num,
            lectura_fecha_hora=self.lectura.fecha_hora,
            lectura_valor=self.lectura.valor,
            nivel=Alerta.Nivel.PELIGRO,
            tipo=Alerta.Tipo.POR_ENCIMA,
            **campos,
        )

    def test_banco_explica_con_texto_fijo(self):
        banco = herramientas.banco()
        r = self._pedir(self.e.admin, "¿por qué dice calentando?")
        calentando = next(e for e in banco["explicaciones"] if e["clave"] == "calentando")
        self.assertEqual(r["texto"], calentando["texto"])
        self.assertIn("certifica", self._pedir(self.e.admin, "¿cumplimos la norma?")["texto"])
        r = self._pedir(self.e.analista, "¿qué puedes hacer?")
        self.assertEqual(r["texto"], banco["capacidades"]["ANALISTA"])
        consulta = herramientas.consultar_banco_memoria(intencion="reporte")
        self.assertEqual(
            consulta["preguntas_faltantes"]["periodo"], banco["preguntas_faltantes"]["periodo"]
        )

    def test_cambios_fuera_de_alcance(self):
        r = self._pedir(self.e.admin, "atiende la alerta de ayer")
        self.assertIn("panel de Alertas", r["texto"])
        r = self._pedir(self.e.admin, "cambia el intervalo de muestreo a 30 segundos")
        self.assertIn("No puedo modificar dispositivos", r["texto"])

    def test_pendientes_de_su_alcance_y_aislados(self):
        self._alerta()
        otra = Escenario("b")
        lectura = Lectura.objects.create(
            sensor_num=otra.dht22.pk, variable_codigo="TEMP", valor=40, fecha_hora=self.ahora
        )
        Alerta.objects.create(
            umbral=otra.umbral_temp,
            lectura_num=lectura.num,
            lectura_fecha_hora=lectura.fecha_hora,
            lectura_valor=40,
            nivel=Alerta.Nivel.ADVERTENCIA,
            tipo=Alerta.Tipo.POR_ENCIMA,
        )
        r = self._pedir(self.e.admin, "¿qué hay pendiente?")
        self.assertIn("1 alerta pendiente: 1 de peligro", r["texto"])
        self.assertNotIn(otra.dispositivo.nombre, r["texto"])
        # Un supervisor de otra área no ve las alertas de esta.
        self.e.supervisor.area = self.e.otra_area
        self.e.supervisor.save(update_fields=["area"])
        texto = herramientas.pendientes(self.e.supervisor)["texto"]
        self.assertIn("No hay alertas pendientes", texto)

    def _otro_dispositivo(self, valor=40):
        """Un segundo dispositivo de la misma área, sin operador, con una alerta pendiente."""
        otro = Dispositivo.objects.create(
            area=self.e.area,
            nombre="Nodo hermano",
            codigo_mqtt="NUC-HERMANO",
            registrado_por=self.e.admin,
        )
        sensor = Sensor.objects.create(dispositivo=otro, modelo="DHT22")
        umbral = Umbral.objects.create(
            dispositivo=otro,
            variable_id=roles.VARIABLE_TEMPERATURA,
            configurado_por=self.e.admin,
            peligro_min=15,
            advertencia_min=18,
            advertencia_max=25,
            peligro_max=28,
        )
        lectura = Lectura.objects.create(
            sensor_num=sensor.pk, variable_codigo="TEMP", valor=valor, fecha_hora=self.ahora
        )
        return Alerta.objects.create(
            umbral=umbral,
            lectura_num=lectura.num,
            lectura_fecha_hora=lectura.fecha_hora,
            lectura_valor=valor,
            nivel=Alerta.Nivel.ADVERTENCIA,
            tipo=Alerta.Tipo.POR_ENCIMA,
        )

    def test_resumen_de_pendientes_con_todo_el_alcance(self):
        """«Resume mis alertas pendientes» llega con un dispositivo seleccionado, pero cuenta
        las de todo el alcance de la persona (las de otro dispositivo de la misma área también)."""
        self._alerta()
        self._otro_dispositivo()
        total = cliente_de(self.e.admin).get("/api/v1/alertas/?estado=PENDIENTE").json()
        total = total["count"] if isinstance(total, dict) else len(total)
        self.assertEqual(total, 2)
        r = self._pedir(self.e.admin, "Resume mis alertas pendientes")
        self.assertEqual(r["via"], "PREDEFINIDA")
        self.assertTrue(
            r["texto"].startswith("Tienes 2 alertas pendientes (1 crítica)"), r["texto"]
        )
        self.assertIn("Nodo hermano", r["texto"])
        self.assertNotIn("En los últimos 7 días", r["texto"])
        # Con el mismo alcance responde el supervisor del área.
        r = self._pedir(self.e.supervisor, "Resume mis alertas pendientes")
        self.assertTrue(r["texto"].startswith("Tienes 2 alertas pendientes"), r["texto"])

    def test_resumen_de_pendientes_dos_veces_seguidas(self):
        self._alerta()
        primera = self._pedir(self.e.admin, "Resume mis alertas pendientes")
        self.assertTrue(primera["texto"].startswith("Tienes 1 alerta pendiente"), primera["texto"])
        self._otro_dispositivo()
        segunda = self._pedir(self.e.admin, "Resume mis alertas pendientes")
        self.assertNotEqual(segunda["via"], "REPETIDA")
        self.assertNotIn("Repetiste", segunda["texto"])
        self.assertTrue(
            segunda["texto"].startswith("Tienes 2 alertas pendientes"), segunda["texto"]
        )
        tercera = self._pedir(self.e.admin, "Resume mis alertas pendientes")
        self.assertNotEqual(tercera["via"], "REPETIDA")

    def test_resumen_de_pendientes_con_alcance_de_area_y_organizacion(self):
        """Con alcance AREA u ORGANIZACION también gana «Tienes N…» (mismo N que /alertas/) y
        nunca el resumen de 7 días ni «Repetiste», aunque se pida varias veces."""
        self._alerta()
        self._otro_dispositivo()
        total = cliente_de(self.e.admin).get("/api/v1/alertas/?estado=PENDIENTE").json()
        total = total["count"] if isinstance(total, dict) else len(total)
        self.assertEqual(total, 2)
        for extra in ({"alcance": "AREA", "area": self.e.area.pk}, {"alcance": "ORGANIZACION"}):
            for _ in range(2):
                r = cliente_de(self.e.admin).post(
                    "/api/v1/agente/",
                    {"pregunta": "Resume mis alertas pendientes", **extra},
                    format="json",
                )
                self.assertEqual(r.status_code, 200, r.content)
                cuerpo = r.json()
                self.assertEqual(cuerpo["via"], "PREDEFINIDA")
                self.assertTrue(
                    cuerpo["texto"].startswith("Tienes 2 alertas pendientes (1 crítica)"),
                    (extra, cuerpo["texto"]),
                )
                self.assertNotIn("En los últimos 7 días", cuerpo["texto"])
                self.assertNotIn("Repetiste", cuerpo["texto"])

    def test_resumen_de_pendientes_con_alcance_sigue_el_puente_del_supervisor(self):
        """Igual que con un dispositivo: un SUPER sin ESP de Nico asignado recibe 503 antes."""
        self._alerta()
        self.e.area.puente_nico = None
        self.e.area.save(update_fields=["puente_nico"])
        r = cliente_de(self.e.supervisor).post(
            "/api/v1/agente/",
            {
                "pregunta": "Resume mis alertas pendientes",
                "alcance": "AREA",
                "area": self.e.area.pk,
            },
            format="json",
        )
        self.assertEqual(r.status_code, 503, r.content)

    def test_resumen_de_pendientes_variantes_y_sin_alertas(self):
        for frase in (
            "resumen de mis alertas pendientes",
            "Resume las alertas pendientes",
            "dame un resumen de mis alertas pendientes",
            "resumen de alertas pendientes.",
        ):
            r = self._pedir(self.e.admin, frase)
            self.assertTrue(r["texto"].startswith("No tienes alertas pendientes"), (frase, r))
            self.assertEqual(r["via"], "PREDEFINIDA")
        self._alerta()
        r = self._pedir(self.e.admin, "resumen de mis alertas pendientes")
        self.assertTrue(r["texto"].startswith("Tienes 1 alerta pendiente (1 crítica)"), r["texto"])
        # «Resume» sin las alertas pendientes sigue su camino de siempre.
        self.assertFalse(herramientas.pide_resumen_pendientes("resume el reporte de hoy"))
        self.assertFalse(herramientas.pide_resumen_pendientes("resume mis alertas de ayer"))

    def test_resumen_de_pendientes_del_operador_solo_su_equipo(self):
        self._alerta()
        self._otro_dispositivo()
        self.e.operador.acceso_agente = True
        self.e.operador.save(update_fields=["acceso_agente"])
        r = self._pedir(self.e.operador, "Resume mis alertas pendientes")
        self.assertTrue(r["texto"].startswith("Tienes 1 alerta pendiente (1 crítica)"), r["texto"])
        self.assertNotIn("Nodo hermano", r["texto"])
        lista = cliente_de(self.e.operador).get("/api/v1/alertas/?estado=PENDIENTE").json()
        self.assertEqual(lista["count"] if isinstance(lista, dict) else len(lista), 1)

    def test_repetida_de_una_repetida_no_duplica_el_aviso(self):
        """Si el registro previo ya es una «Repetiste…» (la original quedó fuera de los 15 min),
        el texto no antepone otro «Repetiste»."""
        pregunta = "¿cómo está la temperatura?"
        original = self._pedir(self.e.admin, pregunta)
        self.assertNotEqual(original["via"], "REPETIDA")
        repetida = self._pedir(self.e.admin, pregunta)
        self.assertEqual(repetida["via"], "REPETIDA")
        self.assertEqual(repetida["texto"].count("Repetiste"), 1)
        # La original sale de la ventana; solo queda la repetida como previa.
        PreguntaAgente.objects.exclude(via="REPETIDA").update(
            fecha=timezone.now() - timedelta(minutes=40)
        )
        otra = self._pedir(self.e.admin, pregunta)
        self.assertEqual(otra["via"], "REPETIDA")
        self.assertEqual(otra["texto"].count("Repetiste"), 1, otra["texto"])
        self.assertIn(original["texto"], otra["texto"])

    def test_detalle_de_la_alerta(self):
        alerta = self._alerta(
            estado=Alerta.Estado.ATENDIDA,
            atendida_por=self.e.supervisor,
            fecha_atencion=self.ahora,
        )
        r = self._pedir(self.e.admin, "¿quién atendió la alerta?")
        self.assertIn("31 °C", r["texto"])
        self.assertIn("atendida", r["texto"].lower())
        self.assertIn(self.e.supervisor.get_full_name() or "alguien", r["texto"])
        alerta.delete()
        r = self._pedir(self.e.admin, "detalle de la última alerta")
        self.assertIn("no tiene alertas", r["texto"])

    def test_programaciones_propias(self):
        ProgramacionReporte.objects.create(
            organizacion=self.e.organizacion,
            area=self.e.area,
            creada_por=self.e.supervisor,
            frecuencia=ProgramacionReporte.Frecuencia.SEMANAL,
            dia_semana=0,
            destinatarios=[self.e.supervisor.pk],
            proxima_ejecucion=self.ahora + timedelta(days=2),
        )
        r = self._pedir(self.e.supervisor, "¿qué reportes tengo programados?")
        self.assertIn("semanal", r["texto"])
        r = self._pedir(self.e.analista, "¿qué reportes tengo programados?")
        self.assertIn("No tienes reportes programados", r["texto"])

    def test_reporte_pide_periodo_y_se_puede_cancelar(self):
        r = self._pedir(self.e.supervisor, "hazme un reporte")
        self.assertEqual(r["codigo"], "datos_faltantes")
        r = self._pedir(self.e.supervisor, "de hoy", "hazme un reporte")
        self.assertIn("¿Lo genero?", r["texto"])
        r = self._pedir(self.e.supervisor, "cancela")
        self.assertIn("cancelé", r["texto"])
        r = self._pedir(self.e.supervisor, "sí")
        self.assertNotIn("reporte", r)
        self.assertFalse(Reporte.objects.exists())

    @override_settings(IA_PROVEEDOR="local")
    def test_accion_vencida_no_genera(self):
        r = self._pedir(self.e.supervisor, "genera el reporte de hoy")
        registro = PreguntaAgente.objects.order_by("-num").first()
        registro.datos["accion"]["vence"] = (self.ahora - timedelta(minutes=1)).isoformat()
        registro.save(update_fields=["datos"])
        r = self._pedir(self.e.supervisor, "sí")
        self.assertEqual(r["codigo"], "accion_vencida")
        self.assertFalse(Reporte.objects.exists())
        # «Sí» a volver a prepararlo: prepara de nuevo, sin generar.
        r = self._pedir(self.e.supervisor, "sí")
        self.assertIn("¿Lo genero?", r["texto"])
        self.assertFalse(Reporte.objects.exists())

    def test_reporte_sin_datos_del_periodo(self):
        r = self._pedir(self.e.analista, "reporte de enero de 2020")
        self.assertIn(r.get("codigo"), ("sin_datos", "periodo_invalido"))
        self.assertNotIn("accion", r)

    def _nombrar(self):
        for u, nombre, apellido in (
            (self.e.supervisor, "Ana", "López"),
            (self.e.analista, "Ana", "Ruiz"),
            (self.e.admin, "Luis", "Mora"),
        ):
            u.nombre, u.primer_apellido = nombre, apellido
            u.save(update_fields=["nombre", "primer_apellido"])

    def test_programar_con_confirmacion(self):
        self._nombrar()
        r = self._pedir(self.e.admin, "programa un reporte semanal")
        self.assertEqual(r["codigo"], "datos_faltantes")  # falta a quién
        r = self._pedir(self.e.admin, "para Ana")
        self.assertEqual(r["codigo"], "ambiguo")  # dos Anas
        r = self._pedir(self.e.admin, "Ana López y a mí")
        self.assertIn("¿Lo programo?", r["texto"])
        self.assertFalse(ProgramacionReporte.objects.exists())
        r = self._pedir(self.e.admin, "sí")
        p = ProgramacionReporte.objects.get()
        self.assertEqual(p.frecuencia, "SEMANAL")
        self.assertEqual(p.area, self.e.dispositivo.area)  # solo el área, nunca la organización
        self.assertEqual(set(p.destinatarios), {self.e.supervisor.pk, self.e.admin.pk})
        # Cambiar la frecuencia y agregar a alguien, y cancelar.
        r = self._pedir(self.e.admin, "cambia la programación semanal a mensual")
        self.assertIn("mensual", r["texto"])
        self._pedir(self.e.admin, "sí")
        p.refresh_from_db()
        self.assertEqual(p.frecuencia, "MENSUAL")
        self._pedir(self.e.admin, "agrega a Ana Ruiz a la programación")
        self._pedir(self.e.admin, "sí")
        p.refresh_from_db()
        self.assertIn(self.e.analista.pk, p.destinatarios)
        r = self._pedir(self.e.admin, "cancela la programación")
        self.assertIn("¿La cancelo?", r["texto"])
        self._pedir(self.e.admin, "sí")
        p.refresh_from_db()
        self.assertFalse(p.activa)

    def test_no_programa_para_otra_organizacion(self):
        otra = Escenario("b")
        otra.supervisor.nombre, otra.supervisor.primer_apellido = "Zoe", "Paz"
        otra.supervisor.save(update_fields=["nombre", "primer_apellido"])
        r = self._pedir(self.e.admin, "programa un reporte diario para Zoe Paz")
        self.assertEqual(r["codigo"], "datos_faltantes")
        self.assertNotIn("Zoe", r["texto"])

    @override_settings(IA_PROVEEDOR="local")
    def test_reporte_y_envio_por_correo(self):
        self._nombrar()
        r = self._pedir(self.e.admin, "genera el reporte de hoy y envíaselo a Ana López")
        self.assertIn("enviarlo por correo a Ana López", r["texto"])
        self.assertEqual(len(mail.outbox), 0)
        r = self._pedir(self.e.admin, "sí")
        self.assertIn("reporte", r)
        self.assertEqual(mail.outbox[-1].to, [self.e.supervisor.correo])
        # Reenviar el último reporte a otra persona.
        r = self._pedir(self.e.admin, "envía el último reporte a Ana Ruiz")
        self.assertIn("¿Lo envío?", r["texto"])
        self._pedir(self.e.admin, "sí")
        self.assertEqual(mail.outbox[-1].to, [self.e.analista.correo])
        self.assertEqual(len(mail.outbox), 2)

    def test_analista_consulta_programaciones_pero_no_las_cambia(self):
        mensaje = "Solo ADMIN y SUPER pueden programar reportes."
        r = self._pedir(self.e.analista, "programa un reporte semanal para mí")
        self.assertEqual(r["codigo"], "sin_permiso")
        self.assertEqual(r["texto"], mensaje)
        r = self._pedir(self.e.analista, "cancela la programación")
        self.assertEqual(r["codigo"], "sin_permiso")
        self.assertEqual(r["texto"], mensaje)
        r = self._pedir(self.e.analista, "¿qué reportes tengo programados?")
        self.assertNotEqual(r.get("codigo"), "sin_permiso")

    def test_operador_no_envia_ni_programa(self):
        self.e.operador.acceso_agente = True
        self.e.operador.save(update_fields=["acceso_agente"])
        self.e.dispositivo.operador = self.e.operador
        self.e.dispositivo.save(update_fields=["operador"])
        r = self._pedir(self.e.operador, "programa un reporte semanal para mí")
        self.assertEqual(r["codigo"], "sin_permiso")

    def test_limite_por_carga_del_servidor(self):
        with (
            mock.patch.object(carga, "memoria_disponible_mb", return_value=300),
            override_settings(NUCLEO_AGENTE_LIMITE_CRITICA=2),
        ):
            self.assertTrue(carga.ia_suspendida())
            self._pedir(self.e.admin, "¿qué hay pendiente?")
            self._pedir(self.e.admin, "¿sigue conectado?")
            r = self._pedir(self.e.admin, "¿cómo está la temperatura?")
            self.assertEqual(r["codigo"], "limite_peticiones")
            precarga = cliente_de(self.e.admin).post(
                "/api/v1/agente/",
                {"pregunta": "hola", "dispositivo": self.e.dispositivo.pk, "precarga": True},
                format="json",
            )
            self.assertEqual(precarga.status_code, 429)

    def test_mantenimiento(self):
        carpeta = Path(tempfile.mkdtemp())
        with override_settings(NUCLEO_AGENTE_MANTENIMIENTO=str(carpeta / "marca")):
            call_command("agente_mantenimiento", "on", stdout=StringIO())
            r = self._pedir(self.e.admin, "¿cómo está la temperatura?")
            self.assertEqual(r["codigo"], "mantenimiento")
            call_command("agente_mantenimiento", "off", stdout=StringIO())
            r = self._pedir(self.e.admin, "¿cómo está la temperatura?")
            self.assertNotIn("codigo", r)

    def test_periodo_con_rango_explicito_es_inclusivo(self):
        from datetime import datetime

        from apps.reportes import agente

        ahora = timezone.make_aware(datetime(2026, 11, 20, 12, 0))
        inicio, fin, descripcion = agente.periodo_de("del 3/11 al 10/11", ahora=ahora)
        self.assertEqual(inicio.date().isoformat(), "2026-11-03")
        self.assertEqual(fin.date().isoformat(), "2026-11-11")
        self.assertIn("3 de noviembre", descripcion)
        self.assertIn("10 de noviembre", descripcion)

        inicio, fin, _ = agente.periodo_de("del 1 al 15 de noviembre", ahora=ahora)
        self.assertEqual(inicio.date().isoformat(), "2026-11-01")
        self.assertEqual(fin.date().isoformat(), "2026-11-16")

    def test_un_rango_de_mas_de_31_dias_se_explica(self):
        r = self._pedir(self.e.admin, "genera el reporte del 1 de octubre al 30 de noviembre")
        self.assertIn("31 días", r["texto"])

    def test_formato_ambiguo_pregunta_con_opciones(self):
        for nombre in ("Ejecutivo", "Ejecutivo de dirección"):
            formato = FormatoReporte.objects.create(organizacion=self.e.organizacion, nombre=nombre)
            VersionFormato.objects.create(formato=formato, numero=1, conf=formatos.CONF_OPERATIVO)
        r = self._pedir(self.e.admin, "genera el reporte de esta semana con el formato Ejecutivo")
        self.assertEqual(r["codigo"], "ambiguo")
        self.assertGreaterEqual(len(r["opciones"]), 2)
        self.assertTrue(any("Ejecutivo" in opcion for opcion in r["opciones"]))

    def test_programacion_entiende_dia_y_hora(self):
        r = herramientas.preparar_programacion(
            self.e.admin,
            self.e.dispositivo,
            "programa un reporte semanal cada viernes a las 9:30 para mí",
        )
        self.assertIn("viernes", r["texto"])
        self.assertIn("09:30", r["texto"])
        self.assertEqual(r["accion"]["hora"], "09:30")
        self.assertEqual(r["accion"]["dia_semana"], 4)

    def test_reporte_entiende_formato_y_alcance(self):
        self.e.area.nombre = "Laboratorio"
        self.e.area.save(update_fields=["nombre"])
        self.e.otra_area.nombre = "Moldeo"
        self.e.otra_area.save(update_fields=["nombre"])
        r = herramientas.preparar_reporte(
            self.e.admin,
            self.e.dispositivo,
            "genera el reporte de Laboratorio y Moldeo de esta semana con el formato Cumplimiento",
        )
        self.assertIn("Cumplimiento", r["texto"])
        self.assertEqual(r["accion"]["areas"], [self.e.area.pk, self.e.otra_area.pk])
        self.assertIsNone(r["accion"]["area"])
        self.assertIsNotNone(r["accion"]["formato"])


class TituloReporteTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.formato = FormatoReporte.objects.create(
            organizacion=self.e.organizacion, nombre="Operativo detallado"
        )
        self.version = VersionFormato.objects.create(
            formato=self.formato, numero=1, conf=formatos.CONF_OPERATIVO
        )
        self.inicio = timezone.make_aware(datetime(2026, 11, 1, 0, 0))
        self.fin = timezone.make_aware(datetime(2026, 11, 26, 0, 0))

    def _reporte(self, **extra):
        datos = {
            "organizacion": self.e.organizacion,
            "area": self.e.area,
            "formato_version": self.version,
            "origen": Reporte.Origen.MANUAL,
            "periodo_inicio": self.inicio,
            "periodo_fin": self.fin,
            "contenido": "Texto",
            "estado": Reporte.Estado.LISTO,
        }
        datos.update(extra)
        return Reporte.objects.create(**datos)

    def test_titulo_con_area(self):
        self.assertEqual(
            titulo_reporte(self._reporte()),
            "Operativo detallado · Área a · 1–25 nov 2026",
        )

    def test_titulo_con_toda_la_organizacion(self):
        self.assertEqual(
            titulo_reporte(self._reporte(area=None)),
            "Operativo detallado · Toda la organización · 1–25 nov 2026",
        )

    def test_sin_formato_usa_reporte(self):
        self.assertEqual(
            titulo_reporte(self._reporte(formato_version=None)),
            "Reporte · Área a · 1–25 nov 2026",
        )


class ReporteListaTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.ahora = timezone.now()
        self.formato = FormatoReporte.objects.create(
            organizacion=self.e.organizacion, nombre="Formato de lista"
        )
        self.version = VersionFormato.objects.create(
            formato=self.formato, numero=1, conf=formatos.CONF_OPERATIVO
        )
        self.reporte = self._crear("Reporte de temperatura", area=self.e.area)
        self.otro = self._crear("Reporte de humedad", area=self.e.otra_area)

    def _crear(self, titulo, **extra):
        datos = {
            "organizacion": self.e.organizacion,
            "area": self.e.area,
            "origen": Reporte.Origen.MANUAL,
            "periodo_inicio": self.ahora - timedelta(hours=2),
            "periodo_fin": self.ahora,
            "cifras": {"titulo": titulo},
            "contenido": "Texto",
            "estado": Reporte.Estado.LISTO,
        }
        datos.update(extra)
        return Reporte.objects.create(**datos)

    def _lista(self, usuario=None, **params):
        return cliente_de(usuario or self.e.admin).get("/api/v1/reportes/", params)

    def test_filtros_por_texto_area_formato_origen_estado_y_fechas(self):
        self.reporte.formato_version = self.version
        self.reporte.save(update_fields=["formato_version"])
        self.assertEqual(
            [r["num"] for r in self._lista(q="temperatura").json()["results"]],
            [self.reporte.num],
        )
        self.assertEqual(
            [r["num"] for r in self._lista(area=self.e.otra_area.pk).json()["results"]],
            [self.otro.num],
        )
        self.assertEqual(
            [r["num"] for r in self._lista(formato=self.formato.pk).json()["results"]],
            [self.reporte.num],
        )
        self.assertEqual(
            [r["num"] for r in self._lista(origen="MANUAL").json()["results"]],
            [self.otro.num, self.reporte.num],
        )
        self.assertEqual(
            [r["num"] for r in self._lista(estado="LISTO").json()["results"]],
            [self.otro.num, self.reporte.num],
        )
        self.assertEqual(
            [
                r["num"]
                for r in self._lista(desde=(self.ahora + timedelta(days=1)).isoformat()).json()[
                    "results"
                ]
            ],
            [],
        )

    def test_los_archivados_se_ocultan_salvo_que_se_pidan(self):
        self.reporte.archivado = True
        self.reporte.save(update_fields=["archivado"])
        self.assertEqual([r["num"] for r in self._lista().json()["results"]], [self.otro.num])
        self.assertEqual(
            sorted(r["num"] for r in self._lista(archivados=1).json()["results"]),
            sorted([self.reporte.num, self.otro.num]),
        )

    def test_el_supervisor_solo_ve_su_area(self):
        self.otro.area = self.e.otra_area
        self.otro.save(update_fields=["area"])
        r = self._lista(self.e.supervisor)
        self.assertEqual([fila["num"] for fila in r.json()["results"]], [self.reporte.num])

    def test_archivar_y_desarchivar(self):
        r = cliente_de(self.e.analista).post(f"/api/v1/reportes/{self.reporte.num}/archivar/")
        self.assertEqual(r.status_code, 200)
        self.reporte.refresh_from_db()
        self.assertTrue(self.reporte.archivado)
        r = cliente_de(self.e.analista).post(f"/api/v1/reportes/{self.reporte.num}/desarchivar/")
        self.assertEqual(r.status_code, 200)
        self.reporte.refresh_from_db()
        self.assertFalse(self.reporte.archivado)

    def test_repetir_conserva_alcance_y_formato(self):
        self.reporte.formato_version = self.version
        self.reporte.save(update_fields=["formato_version"])
        r = cliente_de(self.e.admin).post(
            f"/api/v1/reportes/{self.reporte.num}/repetir/",
            {
                "periodo_inicio": (self.ahora - timedelta(days=1)).isoformat(),
                "periodo_fin": self.ahora.isoformat(),
            },
            format="json",
        )
        self.assertEqual(r.status_code, 201, r.content)
        nuevo = r.json()
        self.assertEqual(nuevo["area"], self.e.area.pk)
        self.assertEqual(nuevo["formato"], self.formato.pk)
        self.assertEqual(nuevo["estado"], "GENERANDO")
        self.assertNotEqual(nuevo["num"], self.reporte.num)


class ProcesadorColaTests(PruebaTransaccional):
    def test_dos_procesadores_no_toman_el_mismo_reporte(self):
        e = Escenario()
        ahora = timezone.now()
        reporte = Reporte.objects.create(
            organizacion=e.organizacion,
            area=e.area,
            origen=Reporte.Origen.MANUAL,
            periodo_inicio=ahora - timedelta(hours=1),
            periodo_fin=ahora,
            estado=Reporte.Estado.GENERANDO,
        )
        tomado = Event()
        liberar = Event()
        vistos = []

        def procesador():
            try:
                with transaction.atomic():
                    fila = (
                        Reporte.objects.select_for_update(skip_locked=True)
                        .filter(estado=Reporte.Estado.GENERANDO)
                        .first()
                    )
                    vistos.append(fila.num if fila else None)
                    tomado.set()
                    liberar.wait(5)
            finally:
                connections.close_all()

        primero = Thread(target=procesador)
        primero.start()
        self.assertTrue(tomado.wait(5))
        segundo = Thread(target=procesador)
        segundo.start()
        segundo.join(5)
        liberar.set()
        primero.join(5)

        self.assertIn(None, vistos)
        self.assertEqual([v for v in vistos if v is not None], [reporte.num])


class EnvioReporteTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.ahora = timezone.now()
        self.reporte = Reporte.objects.create(
            organizacion=self.e.organizacion,
            area=self.e.area,
            generado_por=self.e.analista,
            origen=Reporte.Origen.MANUAL,
            periodo_inicio=self.ahora - timedelta(days=7),
            periodo_fin=self.ahora,
            cifras={"alcance": "Laboratorio", "titulo": "Reporte de prueba"},
            contenido="Análisis",
        )

    def test_un_envio_correcto_queda_en_el_historial(self):
        with mock.patch("apps.reportes.servicios.correo.enviar", return_value=1):
            correos = servicios.enviar_reporte(self.reporte, [self.e.analista.pk])

        self.assertEqual(correos, [self.e.analista.correo])
        envio = EnvioReporte.objects.get(reporte=self.reporte)
        self.assertEqual(envio.resultado, EnvioReporte.Resultado.OK)
        self.assertEqual(envio.origen, EnvioReporte.Origen.MANUAL)
        self.assertEqual(envio.enviado_por, self.e.analista)
        self.assertEqual(
            envio.destinatarios,
            [{"num": self.e.analista.pk, "nombre": self.e.analista.get_full_name()}],
        )
        self.assertIsNone(envio.error)

    def test_un_envio_fallido_guarda_el_error(self):
        with mock.patch(
            "apps.reportes.servicios.correo.enviar",
            side_effect=RuntimeError("SMTP sin respuesta"),
        ):
            with self.assertRaisesMessage(RuntimeError, "SMTP sin respuesta"):
                servicios.enviar_reporte(self.reporte, [self.e.analista.pk])

        envio = EnvioReporte.objects.get(reporte=self.reporte)
        self.assertEqual(envio.resultado, EnvioReporte.Resultado.FALLO)
        self.assertIn("SMTP sin respuesta", envio.error)

    def test_el_serializer_devuelve_los_envios_mas_recientes(self):
        for _numero in range(12):
            EnvioReporte.objects.create(
                reporte=self.reporte,
                origen=EnvioReporte.Origen.MANUAL,
                destinatarios=[{"num": self.e.analista.pk, "nombre": "Analista"}],
                resultado=EnvioReporte.Resultado.OK,
            )
        respuesta = cliente_de(self.e.admin).get(f"/api/v1/reportes/{self.reporte.num}/")

        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        self.assertEqual(len(respuesta.json()["envios"]), 10)

    def test_la_lista_no_hace_una_consulta_de_envios_por_reporte(self):
        cliente = cliente_de(self.e.admin)
        for _numero in range(2):
            EnvioReporte.objects.create(
                reporte=self.reporte,
                origen=EnvioReporte.Origen.MANUAL,
                destinatarios=[],
                resultado=EnvioReporte.Resultado.OK,
            )
        with CaptureQueriesContext(connections["default"]) as uno:
            self.assertEqual(cliente.get("/api/v1/reportes/").status_code, 200)
        for numero in range(4):
            reporte = Reporte.objects.create(
                organizacion=self.e.organizacion,
                area=self.e.area,
                generado_por=self.e.analista,
                origen=Reporte.Origen.MANUAL,
                periodo_inicio=self.ahora - timedelta(days=7),
                periodo_fin=self.ahora,
                cifras={"titulo": f"Reporte {numero}"},
                contenido="",
            )
            for _envio in range(2):
                EnvioReporte.objects.create(
                    reporte=reporte,
                    origen=EnvioReporte.Origen.MANUAL,
                    destinatarios=[],
                    resultado=EnvioReporte.Resultado.OK,
                )
        with CaptureQueriesContext(connections["default"]) as cinco:
            self.assertEqual(cliente.get("/api/v1/reportes/").status_code, 200)
        self.assertLessEqual(len(cinco), len(uno))
        with self.assertNumQueries(len(cinco)):
            self.assertEqual(cliente.get("/api/v1/reportes/").status_code, 200)


class FiltroPeriodoTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.ahora = timezone.now()

    def _reporte(self, inicio, fin, titulo):
        return Reporte.objects.create(
            organizacion=self.e.organizacion,
            area=self.e.area,
            generado_por=self.e.analista,
            origen=Reporte.Origen.MANUAL,
            periodo_inicio=inicio,
            periodo_fin=fin,
            cifras={"titulo": titulo},
            contenido="",
        )

    def test_el_filtro_por_periodo_usa_solapamiento_y_fin_exclusivo(self):
        hoy = timezone.localtime(self.ahora).replace(hour=0, minute=0, second=0, microsecond=0)
        inicio_mes = hoy.replace(day=1)
        inicio_anterior = (inicio_mes - timedelta(days=1)).replace(day=1)
        anterior = self._reporte(inicio_anterior, inicio_mes, "Mes anterior")
        actual = self._reporte(inicio_mes, inicio_mes + timedelta(days=10), "Este mes")
        self._reporte(
            inicio_anterior - timedelta(days=40),
            inicio_anterior - timedelta(days=20),
            "Viejo",
        )

        respuesta = cliente_de(self.e.admin).get(
            "/api/v1/reportes/",
            {"desde": inicio_anterior.isoformat(), "hasta": inicio_mes.isoformat()},
        )

        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        numeros = [fila["num"] for fila in respuesta.json()["results"]]
        self.assertIn(anterior.num, numeros)
        self.assertNotIn(actual.num, numeros)
        self.assertEqual(len(numeros), 1)

    def test_el_filtro_incluye_un_reporte_que_empieza_el_mismo_dia_del_limite(self):
        inicio = timezone.localtime(self.ahora).replace(hour=0, minute=0, second=0, microsecond=0)
        reporte = self._reporte(inicio, inicio + timedelta(days=1), "Del día")

        respuesta = cliente_de(self.e.admin).get(
            "/api/v1/reportes/",
            {
                "desde": (inicio + timedelta(days=1)).isoformat(),
                "hasta": (inicio + timedelta(days=2)).isoformat(),
            },
        )

        numeros = [fila["num"] for fila in respuesta.json()["results"]]
        self.assertNotIn(reporte.num, numeros)


class SugerenciasInicioTests(PruebaBase):
    def test_las_sugerencias_no_nombran_areas_de_otra_organizacion(self):
        e = Escenario()
        Escenario("b")
        respuesta = cliente_de(e.supervisor).get(
            "/api/v1/agente/sugerencias/",
            {"dispositivo": e.dispositivo.pk},
        )

        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        inicio = respuesta.json()["inicio"]
        self.assertEqual(len(inicio), 4)
        textos = " ".join(s["texto"] for s in inicio)
        self.assertIn(e.area.nombre, textos)
        self.assertNotIn("Área b", textos)
        self.assertNotIn("Otra b", textos)
        for sugerencia in inicio:
            self.assertTrue(sugerencia["icono"])
            self.assertTrue(sugerencia["titulo"])
            self.assertTrue(sugerencia["texto"])


class AlcanceNicoTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.ahora = timezone.now()
        self.e.dispositivo.puente_ia = True
        self.e.dispositivo.save(update_fields=["puente_ia"])
        self.e.area.puente_nico = self.e.dispositivo
        self.e.area.save(update_fields=["puente_nico"])
        self.cliente = cliente_de(self.e.supervisor)
        puente.cola().olvidar(self.e.dispositivo.codigo_mqtt)

    def _lecturas(self):
        for valor in (20.0, 24.0, 28.0):
            Lectura.objects.create(
                sensor_num=self.e.dht22.pk,
                variable_codigo="TEMP",
                valor=valor,
                fecha_hora=self.ahora - timedelta(hours=1),
            )

    def _preguntar(self, cliente, **datos):
        return cliente.post(
            "/api/v1/agente/",
            {
                "pregunta": "¿Cuál fue la temperatura promedio esta semana?",
                **datos,
            },
            format="json",
        )

    def test_asignar_un_esp_valido(self):
        r = cliente_de(self.e.admin).patch(
            f"/api/v1/areas/{self.e.area.pk}/",
            {"puente_nico": self.e.dispositivo.pk},
            format="json",
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["puente_nico"], self.e.dispositivo.pk)
        self.assertEqual(r.json()["puente_nico_nombre"], self.e.dispositivo.nombre)

    def test_rechaza_un_esp_sin_puente_ia_o_de_otra_organizacion(self):
        self.e.dispositivo.puente_ia = False
        self.e.dispositivo.save(update_fields=["puente_ia"])
        r = cliente_de(self.e.admin).patch(
            f"/api/v1/areas/{self.e.area.pk}/",
            {"puente_nico": self.e.dispositivo.pk},
            format="json",
        )
        self.assertEqual(r.status_code, 400, r.content)
        ajeno = Escenario("b").dispositivo
        ajeno.puente_ia = True
        ajeno.save(update_fields=["puente_ia"])
        r = cliente_de(self.e.admin).patch(
            f"/api/v1/areas/{self.e.area.pk}/",
            {"puente_nico": ajeno.pk},
            format="json",
        )
        self.assertEqual(r.status_code, 400, r.content)

    def test_supervisor_asigna_en_su_area_pero_no_en_otra(self):
        r = cliente_de(self.e.supervisor).patch(
            f"/api/v1/areas/{self.e.area.pk}/",
            {"puente_nico": self.e.dispositivo.pk},
            format="json",
        )
        self.assertEqual(r.status_code, 200, r.content)
        r = cliente_de(self.e.supervisor).patch(
            f"/api/v1/areas/{self.e.otra_area.pk}/",
            {"puente_nico": self.e.dispositivo.pk},
            format="json",
        )
        self.assertEqual(r.status_code, 404, r.content)

    def test_analista_no_puede_asignar_el_esp(self):
        r = cliente_de(self.e.analista).patch(
            f"/api/v1/areas/{self.e.area.pk}/",
            {"puente_nico": self.e.dispositivo.pk},
            format="json",
        )
        self.assertEqual(r.status_code, 403, r.content)

    def test_promedio_por_area_responde_con_la_cifra_y_la_fuente(self):
        self._lecturas()
        r = self._preguntar(self.cliente, alcance="AREA", area=self.e.area.pk)
        self.assertEqual(r.status_code, 200, r.content)
        cuerpo = r.json()
        self.assertIn("promedió", cuerpo["texto"])
        self.assertIn(self.e.area.nombre, cuerpo["texto"])
        self.assertEqual(cuerpo["fuente"]["lecturas"], 3)
        self.assertEqual(cuerpo["fuente"]["area"], self.e.area.pk)

    def test_area_sin_esp_asignado_no_responde(self):
        self.e.area.puente_nico = None
        self.e.area.save(update_fields=["puente_nico"])
        r = self._preguntar(cliente_de(self.e.analista), alcance="AREA", area=self.e.area.pk)
        self.assertEqual(r.status_code, 503, r.content)
        self.assertIn("no tiene un ESP de Nico asignado", r.json()["detail"])

    @override_settings(IA_PUENTE_DISPOSITIVOS=["NUC-A"], IA_PUENTE_CLAVE="k")
    def test_area_con_esp_desconectado_no_responde(self):
        r = self._preguntar(cliente_de(self.e.analista), alcance="AREA", area=self.e.area.pk)
        self.assertEqual(r.status_code, 503, r.content)
        self.assertIn("está sin conexión", r.json()["detail"])
        estado = cliente_de(self.e.analista).get(
            "/api/v1/agente/estado/", {"area": self.e.area.pk}
        )
        self.assertEqual(estado.status_code, 200, estado.content)
        self.assertFalse(estado.json()["disponible"])
        self.assertIn("está sin conexión", estado.json()["motivo"])

    def test_admin_por_organizacion_responde_sin_esp(self):
        self._lecturas()
        self.e.area.puente_nico = None
        self.e.area.save(update_fields=["puente_nico"])
        r = self._preguntar(cliente_de(self.e.admin), alcance="ORGANIZACION")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIn("Toda la organización", r.json()["texto"])

    def test_supervisor_por_organizacion_exige_alguna_area_con_esp(self):
        self._lecturas()
        r = self._preguntar(self.cliente, alcance="ORGANIZACION")
        self.assertEqual(r.status_code, 200, r.content)
        self.e.area.puente_nico = None
        self.e.area.save(update_fields=["puente_nico"])
        r = self._preguntar(self.cliente, alcance="ORGANIZACION")
        self.assertEqual(r.status_code, 503, r.content)
        self.assertIn("no tiene un ESP de Nico asignado", r.json()["detail"])

    def test_promedio_por_organizacion_responde_con_la_cifra(self):
        self._lecturas()
        r = self._preguntar(cliente_de(self.e.admin), alcance="ORGANIZACION")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIn("promedió", r.json()["texto"])
        self.assertEqual(r.json()["fuente"]["alcance"], "Toda la organización")
