# Estructura del backend

## Tecnologías

- Python 3.12.15 en `BackEnd/.venv` (entorno exclusivo, no versionado).
- Django 5.2.20 LTS y Django REST Framework 3.18.3.
- PostgreSQL 17.11 y TimescaleDB 2.31 mediante `psycopg[binary]` 3.3.6.
- `paho-mqtt` 2.1.0 para el cliente MQTT y `reportlab` 4.4.4 para los PDF.
- Configuración por variables de entorno con `django-environ`.
- CORS con `django-cors-headers`.
- Django Channels 4.3, Daphne 4.2 y `channels-redis` 4.3 (Redis 7) para el canal en vivo.

Las versiones están fijadas en `requirements.txt`; `requirements-dev.txt` añade
Ruff para análisis estático.

## Organización

```text
BackEnd/
├── config/
│   ├── settings/
│   │   ├── base.py          # configuración común y lectura de .env
│   │   ├── development.py   # DEBUG, CORS y renderer navegable
│   │   └── production.py    # endurecimiento y configuración por entorno
│   ├── urls.py              # admin y /api/v1/
│   ├── asgi.py
│   └── wsgi.py
├── apps/
│   ├── core/                # salud de la API; avisar_servidor (correo de avisos del servidor)
│   ├── catalogos/           # rol, estados y variable_ambiental con su rango (códigos iniciales)
│   ├── organizaciones/      # organizacion, area (con puente_nico y tipo) y tipo_area (global o propio)
│   ├── usuarios/            # usuario (modelo de usuario de Django), telefono_push, login y gestión;
│   │                        # seguridad.py: verificación en dos pasos y recuperación de contraseña
│   ├── dispositivos/        # dispositivo y sensor; marcado de "Sin conexión"; firmware.py (OTA);
│   │                        # flasheo.py: «Cargar firmware» de la web (solo ADMIN, su organización),
│   │                        # reutiliza apps/consola/flasheo.py (rutas dispositivos/flasheo/…)
│   ├── umbrales/            # umbral de cuatro límites por variable y dispositivo; rango_tipo_area y
│   │                        # herencia.py: los umbrales no personalizados toman los rangos del tipo de área
│   ├── mediciones/          # lectura (TimescaleDB); ingesta MQTT y consultas de histórico
│   ├── alertas/             # alerta y notificacion; correo y push con Expo
│   ├── avisos/              # aviso: campana de dispositivos, usuarios, reportes y Nico AI
│   ├── analitica/           # tablero_analitica, version_tablero y envio_tablero; catálogo de
│   │                        # tarjetas, consultas, CSV, hallazgos con IA y envío por correo
│   ├── tiempo_real/         # WebSocket ws/panel/: consumidor, eventos y rutas
│   ├── reportes/            # reporte, envio_reporte, formatos y programaciones; cifras, IA,
│   │                        # PDF y CSV; Nico AI (agente, puente ESP, aprendizaje)
│   ├── nico/                # consola de Nico AI: banco, registro, avisos, herramientas, documento
│   ├── consola/             # consola de administración (admin.<dominio>): usuarios, sesiones,
│   │                        # ESP32 y flasheo, firmware, política y alertas de seguridad
│   ├── auditoria/           # registro_auditoria: middleware, señales, vista y depuración
│   └── integraciones/       # token_api (ApiKey de solo lectura) y webhook (envío firmado)
├── common/                  # roles, permisos, token con caducidad, aislamiento por organización,
│                            # errores, utilidades de prueba, cifrado.py (Fernet), totp.py,
│                            # red.py (IP real y límite por IP), exportar.py (CSV protegido
│                            # contra fórmulas) y paginacion.py (Paginacion y
│                            # PaginacionPorMomento, la de /lecturas/)
├── scripts/                 # scripts operativos
├── manage.py
├── requirements.txt
├── requirements-dev.txt
└── .env.example
```

Cada app sigue la misma disposición: `models.py`, `serializers.py`, `views.py`,
`urls.py`, `admin.py`, `tests.py` y, cuando hay reglas de negocio, un módulo de
servicios.

## Modelo de datos

Las migraciones de Django crean 46 tablas propias en PostgreSQL (`nucleo_db`) y la
hypertable `lectura` en TimescaleDB (`nucleo_iot`). Los nombres de tabla y de
columna son los del modelo (`db_table` y `db_column`), por ejemplo
`usuario.estado_usuario_codigo` o `lectura.recibida_en`.
El detalle está en `Context/base-de-datos/modelo-relacional.md`.

