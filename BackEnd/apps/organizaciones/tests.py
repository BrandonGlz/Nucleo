"""Pruebas del logo y el color de la organización en los reportes."""

import io
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from apps.organizaciones import logos
from apps.organizaciones.models import TipoArea
from apps.organizaciones.serializers import contraste_con_blanco
from apps.reportes import pdf
from apps.reportes.formatos import CONF_OPERATIVO
from common.testing import Escenario, PruebaBase, cliente_de


def imagen(formato="PNG", tamano=(400, 300), modo="RGB", nombre=None):
    salida = io.BytesIO()
    Image.new(modo, tamano, (40, 90, 180)).save(salida, format=formato)
    extension = {"JPEG": "jpg"}.get(formato, formato.lower())
    return SimpleUploadedFile(
        nombre or f"logo.{extension}", salida.getvalue(), content_type=f"image/{extension}"
    )


class LogoDeOrganizacionTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.carpeta = tempfile.TemporaryDirectory()
        self.medios = override_settings(MEDIA_ROOT=self.carpeta.name)
        self.medios.enable()
        self.admin = cliente_de(self.e.admin)

    def tearDown(self):
        self.medios.disable()
        self.carpeta.cleanup()

    def subir(self, archivo, cliente=None):
        return (cliente or self.admin).post(
            f"/api/v1/organizaciones/{self.e.organizacion.num}/logo/",
            {"logo": archivo},
            format="multipart",
        )

    def archivos(self):
        return sorted((Path(self.carpeta.name) / "logos").glob("*"))

    def test_sube_un_logo_valido_sin_recortar_y_lo_sirve_con_sesion(self):
        r = self.subir(imagen("JPEG", (1200, 400)))
        self.assertEqual(r.status_code, 200, r.content)
        url = r.json()["logo_url"]
        self.assertRegex(url, r"^/api/v1/logos/[0-9a-f]{32}\.png$")
        self.e.organizacion.refresh_from_db()
        ruta = Path(self.carpeta.name) / self.e.organizacion.logo
        with Image.open(ruta) as guardada:
            self.assertEqual(guardada.format, "PNG")
            # 1200×400 conserva la proporción 3:1 dentro de 600×200.
            self.assertEqual(guardada.size, (600, 200))
        # Se entrega solo a una sesión válida.
        self.assertEqual(APIClient().get(url).status_code, 401)
        entrega = cliente_de(self.e.supervisor).get(url)
        self.assertEqual(entrega.status_code, 200)
        self.assertEqual(entrega["Content-Type"], "image/png")
        self.assertIn("immutable", entrega["Cache-Control"])
        # La ruta aparece en la organización, sin exponer el nombre interno.
        cuerpo = self.admin.get(f"/api/v1/organizaciones/{self.e.organizacion.num}/").json()
        self.assertEqual(cuerpo["logo_url"], url)
        self.assertNotIn("logo", cuerpo)

    def test_rechaza_un_archivo_que_no_es_imagen(self):
        falso = SimpleUploadedFile("logo.png", b"esto no es una imagen", content_type="image/png")
        r = self.subir(falso)
        self.assertEqual(r.status_code, 400)
        self.assertIn("logo", r.json())
        self.assertEqual(self.archivos(), [])

    def test_rechaza_formatos_no_permitidos_y_logos_de_mas_de_2_mb(self):
        self.assertEqual(self.subir(imagen("GIF", nombre="logo.png")).status_code, 400)
        grande = SimpleUploadedFile(
            "grande.png", b"\x89PNG" + b"0" * (logos.TAMANO_MAXIMO + 1), content_type="image/png"
        )
        r = self.subir(grande)
        self.assertEqual(r.status_code, 400)
        self.assertIn("2 MB", r.json()["logo"][0])

    def test_solo_el_administrador_cambia_el_logo(self):
        for usuario in (self.e.supervisor, self.e.analista, self.e.operador, self.e.plataforma):
            with self.subTest(rol=usuario.rol_id):
                r = self.subir(imagen(), cliente=cliente_de(usuario))
                self.assertEqual(r.status_code, 403)
        self.e.organizacion.refresh_from_db()
        self.assertIsNone(self.e.organizacion.logo)

    def test_reemplazar_borra_el_logo_anterior_y_quitarlo_lo_elimina(self):
        primero = self.subir(imagen()).json()["logo_url"]
        segundo = self.subir(imagen("WEBP")).json()["logo_url"]
        self.assertNotEqual(primero, segundo)
        self.assertEqual([p.name for p in self.archivos()], [segundo.rsplit("/", 1)[1]])
        self.assertEqual(cliente_de(self.e.admin).get(primero).status_code, 404)

        r = self.admin.delete(f"/api/v1/organizaciones/{self.e.organizacion.num}/logo/")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIsNone(r.json()["logo_url"])
        self.assertEqual(self.archivos(), [])
        # Quitarlo sin tener logo no falla.
        self.assertEqual(
            self.admin.delete(
                f"/api/v1/organizaciones/{self.e.organizacion.num}/logo/"
            ).status_code,
            200,
        )

    def test_nombres_no_validos_dan_404(self):
        self.assertEqual(self.admin.get("/api/v1/logos/..%2Fsecreto.png").status_code, 404)
        self.assertEqual(self.admin.get("/api/v1/logos/" + "a" * 32 + ".png").status_code, 404)


