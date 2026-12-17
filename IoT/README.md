# IoT — Núcleo

> **En simple:** aquí está todo lo necesario para programar el ESP32, el pequeño
> computador que medirá el ambiente. Lee sensores de temperatura, humedad y
> calidad del aire, muestra los datos en una pantalla y los envía por internet.

El lenguaje es **Python con MicroPython**. Se programa desde VS Code con la
extensión **Pymakr**. La placa ejecuta primero `boot.py` (inicio) y después
`main.py` (código principal).

## Qué hay

- **Firmware base:** `boot.py`, `main.py`, `config.py` y el paquete `nucleo/` leen el
  DHT22 y el CCS811, muestran los valores en la pantalla OLED, encienden el LED RGB y el
  buzzer según los umbrales, y publican por MQTT con TLS.
- **Biblioteca y herramientas:** MicroPython, las bibliotecas de cada componente y las
  herramientas para grabar la placa.
- **Broker:** Mosquitto con TLS en el puerto 8883, en Docker (ver
  [Broker MQTT](../Context/mqtt/broker-mosquitto.md)). El `client_id` y el usuario MQTT de
  la placa son su `codigo_mqtt`.
- **Pruebas de la lógica:** `tests/` ejecuta en la computadora las pruebas del firmware
  (umbrales, calentamiento, baseline, cola, mensaje, batería y actualización remota) con módulos de MicroPython simulados.
- **Versión actual:** firmware 1.1.6 (`FIRMWARE_VERSION` en `micropython/config.py`).
- **Probado en la placa (desde el firmware 1.1.3):** Wi-Fi, MQTT con TLS dentro de WebSocket,
  DHT22, CCS811 y llave de Nico AI. **Falta probar:** el medidor de batería MAX17048, la microSD,
  el LED RGB, el zumbador y la actualización remota.

## Hardware y bibliotecas

- **ESP32-S3 con PSRAM octal:** firmware MicroPython v1.29.0 (`ESP32_GENERIC_S3-SPIRAM_OCT`),
  en `micropython/firmware/`. También está el de un ESP32 normal, pero los pines de
  `config.py` son los de la S3.
- **DHT22 (temperatura y humedad):** `dht`, ya viene dentro de MicroPython.
- **CCS811 (eCO2 y TVOC):** `ccs811`, en `micropython/lib/ccs811.py`.
- **Pantalla OLED 0.96" I2C:** `ssd1306`, en `micropython/lib/ssd1306.py`.
- **LED RGB (KY-016), LED de Wi-Fi (opcional; el prototipo no lo lleva) y buzzer activo (KY-012):** `machine.Pin`, ya viene dentro de MicroPython.
- **Batería LiPo de 3.7 V:** placa con cargador TP4056, elevador MT3608 y medidor MAX17048
  (por ejemplo, el cargador LiPo Boost & I2C de UNIT Electronics). El MAX17048 se lee por I2C
  en `nucleo/bateria.py`, sin biblioteca externa.
- **Envío por internet (MQTT):** `umqtt.simple` y `umqtt.robust`, en `micropython/lib/umqtt/`.
- **MQ-135:** `mq135`, en `micropython/lib/mq135.py`; el firmware no lo usa.

## Carpetas

```text
IoT/
├── micropython/                 Proyecto que se abre con Pymakr
│   ├── boot.py                  Arranque mínimo
│   ├── main.py                  Inicia la aplicación y reinicia la placa ante un error
│   ├── actualizacion.py         Aplica la actualización remota y vuelve atrás si falla
│   ├── config.py                Pines, intervalos, rangos, tópicos y opciones
│   ├── secrets.example.py       Plantilla de credenciales (copiar como secrets.py)
│   ├── secrets.py               Wi-Fi, código MQTT y broker; no se versiona
│   ├── certs/
│   │   └── ca.der               CA del broker en DER; no se versiona
│   ├── nucleo/                  Código del dispositivo
│   │   ├── aplicacion.py        Ciclo principal: leer, alertar, mostrar y publicar
│   │   ├── sensores.py          DHT22 y CCS811 con su calentamiento de 20 minutos
│   │   ├── umbrales.py          Configuración recibida y clasificación local
│   │   ├── cola.py              Lecturas tomadas sin conexión, para reenviarlas
│   │   ├── tarjeta.py           microSD: lecturas pendientes y bitácora del ESP
│   │   ├── indicadores.py       LED RGB, LED de Wi-Fi y buzzer
│   │   ├── pantalla.py          Pantalla OLED
│   │   ├── bateria.py           Nivel de batería (MAX17048 o ADC)
│   │   ├── red.py               Wi-Fi y hora por NTP
│   │   ├── comunicacion.py      Cliente MQTT con TLS
│   │   ├── websocket.py         MQTT dentro de WebSocket para pasar por Cloudflare
│   │   ├── respaldo.py          Latido de Nico AI por HTTPS si la red bloquea el broker
│   │   ├── ota.py               Busca y descarga la actualización remota
│   │   └── raices.pem           Raíces para validar el certificado del servidor
│   ├── firmware/
│   │   ├── ESP32_GENERIC_S3-SPIRAM_OCT-20260824-v1.29.0.bin   Sistema que se graba en la ESP32-S3
│   │   └── ESP32_GENERIC-20260824-v1.29.0.bin                 Sistema para un ESP32 normal
│   ├── lib/                     Bibliotecas que se copian a la placa
│   │   ├── ccs811.py
│   │   ├── mq135.py
│   │   ├── ssd1306.py
│   │   └── umqtt/
│   │       ├── simple.py
│   │       └── robust.py
│   └── pymakr.conf              Configuración de Pymakr; no sube firmware/
├── tests/                       Pruebas de la lógica del firmware (stubs.py, test_logica.py)
├── requirements.txt             Herramientas de la computadora
├── README.md                    Este documento
└── .venv/                       Herramientas instaladas, no se versiona
```