- `AUTH_USER_MODEL = "usuarios.Usuario"`. El acceso es por `correo`; los
  permisos salen del rol, sin tablas de grupos propias.
- Las restricciones del modelo viven en la base: `CHECK` del orden de los cuatro
  límites de cada umbral, del rol de plataforma sin organización, de intervalo
  de muestreo, de estado y tipo de alerta, unicidad de umbral por variable y
  dispositivo, y los índices de consulta.
- Las claves de los catálogos se cargan con la migración
  `catalogos/0002_datos_iniciales.py`.
- Los valores por defecto de la tabla (`now()`, `TRUE`, `30`) se definen con
  `db_default`.
- Dos bases: `DATABASES` define `default` (`DATABASE_URL`) e `iot`
  (`IOT_DATABASE_URL`). `apps/core/routers.py` (`LecturaRouter`) manda la app
  `mediciones` a `iot` y permite sus migraciones solo allí. No hay llaves foráneas
  entre bases: `Lectura` guarda `sensor_num` y `variable_codigo` como valores, y el
  código junta ambos lados en `apps/mediciones/consultas.py`.
- La migración de `mediciones` ajusta la llave a `(num, fecha_hora)`, deja `num`
  como identidad `GENERATED ALWAYS` y llama a `create_hypertable` con bloques de
  un día. Django no crea `ON DELETE CASCADE` ni `SET NULL` en la base; esas reglas
  (`telefono_push`, `notificacion.telefono_push_num`) solo están en los scripts SQL.

## Configuración

`config/settings/base.py` es la base común. `manage.py`, ASGI y WSGI seleccionan
el módulo por defecto:

- desarrollo (`manage.py`): `config.settings.development`;
- despliegue (WSGI/ASGI): `config.settings.production`, sobrescribible con
  `DJANGO_SETTINGS_MODULE`.

Variables principales:

