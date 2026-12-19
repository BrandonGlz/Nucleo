# Servidor de producción

Cómo está publicado Núcleo y qué corre en el servidor. Los comandos de operación, el acceso por
SSH y la instalación desde cero están en [`deploy/README.md`](../../deploy/README.md).

## Direcciones

| Dirección | Para qué |
| --- | --- |
| **https://bynucleo.com** | Web, API de la app (`/api/v1`) y panel en vivo (`/admin` da 404) |
| **https://app.bynucleo.com** | Descarga de la app Android |
| **https://info.bynucleo.com** | Landing pública: web, app, dispositivo, Nico AI y planes (`Landing/`) |
| **https://nicoai.bynucleo.com** | Consola de Nico AI (solo superusuario) |
| **https://admin.bynucleo.com** | Consola de administración (solo superusuario) |
| `dispositivos.bynucleo.com` | Solo para los ESP32: MQTT (dentro de WebSocket) y llave de Nico AI |

Todo llega por un Cloudflare Tunnel, sin abrir puertos en el router. Abrir `dispositivos.` en el
navegador lleva a `bynucleo.com`. Corre en equipos propios que funcionan como VPS casero, dos
laptops con Debian 13 sin escritorio unidas por Tailscale (que va por un cable Ethernet directo entre
ellas):

| Equipo | Hardware | Papel |
| --- | --- | --- |
| Servidor | Intel Core i5-12450H (8 núcleos, 12 hilos), 8 GB de RAM, NVMe de 512 GB | Atiende todo lo de este diagrama |
| Equipo de compilación y respaldo | Intel Core i5-3230M (2 núcleos, 4 hilos), 8 GB de RAM, SSD de 480 GB | Compila la web y el APK, despliega, respalda, prueba restauraciones y vigila el servidor |

Entre los dos equipos solo viajan órdenes, volcados, la web compilada y el APK: todo lo que se
consulta en cada petición (API, bases, Redis, broker, Ollama) vive en el servidor.

## Cómo llega una visita

```mermaid
flowchart LR
    U["Navegador o app<br/>cualquier red"] -->|"HTTPS bynucleo.com<br/>app.bynucleo.com"| CF["Cloudflare Tunnel<br/>cloudflared"]
    CF --> C["Caddy :8081<br/>127.0.0.1"]
    C --> W["Web compilada<br/>FrontEnd/dist"]
    C --> ST["Archivos /static"]
    C --> APK["APK en app.bynucleo.com"]
    C -->|"/api, /ws"| D
    subgraph SY["Servicios de systemd"]
        direction TB
        D["nucleo-daphne<br/>Daphne :8001"]
        MQ["nucleo-mqtt"]
        SC["nucleo-sin-conexion"]
        RQ["nucleo-reportes-cola<br/>procesar_reportes"]
        RP["nucleo-reportes.timer<br/>cada 15 min"]
    end
    subgraph DK["Docker · solo 127.0.0.1"]
        direction TB
        M["Mosquitto<br/>WebSocket 127.0.0.1:51884"]
        subgraph BD["Bases de datos"]
            PG[("PostgreSQL")]
            TDB[("TimescaleDB")]
            R[("Redis")]
        end
    end
    E["ESP32"] -->|"MQTT en WebSocket<br/>wss://dispositivos.bynucleo.com/mqtt"| CF
    CF -->|"/mqtt"| M
    M -->|lecturas| MQ
    SY <==>|"consultas, lecturas,<br/>alertas y eventos"| BD
    classDef cliente fill:#1d4ed8,stroke:#93c5fd,color:#fff,stroke-width:2px
    classDef red fill:#6d28d9,stroke:#c4b5fd,color:#fff,stroke-width:2px
    classDef web fill:#15803d,stroke:#86efac,color:#fff,stroke-width:2px
    classDef backend fill:#c2410c,stroke:#fdba74,color:#fff,stroke-width:2px
    classDef datos fill:#a16207,stroke:#fde047,color:#fff,stroke-width:2px
    classDef iot fill:#0f766e,stroke:#5eead4,color:#fff,stroke-width:2px
    classDef externo fill:#a21caf,stroke:#f0abfc,color:#fff,stroke-width:2px
    classDef doc fill:#475569,stroke:#cbd5e1,color:#fff,stroke-width:2px
    class U cliente
    class CF,C red
    class W,ST,APK web
    class D,MQ,SC,RP backend
    class PG,TDB,R datos
    class M,E iot
    style SY fill:transparent,stroke:#fb923c,stroke-dasharray:5 5
    style DK fill:transparent,stroke:#64748b,stroke-dasharray:5 5
    style BD fill:transparent,stroke:#facc15,stroke-dasharray:3 3
```

## Piezas

