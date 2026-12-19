# BackEnd — Núcleo

> **En simple:** es la parte que no se ve. Recibe las lecturas del dispositivo
> por MQTT, las guarda, avisa cuando algo sale del rango y responde a la web y a
> la app móvil. Cada persona solo ve los datos de su organización.

Está hecho con Python, Django, Django REST Framework, Django Channels, PostgreSQL,
TimescaleDB y Redis.

## Qué hace

- **Hoy:**
  - Crea las 46 tablas del modelo relacional en PostgreSQL (`nucleo_db`) y la
    hypertable de lecturas en TimescaleDB (`nucleo_iot`) con migraciones, y carga los
    catálogos.
  - Inicia sesión con correo y contraseña y abre una sesión por navegador o teléfono (cookie
    HttpOnly en la web, token en la app); caduca a los 7 días sin uso y se renueva con la actividad.
  - Aplica permisos por rol (administrador de plataforma, administrador, supervisor,
    analista y operador) y aísla los datos por organización. El administrador de
    plataforma da de alta, suspende y da de baja las organizaciones.
  - Expone la API de organizaciones, áreas, usuarios, dispositivos, sensores,
    umbrales, lecturas, alertas, notificaciones, avisos, reportes y tableros de Analítica.
  - Guarda los tableros de Analítica con versiones y plantillas, calcula sus tarjetas en vivo
    (KPI, tendencias, medidores, barras, mapas de calor…) con caché, exporta CSV, redacta
    hallazgos con la IA local y envía las páginas por correo.
  - Recibe las lecturas por MQTT, las valida, las guarda en TimescaleDB y crea alertas
    de advertencia o peligro con sus notificaciones; avisa por correo y push a los
    supervisores del área, los administradores de la organización y el operador asignado. Las lecturas del calentamiento del CCS811 se guardan sin generar alertas.
  - Marca como "Sin conexión" a los dispositivos que dejan de enviar datos.
  - Calcula las cifras de los reportes, genera el PDF y envía por correo las
    programaciones diarias, semanales o mensuales a sus destinatarios.
  - Registra los teléfonos de la app móvil al iniciar sesión y los quita al cerrarla;
    `auth/telefono/` los activa o desactiva desde el perfil sin cerrar sesión.
  - Transmite en vivo por WebSocket (`/ws/panel/`) las alertas nuevas o resueltas y
    los cambios de estado de los dispositivos, filtrados por rol, usando Redis.
  - Incluye una curva por variable (promedio, mínimo y máximo) en los reportes y su PDF.
  - Envía notificaciones push con Expo cuando se activa `NUCLEO_PUSH_HABILITADO` (activo y
    probado en producción): las de peligro por el canal de Android con sonido.
  - Redacta el texto de los reportes a partir de las cifras con `IA_PROVEEDOR=local`.
  - Responde preguntas en `POST /api/v1/agente/`: hay un agente por dispositivo y arma
    la respuesta con sus lecturas, umbrales y alertas. Un operador lo usa solo si tiene
    `acceso_agente`. Si se le pide un «reporte» o «informe», genera el del área del
    dispositivo con el periodo que se nombre (solo ADMIN, SUPER y ANALISTA).
  - Simula los ESP32 con `simular_dispositivos`, con el mismo mensaje que el firmware.
  - Hereda los rangos de los umbrales del tipo de cada área (salvo los personalizados), avisa del
    cambio preventivo de cada sensor a las 20 000 h y guarda qué alertas leyó cada persona.
  - Cierra sesiones por dispositivo (con su conexión en vivo y su push) y aplica la política de
    seguridad editable desde la consola.
  - Arma la configuración de un ESP32 para grabarlo por USB: desde la consola de plataforma y, para
    su organización, desde «Cargar firmware» de la web (solo ADMIN, `dispositivos/flasheo/…`).

## Cómo funciona

1. El dispositivo publica sus lecturas en el broker Mosquitto.
2. `escuchar_mqtt` las valida y las guarda en TimescaleDB con su hora de medición y de
   recepción.
3. Cada lectura estabilizada se compara con el umbral de su dispositivo y variable.
4. Si sale de los límites de advertencia o de peligro, se crea la alerta (con una copia
   de la lectura) y sus notificaciones en PostgreSQL, en una sola transacción, y sale
   el correo.