```text
BackEnd/.env
├── Obligatorias
│   ├── DJANGO_SECRET_KEY       Clave secreta de Django
│   ├── DATABASE_URL            postgres://nucleo_app:...@127.0.0.1:55432/nucleo_db
│   ├── IOT_DATABASE_URL        postgres://nucleo_iot:...@127.0.0.1:55433/nucleo_iot
│   └── DJANGO_ALLOWED_HOSTS    Lista separada por comas
├── Opcionales
│   ├── REDIS_URL               redis://:clave@127.0.0.1:56379/0 (vacío: capa en memoria, un proceso)
│   ├── DJANGO_DEBUG            True en desarrollo
│   ├── CORS_ALLOWED_ORIGINS    Orígenes de la web
│   ├── CSRF_TRUSTED_ORIGINS    Orígenes confiables
│   └── DJANGO_TIME_ZONE        Por defecto America/Tijuana
├── Broker MQTT
│   ├── MQTT_HOST, MQTT_PORT    Broker Mosquitto (8883 con TLS)
│   ├── MQTT_USERNAME, MQTT_PASSWORD
│   ├── MQTT_USE_TLS, MQTT_CA_CERT
│   ├── MQTT_TOPIC_LECTURAS     nucleo/devices/+/measurements
│   ├── MQTT_TOPIC_CONFIG       nucleo/devices/{codigo_mqtt}/config
│   └── MQTT_PUBLICAR_CONFIG    True (por defecto) para enviar nombre, intervalo y umbrales
├── Correo
│   └── EMAIL_BACKEND, EMAIL_HOST, EMAIL_PORT, EMAIL_HOST_USER, EMAIL_HOST_PASSWORD,
│       EMAIL_USE_TLS, DEFAULT_FROM_EMAIL     (por defecto se imprime en consola)
├── Monitoreo
│   ├── NUCLEO_SIN_CONEXION_FACTOR   Intervalos sin datos para marcar "Sin conexión" (3)
│   ├── NUCLEO_BATERIA_BAJA_PCT      Porcentaje de "Batería baja" (20)
│   ├── NUCLEO_TOKEN_DIAS_SIN_USO    Días sin uso para que caduque el token (7)
│   ├── NUCLEO_PUSH_HABILITADO       False; True envía push con Expo
│   └── NUCLEO_EXPO_PUSH_URL         https://exp.host/--/api/v2/push/send
├── Seguridad
│   ├── NUCLEO_CLAVE_CIFRADO         Llave Fernet de los campos cifrados
│   ├── NUCLEO_2FA_OBLIGATORIO       Roles con verificación en dos pasos al instalar (después manda la política)
│   ├── NUCLEO_COOKIE_SEGURA         Cookie solo por HTTPS (True si DJANGO_DEBUG es False)
│   ├── NUCLEO_CONFIAR_CF_CONNECTING_IP  True solo detrás de Cloudflare: toma de ahí la IP real (False)
│   ├── NUCLEO_RECUPERAR_SEGUNDOS    Vigencia del enlace de recuperación (3600)
│   ├── NUCLEO_AUDITORIA_DIAS        Días de bitácora al instalar (365)
│   └── NUCLEO_EXPORTAR_MAX_FILAS    Tope de filas por CSV (100000)
├── Datos y avisos
│   ├── NUCLEO_URL_WEB               Dirección de la web en los correos (http://localhost:5173)
│   ├── NUCLEO_CORREOS_AVISOS        Quién recibe los avisos del servidor (vacía: administradores de plataforma)
│   └── NUCLEO_LECTURAS_RETENCION_DIAS  0 conserva todas las lecturas
├── Firmware y carga por USB
│   ├── NUCLEO_FIRMWARE_DIR          Carpeta de las versiones publicadas para la OTA (BackEnd/firmware)
│   ├── NUCLEO_FIRMWARE_DISPOSITIVOS Placas que reciben la OTA (* = todas)
│   ├── NUCLEO_IOT_DIR               Código que se graba (IoT/micropython)
│   ├── NUCLEO_MOSQUITTO_PASSWD, NUCLEO_MOSQUITTO_CONTENEDOR  Dónde se da de alta el usuario MQTT
│   └── NUCLEO_ESP_HOST              Servidor al que se conecta la placa (dispositivos.bynucleo.com)
├── Nico AI
│   ├── IA_PUENTE_CLAVE              Clave HMAC compartida con el ESP32 (vacía: solo respuestas con reglas)
│   ├── IA_PUENTE_DISPOSITIVOS       Códigos MQTT de los equipos que sirven de llave
│   ├── IA_MODELO_LOCAL, IA_OLLAMA_URL  qwen3:4b-instruct en http://127.0.0.1:11434
│   ├── IA_ESPERA_SEGUNDOS           Espera máxima a la IA (40)
│   ├── IA_VOTOS_PARA_APRENDER       Votos útiles para que el banco active una respuesta (2)
│   ├── MQTT_TOPIC_LATIDO, MQTT_TOPIC_PUENTE_PETICION, MQTT_TOPIC_PUENTE_AUTORIZA
│   ├── NUCLEO_AGENTE_RAM_ALTA_MB, NUCLEO_AGENTE_RAM_CRITICA_MB   Memoria libre que limita a Nico (1200 y 500)
│   ├── NUCLEO_AGENTE_LIMITE_NORMAL, _ALTA, _CRITICA   Preguntas por minuto por usuario (30, 10 y 4)
│   └── NUCLEO_VOZ_MOTOR, NUCLEO_VOZ_DIR, NUCLEO_SUPERTONIC_*, NUCLEO_PIPER_*   Voz (supertonic por defecto)
└── Reportes
    └── IA_PROVEEDOR (local: redacción con plantillas), IA_API_KEY, IA_MODELO
```

Las URL de base deben usar el esquema `postgres://`; el arranque falla si se
configura otro motor.

## Autenticación y permisos

- `POST /api/v1/auth/login/` crea una `Sesion` con su propia clave (solo se guarda su SHA-256). La web la recibe
  en una cookie HttpOnly `SameSite=Lax` que JavaScript no puede leer y, al escribir, debe mandar además
  `X-Nucleo-Cliente: web` (protección CSRF); la app la envía como `Authorization: Token <token>`. El inicio de sesión tiene un límite de 10
  intentos por minuto por IP (`common/red.LimitePorIP`, con `CF-Connecting-IP` detrás de
  Cloudflare si `NUCLEO_CONFIAR_CF_CONNECTING_IP`).
- Verificación en dos pasos (`apps/usuarios/seguridad.py`, `common/totp.py`): TOTP de 6
  dígitos con ventana de ±30 s; el último paso usado se guarda para no aceptar el mismo código
  dos veces. Los roles de `NUCLEO_2FA_OBLIGATORIO` sin configurarla reciben 403
  `segundo_factor_pendiente` fuera de `/auth/` (`TokenCaducable`).
