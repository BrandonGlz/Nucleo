# Arquitectura general de Núcleo

## Propósito

Núcleo gestiona y monitorea el ambiente mediante nodos ESP32 que miden
temperatura, humedad relativa y calidad del aire. Los nodos publican por MQTT;
el backend guarda las lecturas, las compara con los umbrales, genera alertas y
reportes, y expone una API REST que consumen la web y la app móvil.

## Componentes

- **`BackEnd/`**
  - API Django REST con autenticación por token y permisos por rol.
  - Modelo relacional de 45 tablas en PostgreSQL con aislamiento por organización, y
    lecturas en una hypertable de TimescaleDB.
  - Consumidor MQTT que valida y guarda lecturas y genera alertas de advertencia y peligro.
  - Canal en vivo (WebSocket `ws/panel/`, Django Channels y Redis) y notificaciones push con Expo.
  - Reportes con cifras calculadas en el backend, texto de IA, PDF y programaciones.
  - Analítica: tableros con versiones y plantillas, tarjetas calculadas en vivo con caché, CSV,
    hallazgos con la IA local y envío por correo ([Analítica](../analitica/analitica.md)).
  - Nico AI: un agente por dispositivo (o por área u organización, con el ESP de Nico de cada
    área) que responde con sus lecturas y alertas, dice en qué datos se basa y genera reportes
    cuando se le piden ([Nico AI](../agente/nico-ai.md)).
- **`FrontEnd/`**
  - Web React: Panel (gráficas de temperatura, humedad y aire por periodo), Dispositivos
    (estado, batería, señal y «Calentando»), Detalle de dispositivo, Histórico (tabla del
    periodo, sin gráfica), Alertas (atender o descartar con nota obligatoria), Reportes, Analítica
    (tableros, editor, CSV, PNG, PDF y correo), Nico AI, Umbrales, Usuarios, Organización, Cargar firmware
    (solo ADMIN, ESP32 por USB), Mi perfil (con foto) y Notificaciones (campana con
    alertas y avisos de dispositivos, usuarios, reportes y Nico AI), con tema claro u oscuro y
    tamaños fluidos (`styles/fluido.css`). Caché por sesión con precarga desde el menú: un módulo
    abre con su esqueleto o, si ya tiene datos, al instante y sin animación de entrada. PWA y aviso
    de mantenimiento durante los despliegues.
  - Solicitud de acceso sin cuenta (`/solicitar-acceso`) que un administrador aprueba en
    `/solicitudes/<num>`.
  - Consolas aparte por host, solo superusuario: Nico AI (`nicoai.`) y administración (`admin.`).
  - Organizaciones, solo para el administrador de plataforma: alta, edición, suspensión, baja
    y primer administrador de cada empresa cliente.
- **`Mobile/`**
  - App Expo/React Native (Android): acceso con Nico y solicitud de cuenta, Inicio con el
    dispositivo en vivo (selector si hay varios), Detalle de variable, Alertas y su detalle,
    Histórico, Nico AI (por dispositivo, área u organización, con Conversaciones), Reportes
    (PDF, historial de envíos y tableros de Analítica), Notificaciones y Perfil (con foto).
  - Canal en vivo con la app abierta y push con la app cerrada (las de peligro suenan y
    vibran); opción para reducir animaciones; burbuja de Nico solo con motivo; aviso de
    mantenimiento y de versión nueva (obligatoria bajo `versionCodeMinimo`). Se instala con el
    APK de https://app.bynucleo.com (0.2.29, código 41).
- **`IoT/`**
  - Firmware MicroPython 1.29.0 para el ESP32-S3 con DHT22, CCS811, OLED, LED RGB, buzzer,
    medidor de batería y MQTT con TLS (dentro de WebSocket en producción); cola de lecturas sin
    conexión, baseline del CCS811 y la llave de Nico AI. Conexiones en
    [iot/conexiones.md](../iot/conexiones.md).
- **`Landing/`**
  - Página pública estática de https://info.bynucleo.com: presenta el producto, los planes y las
    preguntas frecuentes, con páginas de privacidad, soporte y descarga de la app, sin build ni
    dependencias externas.
- **`Mosquitto/`**
  - Configuración del broker, ACL por usuario, `preparar.sh` (certificados y usuarios de
    desarrollo) y `dispositivo.sh` (alta de un usuario por dispositivo).
