"""Pruebas de los envíos de tableros, el historial y los archivados (7.7)."""

from unittest import mock

from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.analitica.models import EnvioTablero, TableroAnalitica, VersionTablero
from common import roles
from common.testing import Escenario, PruebaBase, cliente_de

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def _png(nombre="pagina.png", contenido=PNG):
    return SimpleUploadedFile(nombre, contenido, content_type="image/png")


class EnvioTableroTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.admin = cliente_de(self.e.admin)
        self.tablero = TableroAnalitica.objects.create(
            organizacion=self.e.organizacion,
            nombre="Operación",
            creado_por=self.e.admin,
        )
        VersionTablero.objects.create(
            tablero=self.tablero,
            numero=1,
            conf={
                "esquema": 2,
                "filtros": {"periodo": "7d"},
                "paginas": [
                    {
                        "id": "p1",
                        "nombre": "Resumen",
                        "tarjetas": [
                            {
                                "id": "t1",
                                "tipo": "kpi",
                                "x": 0,
                                "y": 0,
                                "w": 4,
                                "h": 2,
                                "titulo": "Cumplimiento",
                                "opciones": {},
                            }
                        ],
                    }
                ],
            },
        )
        self.url = f"/api/v1/tableros-analitica/{self.tablero.num}/enviar/"

    def _enviar(self, **cambios):
        datos = {
            "destinatarios": f"[{self.e.analista.pk}]",
            "filtros": '{"periodo": "7d"}',
            "paginas": [_png()],
        }
        datos.update(cambios)
        return self.admin.post(self.url, datos, format="multipart")

    @mock.patch("apps.analitica.envios.correo.enviar")
    def test_envia_y_registra_el_historial(self, enviar):
        r = self._enviar(asunto="Mi tablero")

        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["correos"], [self.e.analista.correo])
        enviar.assert_called_once()
        _, asunto = enviar.call_args.args
        self.assertEqual(asunto, "Mi tablero")
        envio = EnvioTablero.objects.get(tablero=self.tablero)
        self.assertEqual(envio.resultado, EnvioTablero.Resultado.OK)
        self.assertEqual(envio.paginas, 1)
        self.assertEqual(envio.filtros, {"periodo": "7d"})
        self.assertEqual(
            envio.destinatarios,
            [{"num": self.e.analista.pk, "nombre": self.e.analista.get_full_name()}],
        )
        self.assertEqual(envio.enviado_por, self.e.admin)
        self.assertEqual(len(enviar.call_args.kwargs["adjuntos"]), 1)

    def test_arma_el_correo_real_con_sus_imagenes(self):
        # Sin simular el correo: si falta un ícono o la plantilla falla, el envío no sale.
        r = self._enviar(asunto="Mi tablero")

        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, [self.e.analista.correo])
        self.assertEqual(
            EnvioTablero.objects.get(tablero=self.tablero).resultado,
            EnvioTablero.Resultado.OK,
        )

    @mock.patch("apps.analitica.envios.correo.enviar")
    def test_el_analista_puede_enviar(self, enviar):
        r = cliente_de(self.e.analista).post(
            self.url,
            {"destinatarios": [self.e.analista.pk], "paginas": [_png()]},
            format="multipart",
        )
        self.assertEqual(r.status_code, 201, r.content)
        enviar.assert_called_once()

    def test_destinatarios_dentro_del_alcance(self):
        url = "/api/v1/tableros-analitica/destinatarios/"
        todos = self.admin.get(url).json()
        self.assertEqual(
            {persona["num"] for persona in todos},
            {self.e.admin.pk, self.e.supervisor.pk, self.e.analista.pk, self.e.operador.pk},
        )

        de_area = cliente_de(self.e.analista).get(url).json()
        self.assertNotIn(self.e.admin.pk, {persona["num"] for persona in de_area})
        self.assertIn(self.e.analista.pk, {persona["num"] for persona in de_area})
        self.assertTrue(all(persona["nombre"] for persona in de_area))

    def test_el_operador_no_ve_ni_envia(self):
        operador = cliente_de(self.e.operador)
        self.assertEqual(
            operador.get(f"/api/v1/tableros-analitica/{self.tablero.num}/").status_code,
            403,
        )
        r = operador.post(
            self.url,
            {"destinatarios": f"[{self.e.analista.pk}]", "paginas": [_png()]},
            format="multipart",
        )
        self.assertEqual(r.status_code, 403, r.content)

    @mock.patch(
        "apps.analitica.envios.correo.enviar",
        side_effect=RuntimeError("sin conexión SMTP"),
    )
    def test_registra_el_fallo_del_correo(self, enviar):
        r = self._enviar()
        self.assertEqual(r.status_code, 400, r.content)
        envio = EnvioTablero.objects.get(tablero=self.tablero)
        self.assertEqual(envio.resultado, EnvioTablero.Resultado.FALLO)
        self.assertIn("SMTP", envio.error)

    def test_rechaza_archivos_que_no_son_png(self):
        r = self._enviar(paginas=[_png(contenido=b"GIF89a")])
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("PNG", str(r.json()))

    def test_rechaza_mas_de_ocho_paginas(self):
        r = self._enviar(paginas=[_png(nombre=f"p{i}.png") for i in range(9)])
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("8 páginas", str(r.json()))

    def test_rechaza_una_pagina_de_mas_de_cinco_megas(self):
        r = self._enviar(paginas=[_png(contenido=PNG + b"x" * (5 * 1024 * 1024))])
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("5 MB", str(r.json()))

    def test_rechaza_sin_destinatarios_o_de_otra_organizacion(self):
        r = self._enviar(destinatarios="[]")
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("al menos un destinatario", str(r.json()))

        ajeno = Escenario("b")
        r = self._enviar(destinatarios=f"[{ajeno.analista.pk}]")
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("No hay destinatarios activos", str(r.json()))

    def test_registra_el_fallo_si_no_hay_destinatarios_activos(self):
        inactivo = self.e.usuario(roles.ANALISTA, "inactivo")
        inactivo.estado_usuario_id = roles.USUARIO_INACTIVO
        inactivo.save(update_fields=["estado_usuario"])
        r = self._enviar(destinatarios=f"[{inactivo.pk}]")
        self.assertEqual(r.status_code, 400, r.content)
        envio = EnvioTablero.objects.get(tablero=self.tablero)
        self.assertEqual(envio.resultado, EnvioTablero.Resultado.FALLO)
        self.assertIn("destinatarios activos", envio.error)

    def test_rechaza_filtros_invalidos(self):
        r = self._enviar(filtros="{no es json")
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("objeto JSON", str(r.json()))

        r = self._enviar(filtros='{"periodo": "1a"}')
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("periodo", str(r.json()))

    def test_las_plantillas_no_se_envian(self):
        plantilla = TableroAnalitica.objects.get(organizacion__isnull=True, nombre="Ejecutivo")
        r = self.admin.post(
            f"/api/v1/tableros-analitica/{plantilla.num}/enviar/",
            {"destinatarios": f"[{self.e.analista.pk}]", "paginas": [_png()]},
            format="multipart",
        )
        self.assertEqual(r.status_code, 403, r.content)

    def test_historial_de_envios(self):
        EnvioTablero.objects.create(
            tablero=self.tablero,
            enviado_por=self.e.admin,
            destinatarios=[{"num": self.e.analista.pk, "nombre": "Analista"}],
            filtros={"periodo": "7d"},
            resultado=EnvioTablero.Resultado.FALLO,
            error="Sin conexión",
            paginas=2,
        )
        r = self.admin.get(f"/api/v1/tableros-analitica/{self.tablero.num}/envios/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.json()), 1)
        envio = r.json()[0]
        self.assertEqual(envio["resultado"], "FALLO")
        self.assertEqual(envio["resultado_texto"], "Falló")
        self.assertEqual(envio["error"], "Sin conexión")
        self.assertEqual(envio["paginas"], 2)
        self.assertEqual(envio["filtros"], {"periodo": "7d"})

    def test_el_historial_y_las_versiones_siguen_visibles_al_archivar(self):
        self.tablero.activo = False
        self.tablero.save(update_fields=["activo"])
        self.assertEqual(
            self.admin.get(f"/api/v1/tableros-analitica/{self.tablero.num}/envios/").status_code,
            200,
        )
        self.assertEqual(
            self.admin.get(
                f"/api/v1/tableros-analitica/{self.tablero.num}/versiones/"
            ).status_code,
            200,
        )

    def test_restaurar_un_tablero_archivado(self):
        self.tablero.activo = False
        self.tablero.save(update_fields=["activo"])
        url = f"/api/v1/tableros-analitica/{self.tablero.num}/restaurar-archivo/"

        r = self.admin.post(url, {}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()["activo"])

        # Si ya hay uno activo con el mismo nombre, no se restaura.
        self.tablero.activo = False
        self.tablero.save(update_fields=["activo"])
        otro = TableroAnalitica.objects.create(
            organizacion=self.e.organizacion,
            nombre="Operación",
            creado_por=self.e.admin,
        )
        r = self.admin.post(url, {}, format="json")
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn("nombre", r.json())
        self.assertTrue(otro.activo)

    def test_la_lista_filtra_archivados(self):
        self.tablero.activo = False
        self.tablero.save(update_fields=["activo"])
        activos = self.admin.get("/api/v1/tableros-analitica/").json()["results"]
        self.assertNotIn(self.tablero.num, [t["num"] for t in activos])
        archivados = self.admin.get("/api/v1/tableros-analitica/?archivados=1").json()["results"]
        self.assertIn(self.tablero.num, [t["num"] for t in archivados])


class ConsultaSinCacheTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.admin = cliente_de(self.e.admin)

    @mock.patch("apps.analitica.views.servicio.consultar", return_value={"tarjetas": {}})
    def test_sin_cache_se_pasa_al_servicio(self, consultar):
        self.admin.post(
            "/api/v1/analitica/consulta/",
            {"tarjetas": [], "filtros": {"periodo": "7d"}, "sin_cache": True},
            format="json",
        )
        self.assertIs(consultar.call_args.kwargs["usar_cache"], False)

    @mock.patch("apps.analitica.views.servicio.consultar", return_value={"tarjetas": {}})
    def test_por_omision_usa_la_cache(self, consultar):
        self.admin.post(
            "/api/v1/analitica/consulta/",
            {"tarjetas": [], "filtros": {"periodo": "7d"}},
            format="json",
        )
        self.assertIs(consultar.call_args.kwargs["usar_cache"], True)