## Antes de empezar

Necesitas Python 3.12, VS Code y un cable USB **de datos**.

En VS Code instala la extensión **Pymakr** (`pycom.pymakr`):

- `code --install-extension pycom.pymakr` — "instala Pymakr en VS Code."

Si la placa no aparece, instala el driver USB de su chip (CP210x o CH340). En
Linux, agrega tu usuario al grupo `dialout` y vuelve a iniciar sesión:

- `sudo usermod -aG dialout $USER` — "da permiso para usar el puerto USB."

En Linux con ModemManager (Fedora, Ubuntu), el servicio abre el puerto del ESP32-S3 al
conectarlo para revisar si es un módem. Eso mueve las líneas DTR/RTS y la placa se reinicia
en **modo de descarga**: no corre MicroPython, no se conecta al Wi-Fi y no imprime nada. Para
que ModemManager ignore las placas de Espressif (una sola vez por equipo):

```bash
echo 'SUBSYSTEM=="tty", ATTRS{idVendor}=="303a", MODE="0666", GROUP="dialout", ENV{ID_MM_DEVICE_IGNORE}="1"' \
  | sudo tee /etc/udev/rules.d/99-espressif.rules
sudo udevadm control --reload-rules && sudo udevadm trigger
```

Si ya quedó en modo de descarga, `.venv/bin/esptool --port /dev/ttyACM0 --after
watchdog-reset chip-id` la reinicia en MicroPython. Con un cargador de pared no pasa, porque
no hay nada que abra el puerto.

Las placas con dos USB-C tienen uno nativo del ESP32-S3 (`/dev/ttyACM0`, ID `303a`) y otro con
convertidor CH340 (`/dev/ttyUSB0`, ID `1a86`). El del CH340 no sufre lo de ModemManager y
reinicia la placa solo al grabar: es el recomendado para cargar y ver la consola.

Si el puerto deja de responder (`Write timeout` o `could not enter raw repl`) y ni `esptool`
la reinicia: desconéctala, mantén presionado **BOOT** (o `IO0`), vuelve a conectarla y suelta
el botón a los 2 s. Queda en modo de descarga y ya se puede borrar o grabar.

## Inicializar

Todos los comandos se ejecutan desde la carpeta `IoT/`.

- `python3.12 -m venv .venv` — "crea el entorno de herramientas."
- `.venv/bin/pip install --upgrade pip` — "actualiza el instalador."
- `.venv/bin/pip install -r requirements.txt` — "instala `esptool` (graba el firmware), `mpremote` (copia archivos) y el autocompletado de MicroPython."

## Preparar la placa (solo la primera vez)

Cambia `/dev/ttyUSB0` por el puerto real (en Linux suele ser `/dev/ttyUSB0` o
`/dev/ttyACM0`).

- `.venv/bin/esptool --port /dev/ttyUSB0 erase-flash` — "borra la memoria del ESP32."
- `.venv/bin/esptool --port /dev/ttyACM0 --baud 460800 write-flash 0 micropython/firmware/ESP32_GENERIC_S3-SPIRAM_OCT-20260824-v1.29.0.bin` — "graba MicroPython en la ESP32-S3 (en un ESP32 normal es `0x1000` y el archivo `ESP32_GENERIC`)."