- **`Database/`**
  - Scripts SQL de práctica: `Web-Mobile/` (21 tablas, en `nucleo_test`) e `IoT/`
    (hypertable `lectura`, en `nucleo_iot_test`), y `crear-roles.sh` (opcional) para usuarios de
    base de datos sin superusuario.
- **`Context/`**
  - Arquitectura, instalación, estructura y decisiones.
- **`Docs/`**
  - SRS, modelo relacional y documentos de planificación y análisis.
- **Docker Compose**
  - PostgreSQL 17 para Django, TimescaleDB para IoT, Redis para el canal en vivo y Mosquitto.

## Flujo de punta a punta

```mermaid
flowchart LR
    E["ESP32<br/>DHT22 · CCS811<br/>OLED · LED · buzzer"] -->|"1 · MQTT con TLS"| M["Mosquitto<br/>:8883"]
    M -->|"2 · recibe y valida"| B["Backend Django<br/>escuchar_mqtt"]
    B -->|guarda la lectura| T[("TimescaleDB<br/>lecturas")]
    B -->|"3 · fuera de umbral"| A[("PostgreSQL<br/>alerta")]
    B -->|correo a los responsables| G["Gmail SMTP"]
    B -->|"4 · evento"| R[("Redis")]
    R -->|WebSocket /ws/panel/| W["Web React"]
    R -->|WebSocket /ws/panel/| P["App Android"]
    B -->|push con la app cerrada| X["Expo · Firebase"] --> P
    W -->|"5 · API con token<br/>según rol y organización"| B
    P --> B
    classDef cliente fill:#1d4ed8,stroke:#93c5fd,color:#fff,stroke-width:2px
    classDef red fill:#6d28d9,stroke:#c4b5fd,color:#fff,stroke-width:2px
    classDef web fill:#15803d,stroke:#86efac,color:#fff,stroke-width:2px
    classDef backend fill:#c2410c,stroke:#fdba74,color:#fff,stroke-width:2px
    classDef datos fill:#a16207,stroke:#fde047,color:#fff,stroke-width:2px
    classDef iot fill:#0f766e,stroke:#5eead4,color:#fff,stroke-width:2px
    classDef externo fill:#a21caf,stroke:#f0abfc,color:#fff,stroke-width:2px
    classDef doc fill:#475569,stroke:#cbd5e1,color:#fff,stroke-width:2px
    class E,M iot
    class B backend
    class T,A,R datos
    class G,X externo
    class W web
    class P cliente
```

1. El ESP32 lee el DHT22 y el CCS811, muestra los datos en la pantalla OLED, enciende
   el LED RGB y el buzzer según los umbrales y publica las mediciones por MQTT con TLS.
2. El backend las recibe del broker, las valida y las guarda en TimescaleDB.
3. Si una lectura sale de los límites de advertencia o de peligro de su dispositivo,
   crea la alerta en PostgreSQL y avisa por correo a los responsables (supervisores del área,
   administradores y operador asignado).
4. El backend publica la alerta y los cambios de estado en Redis y llegan por WebSocket a
   la web y la app. Con la app cerrada, la alerta llega al teléfono por push (Expo y
   Firebase).
5. La web y la app móvil piden los datos al mismo backend con su token; cada
   persona ve solo lo que su rol y su organización permiten.

Hoy el flujo funciona de punta a punta, desde el ESP32 físico (`NC-0501`) hasta la web y la app;
los demás equipos de la demostración los publica `simular_dispositivos` con el mismo formato que
el firmware.

## Vista de despliegue local

```mermaid
flowchart LR
    U[Desarrollador / navegador / teléfono] -->|HTTP :5173| FE[Web React + Vite]
    U -->|Expo| MOB[App móvil Expo + React Native]
    FE -->|HTTP /api/v1 :8000| BE[Backend Django + DRF]
    MOB -->|HTTP /api/v1 :8000| BE
    BE -->|SQL :5432 interno| PG[(PostgreSQL 17<br/>nucleo_db)]
    IOT[ESP32 + sensores] -->|MQTT TLS :8883| MQ[Mosquitto]
    MQ -->|escuchar_mqtt| BE
    BE -->|configuración retenida| MQ
    BE -->|SQL :5432 interno<br/>lecturas| TS[(TimescaleDB<br/>nucleo_iot)]
    BE -->|correo| SMTP[Servicio de correo]
    BE -.->|redacción de reportes| IA[Servicio de IA]
    BE -->|eventos en vivo| RD[(Redis)]
    BE -->|push| EXPO[Expo Push]
    FE -.->|WebSocket /ws/panel/| BE
    MOB -.->|WebSocket /ws/panel/| BE
    DBA[Cliente / scripts] -->|SQL :55432 en 127.0.0.1| PG
    DBA -->|SQL :55433 en 127.0.0.1| TS

    subgraph Docker Compose
        PG
        TS
        RD
        MQ
    end
```