- **Dominio:** `bynucleo.com` está en Cloudflare; el túnel `nucleo` (servicio `cloudflared`)
  lleva las visitas a Caddy sin abrir puertos en el router. `http://` y `www.` redirigen a
  `https://bynucleo.com`; `app.bynucleo.com` entrega el APK.
- **Subdominio de los ESP32:** Cloudflare solo deja pasar HTTPS, así que los ESP32 hablan MQTT
  dentro de WebSocket en `wss://dispositivos.bynucleo.com/mqtt`; el túnel lo lleva directo al
  listener WebSocket de Mosquitto (solo local). El ESP valida el certificado con las raíces de
  Let's Encrypt y Google que lleva el firmware. En ese subdominio solo quedan además el respaldo
  HTTPS de Nico, la actualización del firmware y la hora (`/api/v1/puente/`, `/api/v1/health/`).
- **Web:** Vite la compila contra la API real (sin los datos simulados) y Caddy la sirve como
  archivos estáticos: las rutas sin extensión y `/restablecer/*` van a `index.html` (la SPA); un
  archivo que no existe o `/.well-known/*` da 404 en vez de la página con 200 (`deploy/nucleo.caddy`).
  `robots.txt` solo deja indexar `/` y `/acceso`. `index.html`, `sw.js` y `manifest.webmanifest` van
  con `no-cache` (la PWA toma la versión nueva en la siguiente visita), `/assets/*` es inmutable y
  toda respuesta de `/api/*` lleva `Cache-Control: no-store`, salvo las que Django ya marca (fotos y
  logos, con su caché propia).
- **API y tiempo real:** Daphne atiende HTTP y WebSocket (`/ws/panel/`) como servicio
  `nucleo-daphne`; Redis reparte los eventos en vivo.
- **Lecturas:** `nucleo-mqtt` recibe las lecturas del broker Mosquitto y las guarda en
  TimescaleDB; `nucleo-sin-conexion` marca los dispositivos que dejan de reportar.
- **Reportes:** `nucleo-reportes-cola` (`procesar_reportes`) termina en segundo plano los reportes
  pedidos (cifras, texto con `IA_PROVEEDOR=local` y PDF) y `nucleo-reportes.timer` pone en la cola
  cada 15 minutos los programados que vencen; cada correo queda en el historial de envíos.
- **Correo:** Gmail por SMTP con una contraseña de aplicación de la cuenta del proyecto.
- **Push:** `NUCLEO_PUSH_HABILITADO=true`; el backend envía a Expo, que entrega por Firebase
  (proyecto `nucleo-firebase`) a los teléfonos registrados al iniciar sesión en la app.
- **App:** el equipo de compilación compila el APK (`deploy/compilar_apk.sh`) y lo copia al
  servidor, que lo publica en `https://app.bynucleo.com` junto con `version.json`, que la app lee
  para avisar de una versión nueva (Caddy lo deja leer con GET y HEAD desde cualquier origen).
- **Respaldos:** el equipo de compilación saca por SSH, todos los días a las 23:30 (RPO de 24 h),
  las dos bases y la configuración del servidor y los guarda 10 días. Cada lunes a las 00:30 arma
  un zip de la semana con una carpeta por día (`lunes/` … `domingo/`) y lo sube a Google Drive
  cifrado con rclone `crypt` (unas 5 semanas); lo que aún no está en Drive puede ser hasta una
  semana. Cada mes restaura el último respaldo en contenedores temporales, compara con
  producción, mide el RTO y revisa que el último zip esté en Drive.
- **Seguridad:** firewall ufw que solo deja entrar por Tailscale, reglas WAF y límite de acceso
  en Cloudflare, avisos por correo cuando falla un servicio, un vigilante externo en el equipo de
  compilación y el vigía de GitHub Actions ([seguridad](../seguridad/seguridad.md)).
- **Disponibilidad:** todos los servicios arrancan con el equipo y se reinician solos; los
  contenedores tienen límite de memoria. El servidor **descansa de 06:00 a 12:00**: a las 06:00
  se actualiza (`apt upgrade`), reinicia si instaló algo, se suspende y el reloj lo despierta a las
  12:00; en ese horario Núcleo no responde ni guarda lecturas, y el vigilante y el vigía de GitHub
  no lo revisan. Desde el equipo de compilación, `despertar-lenovo` lo despierta antes. Fuera de
  ese horario los equipos no se suspenden con la tapa cerrada ni por inactividad; el equipo de
  compilación nunca se suspende y se actualiza a mano (`mantenimiento-asus`). El servidor va por Wi-Fi, con redes de respaldo, y el equipo de compilación sale a internet por el cable a través de él. El túnel usa `http2` (TCP), que
  aguanta mejor los baches de señal que QUIC. Sin corriente y con poca batería se apagan en orden.

## Operación en dos equipos