Si no conecta, mantén presionado el botón **BOOT** de la placa al iniciar el
comando. Pymakr **no** graba el firmware; eso se hace una sola vez con `esptool`.

Sin instalar nada, también se puede grabar desde el navegador (Chrome o Edge, Web Serial): la
consola de administración (`admin.bynucleo.com`, superusuario) y, para un dispositivo de su
organización, la página **«Cargar firmware»** de la web (solo ADMIN). Las dos instalan MicroPython,
los archivos de Núcleo y su `secrets.py` (con una contraseña MQTT nueva), solo actualizan Núcleo o
solo cambian la llave de Nico AI.

## Trabajar con Pymakr

1. Abre la carpeta `IoT/micropython/` en VS Code (no la raíz del proyecto).
2. En el panel de Pymakr, la placa aparece en *Devices*; pulsa el rayo para conectarla.
3. Agrega el proyecto y usa **Sync project to device** para subir `lib/`,
   `boot.py` y `main.py`.
4. **Open terminal** abre la consola de Python de la placa.

Sin Pymakr, lo mismo se hace con `mpremote`:

- `.venv/bin/mpremote connect /dev/ttyUSB0 fs cp -r micropython/lib :` — "copia las bibliotecas a la placa."
- `.venv/bin/mpremote connect /dev/ttyUSB0 repl` — "abre la consola de Python de la placa; se sale con `Ctrl+]`."

## Llave de Nico AI y modos

El mismo programa mide y es la **llave** del agente de su dispositivo, en un solo ciclo con
los sensores primero. Por la misma conexión MQTT:

- **Latido** cada 20 s (`nucleo/devices/<codigo>/latido`) con el diagnóstico de red (red,
  señal, reconexiones, última falla, memoria libre). Su último mensaje es
  `{"estado": "offline"}`: si el ESP se apaga o pierde la red, el broker lo publica y Nico se
  desactiva al instante.
- **Firma** de cada petición de Nico: el servidor publica `{id, reto}` en `.../puente/peticion`
  y el ESP responde en `.../puente/autoriza` con HMAC-SHA256(`PUENTE_CLAVE`, `codigo:id:reto`).
  Solo entonces el servidor usa la IA. Firmar son unos bytes: los sensores no esperan.
- **Respaldo:** si el broker falla 3 veces seguidas con Wi-Fi (p. ej. la red bloquea el puerto
  443), Nico sigue vivo con una consulta HTTPS corta cada 10 s y MQTT se reintenta cada 2 min.