5. La alerta y el cambio de estado del dispositivo se publican en Redis y llegan por
   WebSocket a las conexiones que su rol puede ver.
6. La web y la app piden lecturas, tendencias, alertas y reportes a la API REST.

## Carpetas

```text
BackEnd/
├── config/                     Configuración del proyecto
│   ├── settings/               Ajustes comunes, locales y de producción
│   ├── urls.py                 Direcciones de la API
│   ├── asgi.py                 Entrada HTTP y WebSocket (Daphne)
│   └── wsgi.py                 Entrada para servidores tradicionales
├── apps/                       Módulos del negocio, uno por tema
│   ├── core/                   Salud de la API
│   ├── catalogos/              Roles, estados y variables ambientales con su rango
│   ├── organizaciones/         Organizaciones y áreas
│   ├── usuarios/               Usuarios, teléfonos push, inicio de sesión y gestión
│   ├── dispositivos/           Dispositivos, sensores y estado de conexión
│   ├── umbrales/               Límites de advertencia y de peligro por variable
│   ├── mediciones/             Lecturas (TimescaleDB), ingesta MQTT e histórico
│   ├── alertas/                Alertas, notificaciones, correo y push con Expo
│   ├── avisos/                 Campana: avisos de dispositivos, usuarios, reportes y Nico AI
│   ├── tiempo_real/            Canal en vivo por WebSocket
│   ├── reportes/               Cifras, programaciones, texto de IA, PDF y Nico AI
│   ├── analitica/              Tableros, tarjetas, consultas, CSV, hallazgos y envío por correo
│   ├── nico/                   Consola de Nico AI (nicoai.<dominio>)
│   ├── consola/                Consola de administración (admin.<dominio>)
│   ├── auditoria/              Registro de auditoría
│   └── integraciones/          Tokens de API de solo lectura y webhooks firmados
├── common/                     Roles, permisos, token con caducidad, aislamiento por organización y errores
├── scripts/                    Tareas operativas futuras
├── manage.py                   Comando principal de Django
├── requirements.txt            Programas para ejecutar
├── requirements-dev.txt        Programas para revisar el código
├── pyproject.toml              Reglas de estilo
├── .env.example                Plantilla de configuración
├── README.md                   Este documento
└── .venv/                      Herramientas instaladas, no se versiona
```

## Comandos

Todos se ejecutan desde la carpeta principal del proyecto:

- `python3.12 -m venv BackEnd/.venv` — "crea el entorno aislado de Python."
- `BackEnd/.venv/bin/pip install --upgrade pip` — "actualiza el instalador."
- `BackEnd/.venv/bin/pip install -r BackEnd/requirements-dev.txt` — "instala Django, DRF, psycopg, paho-mqtt, ReportLab y Ruff."
- `docker compose up -d --wait postgres timescaledb redis` — "enciende PostgreSQL, TimescaleDB y Redis y espera; terminan saludables."
- `cd BackEnd && .venv/bin/python manage.py migrate` — "crea las 46 tablas en `nucleo_db` y carga los catálogos; muestra `Applying ... OK`."
- `cd BackEnd && .venv/bin/python manage.py migrate --database=iot` — "crea la hypertable `lectura` en `nucleo_iot`; solo corre la app `mediciones`."
- `cd BackEnd && .venv/bin/python manage.py sembrar_demo` — "crea Grupo Altamira y Clínica San Rafael con sus áreas, un usuario de cada rol (y varios operadores), 17 dispositivos con sensores y umbrales, 14 días de lecturas cada 2 minutos, las alertas que provocan, notificaciones, reportes y programaciones; imprime las cuentas, todas con la contraseña `Nucleo2026`."
- `cd BackEnd && .venv/bin/python manage.py sembrar_demo --reiniciar --dias 7 --password OtraClave1` — "borra los datos (menos los catálogos) y siembra de nuevo con otro historial y otra contraseña."
- `cd BackEnd && .venv/bin/python manage.py simular_dispositivos` — "simula los ESP32 en servicio (menos `NUC-001`, el código del ESP32 real de ejemplo; `--excluir` añade otros): cada uno manda lecturas a su intervalo y entran por la misma ingesta que MQTT; `--mqtt` las publica en el broker y `--velocidad 10` las acelera."
- `cd BackEnd && .venv/bin/python manage.py createsuperuser` — "crea un administrador de plataforma, sin organización, para entrar a `/admin/` en local y a las consolas; en producción `/admin/` no se publica (404)."
- `cd BackEnd && .venv/bin/python manage.py runserver 0.0.0.0:8000` — "abre la API y el canal en vivo (Daphne atiende HTTP y WebSocket); se detiene con `Ctrl+C`."
- `cd BackEnd && .venv/bin/python manage.py escuchar_mqtt` — "recibe las lecturas del broker; requiere Mosquitto encendido y se detiene con `Ctrl+C`."
- `cd BackEnd && .venv/bin/python manage.py marcar_sin_conexion --cada 30` — "revisa cada 30 segundos qué dispositivos dejaron de enviar datos."
- `cd BackEnd && .venv/bin/python manage.py generar_reportes_programados` — "genera y envía por correo los reportes de las programaciones vencidas y fija su siguiente ejecución; en producción lo corre `nucleo-reportes.timer` cada 15 min."
- `cd BackEnd && .venv/bin/python manage.py procesar_reportes` — "genera los reportes en cola (estado GENERANDO); en producción es el servicio `nucleo-reportes-cola`."
- `cd BackEnd && .venv/bin/python manage.py revisar_vida_sensores` — "avisa de los sensores que se acercan o llegan a las 20 000 h; en producción, a diario a las 12:10."
- Otros comandos: `publicar_firmware` (publica la versión para la OTA), `retencion_lecturas`, `depurar_auditoria`, `avisar_servidor`, `medir_analitica`, `agente_mantenimiento`, `evaluar_agente` y `puente_diagnostico`.

