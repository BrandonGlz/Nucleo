from django.core.management.base import BaseCommand

from apps.dispositivos.services import revisar_vida_sensores


class Command(BaseCommand):
    help = "Avisa el cambio preventivo de los sensores a las 20 000 h de servicio (SRS 3.3.5)."

    def handle(self, *args, **opciones):
        avisos = revisar_vida_sensores()
        self.stdout.write(f"Avisos de cambio de sensor creados: {len(avisos)}")
