# La FK única «operador» se retira al final; los datos ya viven en «dispositivo_encargado».

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("dispositivos", "0009_dispositivo_encargados"),
    ]

    operations = [
        migrations.RemoveField(
            model_name="dispositivo",
            name="operador",
        ),
    ]