- Recuperación de contraseña con el generador de tokens de Django (`PASSWORD_RESET_TIMEOUT`,
  1 h): el token deja de valer al cambiar la contraseña o al volver a entrar.
- Tokens de API (`apps/integraciones/autenticacion.py`): `con_token_api()` los acepta en las
  vistas de dispositivos, sensores, lecturas y alertas; la petición corre como un ANALISTA de
  toda la organización y `PermisoPorRol` le niega toda escritura y acción.
- Auditoría: `PeticionActual` guarda la petición en un contextvar; las señales de
  `apps/auditoria/senales.py` registran altas, cambios y bajas de los modelos de `MODELOS` solo
  cuando hay una persona detrás (la ingesta MQTT y los comandos no generan registros).
- La sesión caduca a los días sin uso de la política de seguridad (7 al instalar; `common/autenticacion.py`,
  `TokenCaducable`): `Sesion.ultimo_uso` se renueva como máximo una vez por minuto y, si ya caducó, la API
  responde 401 y la sesión se borra. Cada inicio de sesión es una sesión aparte, que se puede cerrar sola.
- Solo pueden iniciar sesión las cuentas en estado Activo de una organización
  activa (las de una organización suspendida o dada de baja no entran). El
  administrador de plataforma no tiene organización.
- El inicio de sesión de la app móvil puede enviar `token_expo` y `plataforma`; se
  guarda en `telefono_push` ligado a la `Sesion` que lo registró (un usuario puede tener
  varios, y un token que cambia de usuario o de sesión se reasigna). Cerrar esa sesión por
  cualquier camino borra su teléfono en cascada; los teléfonos anteriores sin liga se
  conservan hasta el siguiente inicio de sesión o hasta cerrar todas las sesiones.
- `common/permissions.py` define `PermisoPorRol`: cada vista declara qué roles
  leen, qué roles escriben y qué roles ejecutan cada acción especial.
- `common/scoping.py` aísla los datos. Toda consulta parte de la organización del
  usuario; además el operador solo ve los dispositivos en los que está como encargado y el
  supervisor y el analista con área solo ven su área.

```text
Rol            Lo que hace
├── ADMINPLAT  Equipo Núcleo: alta, suspensión y baja de organizaciones; sin datos de ellas
├── ADMIN      Gestiona áreas, usuarios, dispositivos, sensores y umbrales de su organización
├── SUPER      Gestiona operadores de su área, encargados de los dispositivos de su área, intervalo de muestreo, umbrales y alertas
├── ANALISTA   Consulta histórico y genera reportes
└── OPER       Consulta en tiempo real los dispositivos en los que está como encargado
```

El administrador de plataforma da de alta, suspende y da de baja las organizaciones
con la API (`/organizaciones/`) o el panel `/admin/` (en producción no se publica: solo por túnel SSH), y crea el primer administrador
de cada una con `POST /organizaciones/{num}/primer-administrador/`. No consulta
dispositivos, lecturas, alertas, umbrales, usuarios ni reportes.

## Ingesta de lecturas y alertas

El comando `manage.py escuchar_mqtt` mantiene una única conexión compartida al
broker (`apps/mediciones/mqtt.py`, patrón Singleton). Por cada mensaje:

1. `apps/mediciones/services.py` valida el JSON, el dispositivo (por
   `codigo_mqtt`), el sensor, la variable y el rango físico de cada valor. Una
   lectura inválida se descarta y las demás del mensaje se guardan.
2. Se guardan en TimescaleDB las lecturas con su hora de medición y de recepción. El
   aire del CCS811 se marca `estabilizada = false` si el mensaje trae
   `aire_estabilizado: false`, y se actualizan `ultima_conexion`, `nivel_bateria`
   (campo `bateria` del mensaje) y el estado del dispositivo: `CALENT` durante el
   calentamiento (con `ultimo_arranque`), `BATBAJA` o `LINEA`.
3. Cada lectura estabilizada se clasifica con `Umbral.clasificar`: Normal dentro de
   los límites de advertencia, Advertencia entre estos y los de peligro, Peligro más
   allá.
4. `apps/alertas/services.py` crea la alerta (con `lectura_num`, `lectura_fecha_hora`
   y `lectura_valor`, porque no hay llave a la otra base) y una notificación por
   responsable y canal en una sola transacción. Mientras haya una alerta pendiente del
   mismo umbral y nivel no se crea otra; si una advertencia escala a peligro se crea
   una nueva. Si la lectura llegó rezagada (más de 10 minutos, `RETRASO_AVISO`), la
   alerta se registra con una observación y sin notificaciones.