class ColorDeReportesTests(PruebaBase):
    def setUp(self):
        self.e = Escenario()
        self.admin = cliente_de(self.e.admin)
        self.url = f"/api/v1/organizaciones/{self.e.organizacion.num}/"

    def test_acepta_un_color_con_contraste_y_lo_normaliza(self):
        r = self.admin.patch(self.url, {"color_reporte": "#0f7a45"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["color_reporte"], "#0F7A45")
        self.e.organizacion.refresh_from_db()
        self.assertEqual(self.e.organizacion.color_reporte, "#0F7A45")

    def test_rechaza_formatos_invalidos(self):
        for color in ("rojo", "#12345", "123456", "#GGGGGG", 123):
            with self.subTest(color=color):
                r = self.admin.patch(self.url, {"color_reporte": color}, format="json")
                self.assertEqual(r.status_code, 400)
                self.assertIn("color_reporte", r.json())

    def test_rechaza_colores_sin_contraste_contra_blanco(self):
        self.assertLess(contraste_con_blanco("#FFFF00"), 3)
        r = self.admin.patch(self.url, {"color_reporte": "#FFFF00"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("no se leería", r.json()["color_reporte"][0])

    def test_el_verde_de_nucleo_se_puede_restablecer_con_null(self):
        self.admin.patch(self.url, {"color_reporte": "#0F7A45"}, format="json")
        r = self.admin.patch(self.url, {"color_reporte": None}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIsNone(r.json()["color_reporte"])

    def test_solo_el_administrador_cambia_el_color(self):
        for usuario in (self.e.supervisor, self.e.operador, self.e.plataforma):
            with self.subTest(rol=usuario.rol_id):
                r = cliente_de(usuario).patch(self.url, {"color_reporte": "#0F7A45"}, format="json")
                self.assertEqual(r.status_code, 403)
        self.e.organizacion.refresh_from_db()
        self.assertIsNone(self.e.organizacion.color_reporte)

    def test_no_permite_cambiar_el_logo_por_patch(self):
        r = self.admin.patch(self.url, {"logo": "logos/" + "0" * 32 + ".png"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.e.organizacion.refresh_from_db()
        self.assertIsNone(self.e.organizacion.logo)

    def test_un_logo_dañado_no_rompe_el_pdf(self):
        with tempfile.TemporaryDirectory() as carpeta, override_settings(MEDIA_ROOT=carpeta):
            logos._carpeta().mkdir(parents=True)
            (logos._carpeta() / ("0" * 32 + ".png")).write_bytes(b"no es un png")
            self.e.organizacion.logo = f"logos/{'0' * 32}.png"
            self.e.organizacion.save(update_fields=["logo"])
            ahora = timezone.now()
            reporte = SimpleNamespace(
                num=9,
                organizacion=self.e.organizacion,
                area=None,
                area_id=None,
                periodo_inicio=ahora,
                periodo_fin=ahora,
                fecha_generacion=ahora,
                origen="MANUAL",
                cifras={},
                contenido="",
                formato_version=SimpleNamespace(conf=CONF_OPERATIVO),
                formato_version_id=1,
            )
            with mock.patch.object(pdf, "_dibujar_logo", wraps=pdf._dibujar_logo):
                datos = pdf.construir(reporte)
        self.assertTrue(datos.startswith(b"%PDF"))


class ResumenDeAreaTests(PruebaBase):
    """9.1 · Las tarjetas de áreas reciben supervisión, conteos y estado del ESP."""

    def setUp(self):
        self.e = Escenario()
        self.e.dispositivo.puente_ia = True
        self.e.dispositivo.save(update_fields=["puente_ia"])
        self.e.area.puente_nico = self.e.dispositivo
        self.e.area.save(update_fields=["puente_nico"])

    def _areas(self, cliente):
        respuesta = cliente.get("/api/v1/areas/")
        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        return respuesta.json()["results"]

    def _area(self, cliente):
        return next(area for area in self._areas(cliente) if area["num"] == self.e.area.num)

    def test_el_admin_recibe_el_resumen_del_area(self):
        area = self._area(cliente_de(self.e.admin))
        self.assertEqual(area["dispositivos_count"], 1)
        self.assertEqual(area["usuarios_count"], 3)
        self.assertEqual(area["supervisor_nombre"], self.e.supervisor.get_full_name())
        self.assertEqual(area["puente_nico_estado"], self.e.dispositivo.estado_dispositivo_id)
        self.assertEqual(area["puente_nico_nombre"], self.e.dispositivo.nombre)

    def test_el_supervisor_ve_su_area_con_el_mismo_resumen(self):
        cliente = cliente_de(self.e.supervisor)
        self.assertEqual([area["num"] for area in self._areas(cliente)], [self.e.area.num])
        area = self._area(cliente)
        self.assertEqual(area["usuarios_count"], 3)
        self.assertEqual(area["supervisor_nombre"], self.e.supervisor.get_full_name())


def limites_tipo(temp=(18, 20, 26, 28), hum=(30, 35, 60, 65), aire=(0, 0, 900, 1000)):
    """Rangos del tipo en el formato que espera la API."""
    return [
        {
            "variable": variable,
            "peligro_min": str(valores[0]),
            "advertencia_min": str(valores[1]),
            "advertencia_max": str(valores[2]),
            "peligro_max": str(valores[3]),
        }
        for variable, valores in (("TEMP", temp), ("HUM", hum), ("AIRE", aire))
    ]


class TiposDeAreaTests(PruebaBase):
    """29 · Tipos de área: catálogo global, tipos propios, permisos y asignación al área."""

    def setUp(self):
        self.e = Escenario()
        self.admin = cliente_de(self.e.admin)
        self.url = "/api/v1/tipos-area/"

    def crear(self, nombre="etapa29-oficina", **extra):
        datos = {
            "nombre": nombre,
            "descripcion": "Tipo de prueba de la etapa 29.",
            "rangos": limites_tipo(**extra),
        }
        return self.admin.post(self.url, datos, format="json")

    def global_de(self, nombre="Oficina"):
        return TipoArea.objects.get(organizacion__isnull=True, nombre=nombre)

    def test_el_admin_crea_un_tipo_propio_con_sus_rangos(self):
        r = self.crear()
        self.assertEqual(r.status_code, 201, r.content)
        datos = r.json()
        self.assertFalse(datos["global"])
        self.assertEqual(datos["organizacion"], self.e.organizacion.num)
        self.assertEqual(datos["organizacion_nombre"], self.e.organizacion.nombre)
        self.assertEqual(len(datos["rangos"]), 3)
        self.assertEqual(datos["areas_count"], 0)
        self.assertEqual(datos["dispositivos_count"], 0)
        tipo = TipoArea.objects.get(pk=datos["num"])
        self.assertEqual(tipo.organizacion, self.e.organizacion)
        self.assertEqual(tipo.rangos.count(), 3)

    def test_el_nombre_es_unico_dentro_de_la_organizacion(self):
        self.assertEqual(self.crear().status_code, 201)
        r = self.crear()
        self.assertEqual(r.status_code, 400)
        self.assertIn("nombre", r.json())

    def test_puede_repetir_el_nombre_de_un_tipo_global_para_duplicarlo(self):
        r = self.crear(nombre="Oficina")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertFalse(r.json()["global"])

    def test_los_demas_roles_solo_leen(self):
        for usuario in (self.e.supervisor, self.e.analista, self.e.operador):
            with self.subTest(rol=usuario.rol_id):
                cliente = cliente_de(usuario)
                r = cliente.get(self.url)
                self.assertEqual(r.status_code, 200, r.content)
                self.assertTrue(r.json()["results"])
                r = cliente.post(
                    self.url,
                    {"nombre": "etapa29-ajeno", "rangos": limites_tipo()},
                    format="json",
                )
                self.assertEqual(r.status_code, 403)

    def test_el_catalogo_global_es_de_solo_lectura(self):
        tipo = self.global_de()
        r = self.admin.patch(
            f"{self.url}{tipo.num}/", {"nombre": "etapa29-otro"}, format="json"
        )
        self.assertEqual(r.status_code, 403)
        r = self.admin.delete(f"{self.url}{tipo.num}/")
        self.assertEqual(r.status_code, 403)
        tipo.refresh_from_db()
        self.assertEqual(tipo.nombre, "Oficina")
        self.assertTrue(tipo.activo)

    def test_duplicar_un_global_copia_sus_rangos(self):
        origen = self.global_de()
        r = self.admin.post(f"{self.url}{origen.num}/duplicar/", {}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        copia = TipoArea.objects.get(pk=r.json()["num"])
        self.assertEqual(copia.organizacion, self.e.organizacion)
        self.assertEqual(copia.nombre, "Oficina")
        self.assertEqual(
            sorted(copia.rangos.values_list("variable_id", flat=True)),
            sorted(origen.rangos.values_list("variable_id", flat=True)),
        )
        for rango in origen.rangos.all():
            propio = copia.rangos.get(variable_id=rango.variable_id)
            self.assertEqual(propio.peligro_min, rango.peligro_min)
            self.assertEqual(propio.advertencia_max, rango.advertencia_max)

    def test_duplicar_con_un_nombre_ya_usado_falla(self):
        self.assertEqual(self.crear(nombre="Oficina").status_code, 201)
        r = self.admin.post(
            f"{self.url}{self.global_de().num}/duplicar/", {}, format="json"
        )
        self.assertEqual(r.status_code, 400)
        self.assertIn("nombre", r.json())

    def test_valida_el_orden_y_el_rango_fisico(self):
        desordenado = self.admin.post(
            self.url,
            {
                "nombre": "etapa29-desordenado",
                "rangos": limites_tipo(temp=(20, 10, 30, 28)),
            },
            format="json",
        )
        self.assertEqual(desordenado.status_code, 400)
        self.assertIn("advertencia_min", desordenado.json()["rangos"]["0"])
        fuera = self.admin.post(
            self.url,
            {
                "nombre": "etapa29-fuera",
                "rangos": limites_tipo(temp=(-50, 0, 10, 20)),
            },
            format="json",
        )
        self.assertEqual(fuera.status_code, 400)
        self.assertIn("peligro_min", fuera.json()["rangos"]["0"])

    def test_valida_una_variable_repetida(self):
        rangos = limites_tipo()
        rangos.append(dict(rangos[0]))
        r = self.admin.post(
            self.url, {"nombre": "etapa29-repetida", "rangos": rangos}, format="json"
        )
        self.assertEqual(r.status_code, 400)
        self.assertIn("rangos", r.json())

    def test_archivar_y_restaurar(self):
        r = self.crear(nombre="etapa29-archivable")
        num = r.json()["num"]
        self.assertEqual(self.admin.delete(f"{self.url}{num}/").status_code, 204)
        tipo = TipoArea.objects.get(pk=num)
        self.assertFalse(tipo.activo)
        activos = self.admin.get(f"{self.url}?activos=1").json()["results"]
        self.assertNotIn(num, [t["num"] for t in activos])
        todos = self.admin.get(self.url).json()["results"]
        self.assertIn(num, [t["num"] for t in todos])
        r = self.admin.patch(f"{self.url}{num}/", {"activo": True}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(TipoArea.objects.get(pk=num).activo)

    def test_el_admin_asigna_el_tipo_al_area(self):
        tipo = self.crear(nombre="etapa29-area").json()
        r = self.admin.patch(
            f"/api/v1/areas/{self.e.area.num}/", {"tipo": tipo["num"]}, format="json"
        )
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["tipo"], tipo["num"])
        self.assertEqual(r.json()["tipo_area_nombre"], "etapa29-area")
        self.assertFalse(r.json()["tipo_area_global"])
        self.e.area.refresh_from_db()
        self.assertEqual(self.e.area.tipo_id, tipo["num"])

    def test_no_se_puede_asignar_un_tipo_de_otra_organizacion(self):
        otro = Escenario("b")
        ajeno = TipoArea.objects.create(organizacion=otro.organizacion, nombre="etapa29-ajeno")
        r = self.admin.patch(
            f"/api/v1/areas/{self.e.area.num}/", {"tipo": ajeno.num}, format="json"
        )
        self.assertEqual(r.status_code, 400)
        self.assertIn("tipo", r.json())
        self.e.area.refresh_from_db()
        self.assertIsNone(self.e.area.tipo)

    def test_el_supervisor_no_asigna_tipo(self):
        tipo = self.crear(nombre="etapa29-super").json()
        r = cliente_de(self.e.supervisor).patch(
            f"/api/v1/areas/{self.e.area.num}/", {"tipo": tipo["num"]}, format="json"
        )
        # Es un permiso del ADMIN: 403, no un dato inválido.
        self.assertEqual(r.status_code, 403)
        self.e.area.refresh_from_db()
        self.assertIsNone(self.e.area.tipo)

    def test_los_tipos_de_otra_organizacion_no_se_ven(self):
        otro = Escenario("b")
        ajeno = TipoArea.objects.create(organizacion=otro.organizacion, nombre="etapa29-ajeno")
        self.assertNotIn(
            ajeno.num, [t["num"] for t in self.admin.get(self.url).json()["results"]]
        )
        self.assertEqual(self.admin.get(f"{self.url}{ajeno.num}/").status_code, 404)

    def test_las_areas_traen_el_tipo_y_su_descripcion(self):
        tipo = self.crear(nombre="etapa29-visible").json()
        self.admin.patch(
            f"/api/v1/areas/{self.e.area.num}/", {"tipo": tipo["num"]}, format="json"
        )
        area = next(
            a
            for a in self.admin.get("/api/v1/areas/").json()["results"]
            if a["num"] == self.e.area.num
        )
        self.assertEqual(area["tipo"], tipo["num"])
        self.assertEqual(area["tipo_area_nombre"], "etapa29-visible")
        self.assertFalse(area["tipo_area_global"])

    def test_los_rangos_se_reemplazan_completos(self):
        num = self.crear(nombre="etapa29-rangos").json()["num"]
        r = self.admin.patch(
            f"{self.url}{num}/", {"rangos": limites_tipo(hum=(20, 25, 55, 60))}, format="json"
        )
        self.assertEqual(r.status_code, 200, r.content)
        tipo = TipoArea.objects.get(pk=num)
        self.assertEqual(tipo.rangos.count(), 3)
        hum = tipo.rangos.get(variable_id="HUM")
        self.assertEqual(hum.advertencia_min, 25)
        self.assertEqual(hum.advertencia_max, 55)

    def test_el_catalogo_global_se_puede_leer_con_todos_los_roles(self):
        for usuario in (self.e.supervisor, self.e.analista, self.e.operador):
            with self.subTest(rol=usuario.rol_id):
                r = cliente_de(usuario).get(self.url)
                self.assertEqual(r.status_code, 200)
                nombres = [t["nombre"] for t in r.json()["results"]]
                self.assertIn("Oficina", nombres)

    def test_los_globales_cuentan_solo_las_areas_de_la_propia_organizacion(self):
        oficina = TipoArea.objects.get(organizacion__isnull=True, nombre="Oficina")
        otro = Escenario("b")
        otro.area.tipo = oficina
        otro.area.save(update_fields=["tipo"])
        # El catálogo global se ve, pero el resumen no cuenta las áreas de la otra organización.
        fila = next(
            t for t in self.admin.get(self.url).json()["results"] if t["num"] == oficina.num
        )
        self.assertEqual(fila["areas_count"], 0)
        self.assertEqual(fila["dispositivos_count"], 0)
        # Su propia área sí cuenta.
        self.e.area.tipo = oficina
        self.e.area.save(update_fields=["tipo"])
        fila = next(
            t for t in self.admin.get(self.url).json()["results"] if t["num"] == oficina.num
        )
        self.assertEqual(fila["areas_count"], 1)
        self.assertEqual(fila["dispositivos_count"], 1)