La web y la app móvil son dos clientes del mismo backend. Django utiliza
`nucleo_db` para los datos de negocio y `nucleo_iot` (TimescaleDB) para las lecturas,
separada de la base transaccional y sin llaves foráneas entre ambas; `nucleo_test` y
`nucleo_iot_test` son solo espacios locales de práctica.

## Flujos

1. **Lectura:** el nodo publica un JSON en `nucleo/devices/<codigo_mqtt>/measurements`.
   `escuchar_mqtt` lo valida, guarda cada lectura en TimescaleDB con su hora de
   medición y de recepción, y actualiza el dispositivo.
2. **Alerta:** cada lectura estabilizada se clasifica con el umbral activo de su
   dispositivo y variable. Si sale de los límites de advertencia o de peligro se crea, en
   una transacción de `nucleo_db`, la alerta (con una copia de la lectura) y una
   notificación por responsable; el correo sale a los supervisores del área, los
   administradores y el operador asignado.
3. **Consulta:** web y móvil piden lecturas, tendencias, alertas y reportes a la
   API REST con su token; cada respuesta se limita a la organización y al alcance
   del rol.
4. **Atención:** un administrador o supervisor atiende o descarta la alerta; queda
   registrado quién y cuándo.
5. **Configuración:** al cambiar el nombre, el intervalo o los umbrales de un dispositivo, la API
   la encola en Redis (`puente:salida`) y `escuchar_mqtt` la publica retenida en
   `nucleo/devices/<codigo>/config` (activo desde el 2026-11-26) para que el nodo la use también
   sin conexión; al reconectar la vuelve a publicar toda.
6. **En vivo:** cada alerta nueva o resuelta y cada cambio de estado de un dispositivo se
   publica en Redis al confirmarse la transacción; el consumidor WebSocket lo reenvía
   a las conexiones de la organización según el rol (operador: su dispositivo;
   supervisor y analista: su área). Si Redis falla, las alertas y lecturas siguen su curso.
7. **Sin conexión:** `marcar_sin_conexion` cambia el estado de los dispositivos
   que dejan de enviar lecturas.
8. **Reportes:** el backend calcula las cifras de un periodo (solo lecturas
   estabilizadas), la IA redacta el texto y se genera el PDF; las programaciones
   diarias, semanales o mensuales los envían por correo.

## Comunicación entre componentes

```text
Origen → Destino                                Protocolo                  Estado
├── Web → Backend                               HTTP/JSON con token        Activo
├── Mobile → Backend                            HTTP/JSON con token        Activo
├── Web / Mobile → Backend                      WebSocket /ws/panel/       Activo
├── Backend → Redis                             Capa de canales            Activo
├── Backend → Expo Push                         HTTPS                      Activo en producción; Firebase
├── Backend → PostgreSQL nucleo_db              SQL/psycopg 3              Activo; 45 tablas
├── ESP32 → Mosquitto                           MQTT sobre TLS             :8883 en local; en WebSocket por Cloudflare en producción
├── Mosquitto → Backend                         MQTT (escuchar_mqtt)       Activo
├── Backend → Mosquitto                         MQTT retenido (config)     Activo (MQTT_PUBLICAR_CONFIG)
├── Backend → correo                            SMTP                       Activo; consola en desarrollo
├── Backend → Ollama (Nico AI)                  HTTP local :11434          Activo; solo con la firma del ESP32
├── Backend → TimescaleDB nucleo_iot            SQL/psycopg 3              Activo; hypertable lectura
└── Herramientas locales → PostgreSQL/Timescale SQL :55432 y :55433        Activo; solo loopback
```

## Límites y decisiones abiertas

- Proveedor de un servicio de IA externo (hoy la redacción es local, con plantillas).
- Cuánto tiempo conservar las lecturas: hoy se guardan todas (`NUCLEO_LECTURAS_RETENCION_DIAS=0`;
  con un número, `retencion_lecturas`, que corre `deploy/instalar.sh`, pone la política que borra
  las más viejas) y los chunks de más de 30 días se comprimen.
- Validación en la placa del circuito de batería y de la microSD.

Las decisiones tomadas se registran en
`Context/decisiones-tecnicas/stack-tecnologico.md`.