5. Reciben correo los responsables del dispositivo en su organización: los supervisores
   de su área, los administradores y TODOS los encargados (solo usuarios activos). Con
   `NUCLEO_PUSH_HABILITADO` también se envía push a sus teléfonos registrados
   (`apps/alertas/notificaciones.py` llama a la API de Expo y borra el teléfono si Expo
   responde `DeviceNotRegistered`; un fallo nunca interrumpe la ingesta).
6. La alerta nueva y el cambio de estado del dispositivo se publican en el canal en vivo.

`manage.py marcar_sin_conexion [--cada N]` marca como "Sin conexión" los
dispositivos que llevan más de tres intervalos de muestreo sin enviar lecturas (el más largo
entre el configurado y el que informa el ESP en `intervalo_seg`).

Con `MQTT_PUBLICAR_CONFIG` (activo por defecto), al cambiar el nombre, el intervalo o los
umbrales de un dispositivo el backend publica su configuración como mensaje retenido en
`MQTT_TOPIC_CONFIG`. La API la deja en la cola de Redis y la publica `escuchar_mqtt`, que
además la reenvía de todos los dispositivos cada vez que se conecta al broker y cuando un ESP
informa un intervalo distinto (`configuracion_pendiente` en la API).

Los umbrales también pueden venir del **tipo de área**: `apps/umbrales/herencia.py`
(`aplicar_tipo_area`, `cambios_de_tipo`, `resumen_de_alcance`) es la única función que copia los
rangos del tipo a los umbrales `personalizado = false` de los dispositivos del área (crea los que
faltan, publica la configuración por la misma cola y audita). Se llama al asignar o cambiar el
tipo, al editar sus rangos, al mover o dar de alta un dispositivo. Detalle, rutas y catálogo en
[`Context/api/contrato-api.md`](../api/contrato-api.md#tipos-de-área-y-herencia-de-umbrales).

## Canal en vivo

`apps/tiempo_real/` ofrece `ws/panel/` (la app con `?token=<token>`; la web con su cookie y solo desde un origen propio) (`PanelConsumer`, rutas en
`routing.py`, `config/asgi.py` con `ProtocolTypeRouter`). Autentica con el mismo token de
la API (código de cierre 4401 si falta, es falso, está caducado o es del administrador
de plataforma), une la conexión al grupo `org.<n>` y entrega solo los eventos que el rol
puede ver; además la une a su grupo personal `usuario.<n>`. `eventos.py` publica `alerta.nueva`,
`alerta.atendida`, `alerta.descartada` y `dispositivo.estado` (al grupo de la organización) y
`aviso.nuevo` y `alerta.leida` (al grupo personal del destinatario) con `transaction.on_commit`;
si Redis no responde, el error se registra y quien publicó sigue su curso. Redis (servicio
`redis` de Docker Compose) hace de capa de canales entre procesos (consumidor MQTT, servidor
web y cron). Los formatos están en `Context/api/contrato-api.md`.

## Avisos de la campana

`apps/avisos/` guarda en `aviso` lo que no es una alerta de medición. `servicios.crear_avisos`
crea uno por usuario, omite el mismo aviso (usuario + tipo + título + ruta) que siga sin leer y
tenga menos de 30 minutos, y publica `aviso.nuevo` solo a su destinatario. Los disparadores
nunca interrumpen a quien los llama (punto de guardado y registro en el log):

```text
DISPOSITIVO  sin conexión (ADVERTENCIA, marcar_sin_conexion), vuelve a conectarse (INFO) y batería
             baja (ADVERTENCIA, al pasar a BATBAJA) en la ingesta → administradores de la
             organización, supervisores del área y todos los encargados; ruta /dispositivos/<num>
USUARIO      alta (API y solicitud aprobada), baja o bloqueo, reactivación y cambio de rol o área
             → administradores de la organización salvo quien lo hizo; cambio de rol o área
             también al propio usuario (ruta /perfil); los demás, /usuarios
REPORTE      reporte manual o de Nico listo → quien lo pidió; enviado por correo (programado o
             desde Nico) → destinatarios activos (y quien creó la programación); ruta /reportes
NICO         el ESP puente de un dispositivo deja de latir o vuelve (nico/avisos.vigilar) →
             usuarios activos de la organización que pueden usar Nico AI con ese dispositivo;
             ruta /agente
```

Solo hay campana (sin correo ni push) y siempre usuarios activos de la misma organización.
`sembrar_demo` deja avisos de ejemplo de cada tipo.

Daphne es la primera app instalada, así que `manage.py runserver` ya atiende HTTP y
WebSocket. Fuera de desarrollo: `daphne -b 0.0.0.0 -p 8000 config.asgi:application`.

## Reportes

`apps/reportes/servicios.py` calcula los promedios, mínimos, máximos, picos y conteo
de alertas (por estado, nivel, tipo y variable) del periodo y los guarda en
`reporte.cifras`. Las lecturas se agregan en TimescaleDB solo con `estabilizada = true`
y las alertas se leen en PostgreSQL; el código junta los sensores de la organización
y del área con sus dispositivos.
`apps/reportes/ia.py` solicita a la IA solo la redacción del texto.
`POST /reportes/` guarda el reporte con estado `GENERANDO` y responde 201 al momento; la cola
(`manage.py procesar_reportes`, servicio `nucleo-reportes-cola`) calcula las cifras, redacta y
arma el PDF, y lo deja `LISTO` (o `ENVIADO` si es programado) o `FALLO` con `error`.
Cada reporte usa una versión de formato (`formato_reporte` / `version_formato`; 4 plantillas
del sistema: Ejecutivo, Cumplimiento, Operativo detallado e Incidentes, más los formatos de la
organización). Las plantillas usan el informe formal de `pdf.py`: el Ejecutivo ocupa exactamente
2 hojas (portada con resumen, medidor de cumplimiento y cifras clave; tendencias y hallazgos) y
Cumplimiento, Operativo detallado e Incidentes dejan lo esencial en 1 hoja, con la tabla de
detalle en hojas de «Anexo · detalle de lecturas/incidentes» si no cabe completa (más de 4
filas o sin espacio) y el análisis de la IA en «Anexo · análisis completo» si no cabe en la hoja
1. La plantilla la decide `formatos.plantilla_de` por el campo `plantilla` del formato (nunca por
el nombre) y el serializador la expone como `formato_plantilla` (`""` = propio). Los formatos
propios conservan las tarjetas configurables. `GET /reportes/{num}/csv/`
da el anexo de lecturas. Cada intento de correo (manual, programado o desde Nico) queda en
`envio_reporte` con sus destinatarios congelados y el resultado; el serializador muestra los 10
más recientes como `envios`.
`cifras` incluye `intervalo_serie` (por hora si el periodo dura hasta 3 días; si no, por
día), `series` por variable con promedio, mínimo y máximo de cada tramo y, dentro de
`cumplimiento.graficas`, las gráficas del informe (rangos de umbral, series con etiquetas,
barras de cumplimiento/alertas con meta, mapa de calor día de la semana × hora de lecturas fuera
de rango,
cumplimiento global, detalle completo por dispositivo, hallazgos en español y totales). El PDF
se genera con ReportLab con la paleta de Analítica y se guarda en `media/reportes/`. El detalle
está en `Context/reportes/diseno-informe-formal.md`.

Las fotos de perfil (`apps/usuarios/fotos.py`) quedan en `media/fotos/<aleatorio>.webp`
(256×256, recortadas con Pillow). `/media` no se publica en Caddy: se entregan por
`GET /api/v1/fotos/<nombre>` con sesión. `BackEnd/media` entra en el respaldo
`nucleo_broker_media`.

Las programaciones (`/programaciones-reporte/`, ADMIN, SUPER y ANALISTA) guardan
frecuencia diaria, semanal o mensual, área opcional, destinatarios (usuarios de la
misma organización) y `proxima_ejecucion`, que por defecto es un periodo adelante.
`manage.py generar_reportes_programados` busca las programaciones activas vencidas de
organizaciones activas, genera el reporte del periodo anterior, lo envía por correo con
el PDF adjunto y fija la siguiente ejecución; si la IA no responde la programación
sigue vencida y se reintenta en la siguiente corrida. En producción lo corre
`nucleo-reportes.timer` cada 15 min.

## Analítica

Tableros con versiones, plantillas, catálogo de tarjetas, consultas en vivo con caché de 60 s,
CSV, hallazgos con la IA local y envío por correo de las páginas en PNG. Todo el detalle, incluida
la `conf` de un tablero, está en [Analítica](../analitica/analitica.md).

## Datos de demostración

`manage.py sembrar_demo` (solo con `DJANGO_DEBUG=True`) crea un volumen mediano de datos:

```text
sembrar_demo
├── Plataforma            plataforma@nucleo.local (administrador de plataforma)
├── Grupo Altamira        Moldeo, Laboratorio, Guardería y Almacén
│   ├── Usuarios          2 ADMIN, 4 SUPER (uno por área), 2 ANALISTA, 6 OPER (uno inactivo)
│   └── Dispositivos      15 con DHT22 y CCS811 y umbrales por área; NUC-001 es el ESP32 real
├── Clínica San Rafael    Urgencias, 1 ADMIN, 1 OPER y 2 dispositivos (prueba el aislamiento)
├── Lecturas              14 días cada 10 minutos (unas 100 mil) con ciclo diario y picos
├── Alertas               las que provocan las lecturas, atendidas, descartadas y pendientes,
│                         con sus notificaciones por correo y push
└── Reportes              6 reportes con PDF y 3 programaciones
```

Todas las cuentas usan la contraseña `Nucleo2026` (`--password` la cambia). `--reiniciar`
borra los datos (menos los catálogos), `--dias` fija el historial y `--semilla` el azar.

`manage.py simular_dispositivos` simula los ESP32 en servicio con los perfiles de
`apps/mediciones/simulacion.py`: cada uno manda a su intervalo el mismo mensaje que el
firmware y entra por `procesar_mensaje` (o por el broker con `--mqtt`).

## Agente IA

`POST /api/v1/agente/` responde sobre un dispositivo (`apps/reportes/agente.py`). Reconoce
el tema de la pregunta (temperatura, humedad, aire, alertas o conexión) y arma el texto con
las lecturas de los últimos 7 días, el umbral y las alertas; no inventa cifras. Un
operador lo usa solo si tiene `acceso_agente` y sobre su dispositivo.

Con el puente de la IA encendido, supervisores, analistas y operadores solo lo usan si el ESP
del dispositivo está activo (503 `inactivo` si no); el administrador (y el superusuario en la
consola) lo usa sin él en modo de pruebas: `puente.exige_puente`, `puente.activar_pruebas` y
`_ejecutar` sin esperar la firma del ESP. Con `alcance` `AREA` u `ORGANIZACION`
(`AgenteView._responder_por_alcance` → `agente.responder_alcance`) responde cifras del área o de
la organización y la regla del ESP usa el `puente_nico` de cada área
(`puente.revisar_alcance`). Detalle en `Context/agente/nico-ai.md`.

Cada pregunta sigue el mismo camino, en `apps/reportes/`:

1. **Entender** (`agente.sin_sentido`, `agente.fuera_de_alcance`). El texto tecleado al
   azar se ignora (si queda una petición) o se responde «No entendí». Si se pide otra área u
   otro dispositivo, se explica que cada agente solo ve su dispositivo; si el área no existe
   en la organización, se dice. Los saludos y comentarios se contestan sin consultar datos ni
   usar la IA.
2. **Interpretar** (`interprete.interpretar`). La pregunta, con la anterior como contexto
   cuando es un seguimiento, se convierte en una `Peticion`: intención, variables, periodo
   nombrado y dato pedido (máximo, mínimo o promedio). La petición se guarda en
   `PreguntaAgente.datos["peticion"]`.
3. **Consultar** con una herramienta del catálogo (`herramientas.CATALOGO`). Son de solo
   lectura y cada una indica el requisito del SRS (3.2.12) que atiende: `variable`,
   `ultima`, `resumen` (las tres variables), `alertas`, `conexion` (con el aviso de
   calentamiento de 20 min del sensor de aire), `sensores`, `umbrales`, `reportes`
   (generados), `grafica`, `comparativa`, `detalle_alerta`, `pendientes` (alcance del
   usuario), `programaciones`, `programar`, `editar_programacion`, `cancelar_programacion`, `enviar`, `banco` (textos fijos de `banco_memoria.json`) y `reporte`
   (en dos pasos: prepara y genera solo al confirmar). Si se pide un cambio («cambia el
   umbral», «atiende la alerta»), se responde con el texto fijo de dónde hacerlo en la
   plataforma. Detalle de cada herramienta en `Context/backend/herramientas-agente.md`. Cuando las reglas no reconocen la pregunta, la IA local (`puente.enrutar`)
   solo puede elegir una herramienta de este catálogo que tenga pistas en la pregunta.
4. **Verificar** (`interprete.verificar`). La respuesta se compara con la petición: que no
   hable de otra variable, que traiga la última medición, la gráfica, el periodo o el dato
   pedidos. Si no cumple, se resuelve otra vez con la pregunta canónica de la petición; si
   tampoco cumple, se pide aclaración en vez de dar un dato equivocado. Los problemas quedan
   en `datos["verificacion"]`.

**Conversación.** No todo mensaje es una petición:

- «Sí» o «no» responden a lo que el agente propuso en su mensaje anterior (`datos["propuesta"]`
  del último registro): «sí» lo ejecuta y «no» pide que lo diga con sus palabras.
- Si la pregunta anterior era de otra área o de otro dispositivo, no se junta con la nueva:
  «sí la tengo» recibe una explicación con las áreas que el usuario puede consultar.
- Una observación («aquí hace mucho calor») se contrasta con la última medición, y un reporte
  de falla («el sensor está fallando») recibe el estado del dispositivo y de sus sensores.
- Si la pregunta es del tema pero no se sabe qué pide, el agente lo dice y ofrece opciones
  concretas (`datos["duda"]`); `evaluar_agente --fallas` las lista para crear casos.
- En el dispositivo con puente, en esos casos la IA responde de forma natural
  (`puente.conversar`) con los hechos que armaron las reglas y los dos últimos mensajes. Pasa
  por `_limpiar`: si inventa cifras, fechas o causas, se usa el texto de las reglas.

Agregar una consulta nueva es agregarla al catálogo con su descripción, su requisito y sus
pistas, enseñarle la intención al intérprete y agregar sus casos al banco.

### Banco de casos

`apps/reportes/casos_agente.py` guarda preguntas reales, incluidas las que fallaron con
usuarios, con la intención esperada y las frases que la respuesta debe tener o no tener.
`CasosAgenteTests` los corre en cada `manage.py test`. Contra los datos reales de un
dispositivo:

```bash
.venv/bin/python manage.py evaluar_agente --dispositivo NC-0501           # aciertos por caso
.venv/bin/python manage.py evaluar_agente --dispositivo NC-0501 --fallas  # y las 👎 / no entendidas
```

El comando corre dentro de una transacción que se revierte (no deja registros ni votos) y
con la IA apagada, para medir solo las reglas y las herramientas. Las preguntas que lista
`--fallas` se convierten en casos nuevos con lo que se esperaba.

## API

Prefijo `/api/v1/`; el contrato completo está en `Context/api/contrato-api.md`.
`config/urls.py` incluye las rutas de cada app.

## Pruebas y calidad

```bash
cd BackEnd
.venv/bin/python manage.py check
.venv/bin/python manage.py test
.venv/bin/ruff check .
```

Las pruebas (unas 900, ~2.5 min; nunca con `--parallel` y un solo proceso a la vez) usan dos bases temporales, `test_nucleo_db` y `test_nucleo_iot`, que
Django crea y elimina; el usuario de la base debe poder crear bases (en desarrollo, el
superusuario del contenedor). Las clases heredan de `common.testing.PruebaBase`; las del
canal en vivo, de `PruebaTransaccional`, porque Channels cierra conexiones y necesita
transacciones reales. Con `test`, el canal usa una capa en memoria.
Cubren las restricciones de ambas bases, la hypertable, el aislamiento por
organización, los permisos por rol, la ingesta con alertas y calentamiento, los
teléfonos push y su envío con Expo, la caducidad del token, el canal en vivo con su filtro
por rol, el administrador de plataforma, los reportes y sus programaciones y Analítica
(validación de tableros, tarjetas, caché, CSV, hallazgos y envíos).

## Migraciones

```bash
cd BackEnd
source .venv/bin/activate
python manage.py makemigrations
python manage.py migrate
python manage.py migrate --database=iot
```

`migrate` actúa sobre `nucleo_db` y `migrate --database=iot` sobre `nucleo_iot`; cada
comando aplica solo las migraciones de sus apps. TimescaleDB debe estar encendido.

## Producción

`config/settings/production.py` exige `DJANGO_ALLOWED_HOSTS`, activa redirección
SSL y cookies seguras, y permite configurar HSTS y proxy TLS por variables de
entorno. El servidor de desarrollo no debe usarse en producción. En producción se sirve con
Daphne (`config.asgi:application`, HTTP y WebSocket) con Redis encendido; el proxy
inverso es Caddy, que pasa `/api` y `/ws` a Daphne ([producción](../servidor/produccion.md)). El backend se conecta con el
usuario propio de cada contenedor (ver `Context/base-de-datos/postgresql-docker.md`).