`MODO = "puente"` en `secrets.py` arranca sin sensores ni pantalla (solo la llave). Por
internet, el broker va dentro de WebSocket por el túnel de Cloudflare (que solo deja pasar
HTTPS): `MQTT_HOST = "dispositivos.bynucleo.com"`, `MQTT_PUERTO = 443`, `MQTT_WS = "/mqtt"` y
`MQTT_CA = "nucleo/raices.pem"` (raíces de Let's Encrypt y Google). Además: `PUENTE_HOST`,
`PUENTE_CLAVE` (la `IA_PUENTE_CLAVE` del servidor), `MQTT_PASSWORD` (de
`Mosquitto/dispositivo.sh`) y, opcional, `REDES` como redes de respaldo.

El Wi-Fi no bloquea el ciclo: prueba las redes conocidas visibles (punto de acceso de mejor
señal) y espera cada vez más entre rondas fallidas, hasta 5 min. El watchdog (60 s) reinicia
la placa si el ciclo se traba. Si la red bloquea el NTP (UDP 123), la hora se toma de la
cabecera `Date` del servidor por HTTPS. El buzzer pulsa con el RMT del ESP en bucle (200 ms
cada segundo, aunque el CPU esté ocupado con TLS). No se usa PWM: en la S3 el LEDC no baja de
~2 Hz y un PWM a 1 Hz deja el canal a medias, así que el reinicio suave de mpremote tronaba con
«NLR jump failed» (corregido en 1.1.6).

## Pines (ESP32-S3)

Se definen en `micropython/config.py`; si el montaje cambia, solo se edita ese archivo. Se
evitan los pines de arranque (0, 3, 45, 46), USB (19, 20), flash y PSRAM octal (26 a 37),
la consola (43, 44) y el LED integrado de algunas placas (48).

```text
ESP32-S3
│  Fila superior (girada en la carcasa: antena a la izquierda, USB a la derecha)
├── GPIO2    I2C SDA                   OLED y CCS811 (lado de los sensores)
├── GPIO42   I2C SCL                   OLED y CCS811
├── GPIO41   LED de Wi-Fi              Con resistencia de 220 Ω
├── GPIO40   LED RGB B (KY-016)        El módulo ya trae resistencias; su GND a tierra
├── GPIO39   LED RGB G
├── GPIO38   LED RGB R
├── GPIO47   I2C SDA del MAX17048      Bus propio, lado de la energía
├── GPIO21   I2C SCL del MAX17048
│  Fila inferior
├── 3V3      Riel de 3.3 V: DHT22, OLED, CCS811, MAX17048, buzzer
├── GPIO4    DHT22 «out»               Pull-up interno activado por si la placa no trae el suyo
├── GPIO15–18 Lector microSD HW-125   CS 15, MOSI 16, SCK 17, MISO 18; VCC a 5 V
├── GPIO9    Ventilador (opcional)     Por MOSFET; el ventilador a 5 V
├── GPIO12   Buzzer «S» (KY-012)       Pin central a 3.3 V y «−» a GND
└── 5V / G   Salida del módulo de carga (5 V); GND común
```

Todos los sensores se alimentan a 3.3 V. El diagrama completo, con cada componente frente a sus
pines en las dos filas y sin cables cruzados, está en
[Context/iot/conexiones.md](../Context/iot/conexiones.md). Antes de conectar, sigue la serigrafía de cada
módulo: el orden de los pines cambia entre vendedores. Si el LED RGB es de ánodo común,
`RGB_ACTIVO_ALTO = False`.

**CCS811:** lleva seis conexiones; `RST` e `INT` se quedan libres.

| Pin del CCS811 | Va a | Para qué |
| --- | --- | --- |
| `VCC` | 3V3 | Alimentación |
| `GND` | GND | Tierra común |
| `SDA` | GPIO2 | Datos I2C |
| `SCL` | GPIO42 | Reloj I2C |
| `WAK` (nWAKE) | GND | Mantiene activa la comunicación; suelto, el sensor puede no responder |
| `ADD` (ADDR) | GND | Fija la dirección `0x5A`; en alto sería `0x5B` |
| `RST` | Sin conectar | Reinicio por hardware; el firmware no lo usa |
| `INT` | Sin conectar | Aviso de dato nuevo; el firmware consulta por I2C |

**Batería:** `BATERIA = "MAX17048"` lee el porcentaje real y el voltaje de la celda por I2C
(dirección 0x36). Cómo se suelda el módulo UNIT LiPo Boost & I2C con la batería y el ESP32:
[bateria-unit.svg](bateria-unit.svg) y la sección «Batería» de
[Context/iot/conexiones.md](../Context/iot/conexiones.md#batería). Si el medidor no responde, el mensaje solo omite el nivel. Con
`BATERIA = "ADC"` se usa un divisor de tensión 1:2 en `PIN_BATERIA` (porcentaje aproximado
por voltaje) y con `None` no se informa batería.

## Configurar y subir el código

Desde la carpeta `IoT/micropython/`:

1. Crear el usuario MQTT del dispositivo desde la carpeta principal (imprime su contraseña
   una sola vez):
   - `bash Mosquitto/dispositivo.sh NUC-001` — "crea el usuario del dispositivo en el broker."
2. Copiar la plantilla y completarla con la red Wi-Fi, el `codigo_mqtt` del dispositivo
   (el registrado en la plataforma), la dirección del broker y esa contraseña:
   - `cp secrets.example.py secrets.py` — "crea el archivo de credenciales."
3. Convertir la CA del broker a DER y dejarla en `certs/`:
   - `mkdir -p certs && openssl x509 -in ../../Mosquitto/certs/ca.crt -outform DER -out certs/ca.der` — "prepara el certificado que valida al broker."
4. Subir todo a la placa con **Sync project to device** en Pymakr, o con `mpremote`:
   - `../.venv/bin/mpremote connect /dev/ttyUSB0 fs cp -r lib certs nucleo config.py secrets.py boot.py main.py :` — "copia el proyecto a la placa."
5. Reiniciar la placa y ver la consola con `mpremote connect /dev/ttyUSB0 repl`.

`MQTT_HOST` debe ser un nombre o IP incluido en el certificado del servidor, y la placa
debe alcanzar el puerto 8883. El broker de desarrollo solo escucha en `127.0.0.1`; para
probar con la placa se define `MQTT_BIND=0.0.0.0` y `MQTT_SERVER_NAMES=<ip del servidor>`
en el `.env` raíz, se ejecuta `bash Mosquitto/preparar.sh` (reemite el certificado y
conserva la CA) y se reinicia el broker con `docker compose up -d mosquitto`.

## Cómo funciona

- **Ciclo:** cada `intervalo_seg` (60 s por defecto, de 5 a 120 s) lee los sensores,
  actualiza el LED RGB y la pantalla, y publica. El resto del tiempo atiende Wi-Fi, MQTT
  y el buzzer.
- **Niveles:** verde normal, amarillo advertencia, rojo peligro con buzzer. Un valor dentro
  de los límites de advertencia es normal; entre ellos y los de peligro es advertencia.
- **Sin conexión:** sigue leyendo y alertando en la placa con la última configuración, que
  se guarda en `ajustes.json`. Las lecturas con hora válida de ese periodo se guardan en una
  cola en memoria (hasta 20) y se envían al volver la conexión; sin hora no se encolan. Con
  una microSD (hasta 32 GB, FAT32) lo que no cabe pasa a la tarjeta: días de lecturas que
  sobreviven a un reinicio, más una bitácora del ESP en `nucleo/bitacora.txt`.
- **Calentamiento:** durante 20 minutos tras cada arranque la pantalla muestra
  "Calentando", el mensaje lleva `aire_estabilizado: false` y el aire no activa el LED
  ni el buzzer. La temperatura y la humedad miden y alertan desde el arranque.
- **Hora:** se sincroniza con NTP; sin ella el mensaje omite `fecha_hora` y el backend usa
  la de recepción. La hora también hace falta para validar el certificado del broker.
- **Un sensor que falla** no impide leer ni publicar los demás.

Mensaje que publica en `nucleo/devices/<codigo_mqtt>/measurements`:

```json
{
  "dispositivo": "NUC-001",
  "aire_estabilizado": true,
  "fecha_hora": "2026-10-24T15:30:00Z",
  "bateria": 87,
  "bateria_v": 3.912,
  "intervalo_seg": 60,
  "lecturas": [
    {"sensor": "DHT22", "variable": "TEMP", "valor": 23.4},
    {"sensor": "DHT22", "variable": "HUM", "valor": 48.0},
    {"sensor": "CCS811", "variable": "AIRE", "valor": 412}
  ]
}
```

`bateria_v` es el voltaje de la celda (va solo junto con `bateria`) e `intervalo_seg` el
intervalo que la placa usa de verdad (ambos desde el firmware 1.1.5). Si el MAX17048 lee menos
de 2.5 V (SDA pegado a tierra: medidor sin alimentación o cable a GND, todo se lee en cero) se
omite el nivel en vez de mandar 0 %.

La configuración llega retenida en `nucleo/devices/<codigo_mqtt>/config` con el nombre, el
intervalo de muestreo y, por variable, los límites `peligro_min`, `advertencia_min`,
`advertencia_max` y `peligro_max`. Si `intervalo_seg` no coincide con el de la plataforma,
el backend se la vuelve a publicar. El backend descarta las lecturas con un sensor no
registrado, una variable desconocida o un valor fuera del rango físico, y guarda el resto.

## Sintaxis de ejemplo

Fragmentos para probar cada componente desde la consola de la placa.

**DHT22** — temperatura y humedad (mínimo 2 segundos entre lecturas):

```python
import dht
from machine import Pin

sensor = dht.DHT22(Pin(4))
sensor.measure()
temperatura = sensor.temperature()   # °C
humedad = sensor.humidity()          # %
```

**Bus I2C** — compartido por la pantalla y el CCS811:

```python
from machine import Pin, SoftI2C

i2c = SoftI2C(sda=Pin(2), scl=Pin(42))
i2c.scan()   # [60, 90] -> 0x3C pantalla, 0x5A CCS811
```

**CCS811** — eCO2 (ppm) y TVOC (ppb):

```python
from ccs811 import CCS811

ccs = CCS811(i2c, addr=0x5A)
ccs.put_envdata(humedad, temperatura)   # compensa con datos del DHT22
if ccs.data_ready():
    eco2 = ccs.eCO2
    tvoc = ccs.tVOC
```

## Calibración del CCS811

Entrega CO2 estimado, no medido. La primera vez requiere 48 h encendido (acondicionamiento
previo a su puesta en servicio) y luego unos 20 minutos cada vez que arranca. Su
referencia (baseline) se guarda en `baseline.json` cada hora, ya estabilizado el sensor, y se
restaura al arrancar con `put_baseline()`.

## Para profundizar

La explicación técnica completa está en [`Context/`](../Context/README.md).

- [Firmware y hardware](../Context/iot/firmware-y-hardware.md)
- [Guía de desarrollo local](../Context/instalacion/guia-desarrollo-local.md)