| Qué | Dónde | Cuándo |
| --- | --- | --- |
| Despliegue (`desplegar-nucleo`: compila la web, la copia y el servidor instala) | Equipo de compilación | Automático, al llegar a `main` un commit probado; también a mano |
| Build del APK (`compilar-apk-nucleo`, ~8 min con cambios en `Mobile/`) | Equipo de compilación | Automático si subió `versionCode`; también a mano. Nunca dos a la vez |
| Respaldo diario (`respaldo-nucleo-remoto.timer`: bases, aplicación, broker y archivos, firma de la app) | Equipo de compilación, por SSH | Todos los días 23:30 (se guarda 10 días ahí) |
| Zip semanal cifrado a Drive (`respaldo-nucleo-semanal.timer`) | Equipo de compilación | Lunes 00:30 (unas 5 semanas en Drive) |
| Prueba de restauración (`prueba-restauracion-nucleo-remoto.timer`) | Equipo de compilación | Primer domingo del mes, 04:30 |
| Descanso diario (`descanso-lenovo.timer`: `apt upgrade`, reinicio si hace falta, suspensión) | Servidor | 06:00 a 12:00 |
| Vigilante externo (`vigia`) | Equipo de compilación | Cada 60 s (no revisa 06:00-12:10 si el servidor duerme) |
| Vigía de GitHub Actions (`.github/workflows/vigia.yml`) | GitHub | Cada 15 min (salta 06:00-12:10) |
| Reportes programados (`nucleo-reportes.timer`) y recursos (`nucleo-recursos.timer`) | Servidor | Cada 15 y 10 min |
| Actualización del equipo de compilación (`mantenimiento-asus`) | Equipo de compilación | A mano |

- `desplegar-nucleo` y `compilar-apk-nucleo` usan candado (`flock`): si ya hay uno en curso, el
  segundo se niega. El descanso tampoco suspende el servidor si hay un despliegue o una build en
  curso. No se despliega durante el descanso; `despertar-lenovo` (desde el equipo de compilación)
  despierta antes al servidor con un *magic packet* por el cable.
- Si el equipo de compilación se apaga, Núcleo sigue igual: solo se pausan despliegues, builds,
  respaldos y el vigilante (el vigía de GitHub sigue). Si cae el servidor, cae Núcleo; no hay
  conmutación automática ([Servidor de reserva](../../deploy/README.md#servidor-de-reserva)).
- **Nico AI** usa el Ollama del servidor (contenedor `nucleo_ollama`, tope de 3.5 GB, un modelo
  cargado, 2 peticiones en paralelo y cola de 8): `qwen3:4b-instruct` sin «thinking», `num_ctx` 2048
  y 3 hilos, espera máxima `IA_ESPERA_SEGUNDOS=40`; `qwen2.5:1.5b` queda de reserva para equipos con
  menos memoria. Detalle en [Nico AI](../agente/nico-ai.md).
- **Vigilancia:** `nucleo-aviso@.service` y `vigilar_recursos.sh` avisan desde el servidor; el
  vigilante externo y el vigía de GitHub, desde fuera. El panel del servidor
  (HostProjects, fuera del repo; solo por Tailscale, cuenta `adminnucleo`)
  muestra el estado de Núcleo, sus respaldos y los trabajos en curso. Detalle en
  [`deploy/README.md`](../../deploy/README.md#avisos-y-vigilancia).

## Actualizar

Producción corre la rama `main`. Un push a `dev` corre las pruebas en GitHub Actions; si pasan,
`main` avanza y el equipo de compilación (`despliegue-automatico`, cada 2 min) ejecuta
`desplegar-nucleo` y, si subió la versión de la app, `compilar-apk-nucleo`. Detalle y cómo volver a
una versión anterior en [`deploy/README.md`](../../deploy/README.md#despliegue-automático).
`desplegar-nucleo`, que también se puede correr a mano, compila la web,
la copia al servidor y ahí corre `NUCLEO_SIN_WEB=1 con-mantenimiento nucleo bash deploy/desplegar.sh`
(trae `main`, migra y reinicia). Mientras dura (20 a 30 s) los visitantes ven una página de mantenimiento, y
quien ya tenía abierta la web, una alerta para recargar
([detalle](../../deploy/README.md#mantenimiento-durante-un-despliegue)). Si ese equipo no está, `bash deploy/desplegar.sh` en el servidor hace todo, web
incluida. `deploy/instalar.sh` solo recarga Caddy y reinicia el túnel de Cloudflare si cambió su
configuración (o no están activos): reiniciarlos siempre dejaba la web en 502 hasta dos minutos.
El túnel tiene `grace-period: 5s` y un tope de cierre de 15 s (`cloudflared.service.d/cierre.conf`).

El acceso por SSH desde cualquier red, los comandos de operación y la instalación desde cero
están en [`deploy/README.md`](../../deploy/README.md).
