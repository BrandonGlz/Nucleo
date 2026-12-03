from unittest import mock

from django.core.management import call_command
from django.test import override_settings

from apps.dispositivos.models import Dispositivo
from apps.organizaciones.models import Organizacion
from apps.usuarios.management.commands.sembrar_demo import Command
from common.testing import PruebaBase


@override_settings(DEBUG=True)
class SembrarDemoPuenteTests(PruebaBase):
    """La demo deja un ESP de Nico (puente_ia) por organización, sin generar lecturas."""

    def test_un_puente_ia_por_organizacion(self):
        with (
            mock.patch.object(Command, "_lecturas_y_alertas"),
            mock.patch.object(Command, "_reportes"),
            mock.patch.object(Command, "_avisos"),
        ):
            call_command("sembrar_demo", dias=0, reiniciar=True, verbosity=0)

        organizaciones = Organizacion.objects.all()
        self.assertEqual(organizaciones.count(), 2)
        for organizacion in organizaciones:
            puentes = Dispositivo.objects.filter(
                area__organizacion=organizacion, puente_ia=True
            )
            self.assertEqual(puentes.count(), 1, organizacion.nombre)

        self.assertTrue(Dispositivo.objects.get(codigo_mqtt="NUC-001").puente_ia)
        self.assertTrue(Dispositivo.objects.get(codigo_mqtt="NC-0901").puente_ia)