Abre `http://127.0.0.1:8000/api/v1/health/`. Debes ver un JSON parecido a:

```json
{
  "status": "ok",
  "service": "nucleo-backend",
  "version": "0.1.0",
  "timestamp": "2026-10-23T01:26:01.936368+00:00"
}
```

También necesitas `BackEnd/.env`. Créalo desde `BackEnd/.env.example` y completa
`DJANGO_SECRET_KEY`, `DATABASE_URL` (PostgreSQL), `IOT_DATABASE_URL` (TimescaleDB) y
`DJANGO_ALLOWED_HOSTS`; `REDIS_URL` para el canal en vivo (vacío usa una capa en
memoria, válida con un solo proceso). Para el broker
completa además las variables `MQTT_*`; los pasos están en
[Broker MQTT](../Context/mqtt/broker-mosquitto.md).

Para iniciar sesión desde la API:

- `curl -X POST http://127.0.0.1:8000/api/v1/auth/login/ -H 'Content-Type: application/json' -d '{"correo":"admin@nucleo.local","password":"LA_CLAVE"}'` — "devuelve el token; envíalo después como `Authorization: Token ...`."

## Revisiones

- `cd BackEnd && .venv/bin/python manage.py check` — "revisa la configuración; muestra `System check identified no issues`."
- `cd BackEnd && .venv/bin/python manage.py makemigrations --check --dry-run` — "confirma que los modelos y las migraciones coinciden; muestra `No changes detected`."
- `cd BackEnd && .venv/bin/python manage.py test --noinput` — "ejecuta las pruebas con una base temporal; muestra unas 900 pruebas (`Ran … tests`) y `OK` en unos 2.5 min; usa `--noinput` y nunca `--parallel`; crea `test_nucleo_db` y `test_nucleo_iot` y las borra al terminar."
- `cd BackEnd && .venv/bin/ruff check .` — "revisa el estilo; muestra `All checks passed!`."

## Para profundizar

La explicación técnica completa está en [`Context/`](../Context/README.md),
pensada para el equipo y para asistentes de IA.

- [Estructura del backend](../Context/backend/estructura-backend.md)
- [Contrato compartido de la API](../Context/api/contrato-api.md)
- [Analítica](../Context/analitica/analitica.md)
- [Modelo relacional](../Context/base-de-datos/modelo-relacional.md)
- [Broker MQTT](../Context/mqtt/broker-mosquitto.md)
- [PostgreSQL y TimescaleDB con Docker](../Context/base-de-datos/postgresql-docker.md)
- [Guía de desarrollo local](../Context/instalacion/guia-desarrollo-local.md)
