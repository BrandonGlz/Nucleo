# Contrato compartido de la API

## Propósito

La web (`FrontEnd/`) y la app móvil (`Mobile/`) son dos clientes del mismo
backend Django. Ningún cliente accede directamente a PostgreSQL, a TimescaleDB ni
al broker MQTT.

## Base

- Prefijo: `/api/v1/`.
- Desarrollo: `http://127.0.0.1:8000/api/v1`.
- Formato: JSON (solo se acepta `application/json`).
- La URL se configura por cliente, no se escribe dentro del código de negocio.

- **Web:** `VITE_API_BASE_URL`, por ejemplo `http://localhost:8000/api/v1`.
- **Móvil:** `EXPO_PUBLIC_API_BASE_URL`, por ejemplo `http://10.0.2.2:8000/api/v1`.

Las listas están paginadas: `{"count", "next", "previous", "results"}` con 50
elementos por página y el parámetro `?page=`; `?page_size=` pide hasta 1000 por página
(la web y la app piden 1000 y filtran en el dispositivo). Los nombres de campo son los del
modelo relacional, en español.

Las exportaciones (`…/exportar/`) son CSV en UTF-8 con BOM, generados al vuelo y auditados.
Un texto que empieza con `=`, `+`, `-`, `@`, tabulador o retorno de carro sale con un `'`
delante para que Excel o LibreOffice no lo tomen como fórmula.

## Autenticación

Las rutas, salvo `health`, `auth/login`, `auth/recuperar` y `auth/restablecer`, exigen una
sesión. La app la envía en el encabezado; la web, en una cookie HttpOnly, y al escribir (todo lo que no sea
GET, HEAD u OPTIONS) agrega el segundo encabezado o recibe 403:

```text
Authorization: Token <token>      App
X-Nucleo-Cliente: web             Web, junto con su cookie
```

```text
POST /auth/login/              {"correo", "password", "codigo"?, "token_expo"?, "plataforma"?}
                               → {"token", "usuario", "configurar_segundo_factor"}; intentos por
                               minuto por IP según la política de seguridad (10 al instalar). Con la verificación en dos pasos activa y sin
                               "codigo": 401 {"detail", "requiere_codigo": true}. La app móvil
                               envía token_expo y plataforma (ANDROID o IOS) juntos para
                               registrar su teléfono
POST /auth/recuperar/          {"correo"}; siempre 204. Si la cuenta existe y está activa, manda
                               el enlace {NUCLEO_URL_WEB}/restablecer/<uid>.<token> (1 h, un solo
                               uso); máximo 5 por hora por IP
POST /auth/restablecer/        {"uid", "token", "password"}; 204 y cierra todas las sesiones
GET  /auth/2fa/                {"activo", "obligatorio", "codigos_restantes"}
POST /auth/2fa/configurar/     → {"secreto", "uri", "qr_svg"} (aún sin activar)
POST /auth/2fa/activar/        {"codigo"} → {"codigos_recuperacion": [10]} (solo se ven aquí)
POST /auth/2fa/desactivar/     {"password", "codigo"}; 403 si el rol la tiene obligatoria
POST /auth/2fa/codigos/        {"codigo"} → códigos de recuperación nuevos
POST /auth/logout/             {"token_expo"?}; cierra solo la sesión actual y elimina ese teléfono
POST /auth/telefono/           {"token_expo", "plataforma"}; activa los push en ese teléfono sin
                                cerrar sesión; queda ligado a la sesión que lo registró y se
                                borra al cerrarla (logout, consola o caducidad)
                               volver a entrar (interruptor del perfil de la app)
DELETE /auth/telefono/         {"token_expo"}; los desactiva
GET  /auth/yo/                 Usuario autenticado
POST /auth/foto/               multipart {"foto"}: JPEG, PNG o WebP (se valida el contenido con
                               Pillow, no la extensión), ≤ 5 MB y ≤ 40 Mpx; se recorta al centro
                               a 256×256 y se guarda en WebP con nombre aleatorio (la anterior se
                               borra) → usuario actualizado. 400 {"foto": [...]} si no sirve
DELETE /auth/foto/             Quita la foto propia → usuario actualizado (foto_url null)
GET  /fotos/{nombre}.webp      La imagen (image/webp, caché privada larga); cualquier sesión
                               válida (cookie o token), 404 si el nombre no es de un usuario
POST /auth/cambiar-password/   {"password_actual", "password_nueva"}; cierra todas sus sesiones
GET  /auth/sesiones/           Sus sesiones abiertas (cliente, agente, IP, creada, último uso;
                               `actual` = la de esta petición)
DELETE /auth/sesiones/{num}/   Cierra otra de sus sesiones (la actual: 400, usar logout)
```

La **foto de perfil** solo la cambia su dueño (la ruta no recibe usuario). El usuario (de
`/auth/yo/`, el login, `/usuarios/` y `/consola/usuarios/`; también `usuario` de
`/consola/sesiones/`) trae `foto_url`: ruta relativa al dominio de la API
(`/api/v1/fotos/<32 hex>.webp`) o `null`; los clientes la resuelven contra su URL de la API y
muestran las iniciales si no hay o no carga. El nombre cambia en cada subida.

Cada inicio de sesión abre una **sesión** propia (tabla `sesion`: navegador o teléfono, IP,
creación y último uso; solo se guarda el SHA-256 de la clave). La web la recibe en una cookie
HttpOnly y la app en `token`. Caduca tras los días sin uso de la política de seguridad (7 al
instalar); cada petición la renueva (como máximo una vez por minuto). Cerrar sesión cierra solo
esa; cambiar o restablecer la contraseña y la baja de la cuenta cierran todas. Desde la consola
de administración se ven y se cierran una por una. Con una sesión caducada o cerrada la API
responde 401 y basta iniciar sesión de nuevo. CORS aplica al navegador; una app nativa debe respetar
autenticación y `ALLOWED_HOSTS`.

Si el rol está entre los que la política de seguridad obliga a usar la verificación en dos pasos y la cuenta aún no configura la verificación en dos
pasos, todo lo que no sea `/auth/` responde 403 con `"segundo_factor_pendiente": true`; la web
lleva a Mi perfil y la app pide configurarla en la web.

### Solicitud de acceso

Una persona sin cuenta pide entrar a su organización y área desde la pantalla de acceso de la web
(`/solicitar-acceso`) o de la app, con el enlace «Solicita una cuenta». Nico avisa por correo a los ADMIN de esa
organización (si no tiene, a los administradores de plataforma) con el enlace a
`/solicitudes/<num>` de la web, y al aprobarla crea la cuenta con contraseña temporal.

```text
GET  /auth/solicitar-acceso/          Sin sesión: organizaciones activas con sus áreas
                                      [{num, nombre, areas: [{num, nombre}]}]
POST /auth/solicitar-acceso/          Sin sesión: {"organizacion", "area", "nombre",
                                      "primer_apellido", "segundo_apellido"?, "correo",
                                      "sitio"?} → 204 siempre que los datos sean válidos, exista o
                                      no la cuenta (no revela correos). No guarda nada si "sitio"
                                      (campo trampa para bots) trae valor, si el correo ya tiene
                                      cuenta o si ya hay una solicitud pendiente con él; 400 por
                                      campo; 429 tras 5 por hora por IP
GET  /solicitudes-acceso/{num}/       ADMIN de esa organización o ADMINPLAT: {num, estado
                                      (PENDIENTE|APROBADA|RECHAZADA), nombre, apellidos, correo,
                                      fecha_solicitud, organizacion {num, nombre}, area, areas,
                                      roles [{codigo, nombre}], correo_registrado, atendida_por,
                                      fecha_atencion}; 404 si es de otra organización
POST /solicitudes-acceso/{num}/aprobar/   {"area", "rol" (OPER|ANALISTA|SUPER|ADMIN), "nombre",
                                      "primer_apellido", "segundo_apellido"?} → crea la cuenta
                                      con contraseña temporal de 12 caracteres (cambio obligatorio
                                      al entrar), manda la bienvenida y avisa en la campana
                                      (USUARIO); responde lo mismo que el GET + "correo_enviado".
                                      400 si ya no está pendiente o el correo ya tiene cuenta
POST /solicitudes-acceso/{num}/rechazar/  Marca RECHAZADA y Nico se lo informa por correo
```

### Tokens de API (integraciones)

Otros sistemas de la organización leen con `Authorization: ApiKey nuc_<prefijo>_<secreto>`
(creado en **Integraciones**; se muestra una sola vez). Actúa como ANALISTA de toda la
organización y solo con GET en `/dispositivos/`, `/sensores/`, `/lecturas/` (y `exportar/`) y
`/alertas/` (y `exportar/`); lo demás responde 401 o 403.

## Roles y alcance de los datos

Cada respuesta contiene solo datos de la organización del usuario (no inicia sesión una
cuenta cuya organización esté suspendida o dada de baja). Además:

- **ADMINPLAT:** no pertenece a ninguna organización; solo gestiona organizaciones y su
  primer administrador, y recibe 403 en el resto de las rutas.
- **ADMIN:** toda su organización.
- **SUPER y ANALISTA:** su área, si tienen una asignada.
- **OPER:** únicamente los dispositivos en los que está como **encargado**.

Un recurso fuera del alcance responde 404; una acción no permitida para el rol
responde 403.

## Endpoints

```text
Salud, catálogos y documentación
├── GET  /health/                           Público
├── GET  /catalogos/                        Roles, estados y variables ambientales
├── GET  /esquema/                          Esquema OpenAPI 3 (YAML; JSON con Accept
│                                           application/vnd.oai.openapi+json); con sesión o ApiKey
└── GET  /docs/                             Swagger UI del esquema, servido sin CDN; con sesión

Organizaciones y usuarios
├── /organizaciones/                        Todos: la organización propia; PATCH: ADMIN
│                                           (sin cambiar estado). ADMINPLAT: todas, alta (POST),
│                                           y estado ACTIVA, SUSPENDIDA o BAJA (PATCH)
│                                           Trae logo_url y color_reporte (#RRGGBB o null).
├── POST /organizaciones/{num}/logo/        Solo ADMIN de esa organización; multipart {"logo"}:
│                                           PNG, JPEG o WebP de hasta 2 MB (Pillow); se guarda
│                                           como PNG de hasta 600×200 sin recortar → organización
│                                           con logo_url. 400 {"logo": [...]} si no sirve
├── DELETE /organizaciones/{num}/logo/      Quita el logo → organización (logo_url null)
├── GET  /logos/{nombre}.png                El logo (image/png, caché privada larga); cualquier
│                                           sesión válida, 404 si no pertenece a una organización
├── POST /organizaciones/{num}/primer-administrador/
│                                           Solo ADMINPLAT; crea el primer ADMIN; 409 si ya existe
├── /areas/                                 Lectura: todos; alta y baja: ADMIN; PATCH: ADMIN, y el
│                                           SUPER solo "puente_nico" de sus áreas. Trae
│                                           puente_nico (num del ESP de Nico del área, con
│                                           puente_ia, de la misma organización; null = sin
│                                           asignar), puente_nico_nombre, puente_nico_estado,
│                                           supervisor_nombre, dispositivos_count y usuarios_count
│                                           (solo lectura), tipo (num del tipo de área, null = sin
│                                           tipo; lo asigna el ADMIN; un tipo archivado → 400) y,
│                                           de solo lectura, tipo_area_nombre y tipo_area_global.
│                                           PATCH acepta aplicar_personalizados (bool, solo ADMIN):
│                                           también reemplaza los umbrales personalizados. La
│                                           respuesta del PATCH trae herencia = {dispositivos,
│                                           umbrales, personalizados} con lo que cambió y lo que se
│                                           conservó. Un SUPER solo cambia puente_nico (lo demás 403)
├── POST /areas/{num}/asignar-dispositivos/  Solo ADMIN de la organización: {dispositivos: [nums]}
│                                           mueve varios dispositivos a esa área de una vez. Rechaza
│                                           con 400 {dispositivos: [...]} si la lista está vacía, no
│                                           son números o hay equipos de otra organización; 404 si
│                                           el área no es de la organización. Al mover, quita los
│                                           encargados que no pertenecen al área destino, recalcula
│                                           los umbrales heredados con el tipo del área y publica su
│                                           configuración. → 200 {area, dispositivos: [Dispositivo
│                                           serializado]}.
├── GET  /areas/{num}/alcance-tipo/?tipo={num}
│                                           ADMIN: cuántos dispositivos y umbrales cambiarían si el
│                                           área toma ese tipo, y cuántos umbrales personalizados
│                                           se conservan → {tipo, tipo_area_nombre, areas,
│                                           dispositivos, umbrales, personalizados}. Solo cuenta:
│                                           no escribe nada
├── /tipos-area/                            Tipos de área con sus rangos por variable. Lectura:
│                                           ADMIN, SUPER, ANALISTA y OPER (los globales de Núcleo
│                                           y los propios de su organización); alta: ADMIN; PATCH y
│                                           DELETE (archiva): ADMIN y solo de su organización. Item:
│                                           {num, organizacion (null = global), organizacion_nombre,
│                                           global, nombre, descripcion, activo, rangos [{num,
│                                           variable, peligro_min, advertencia_min, advertencia_max,
│                                           peligro_max}], areas_count, dispositivos_count}. Por
│                                           omisión incluye activos y archivados; ?activos=1 solo los
│                                           activos. Un global es de solo lectura: PATCH y DELETE
│                                           responden 403
├── POST /tipos-area/                       ADMIN: {nombre, descripcion?, activo?, rangos?: [{variable,
│                                           peligro_min, advertencia_min, advertencia_max,
│                                           peligro_max}]} → tipo propio. El nombre es único dentro
│                                           de la organización (se permite el mismo nombre que un
│                                           global, para duplicarlo). Los límites cumplen
│                                           peligro_min ≤ advertencia_min < advertencia_max ≤
│                                           peligro_max y quedan dentro de rango_min/rango_max de la
│                                           variable (400 por campo)
├── GET  /tipos-area/{num}/                 Lectura: todos; el mismo item con sus rangos y conteos
├── PATCH /tipos-area/{num}/                ADMIN: {nombre?, descripcion?, activo?, rangos?}. Si vienen
│                                           rangos se reemplazan completos y el cambio se hereda en
│                                           los umbrales no personalizados de las áreas con ese tipo
├── DELETE /tipos-area/{num}/               ADMIN: archiva el tipo (activo=false); 204. Las áreas
│                                           que lo tienen lo conservan; se restaura con PATCH
│                                           {"activo": true}
├── POST /tipos-area/{num}/duplicar/        ADMIN: {nombre?} copia un global (o un tipo propio) como
│                                           tipo propio con sus mismos rangos. Sin nombre usa el
│                                           mismo; 400 si ya existe uno propio con ese nombre
├── GET  /tipos-area/{num}/alcance/         ADMIN y SUPER: cuántos dispositivos, umbrales y
│                                           personalizados resultarían con los rangos actuales del tipo
├── POST /tipos-area/{num}/alcance/         ADMIN y SUPER: {rangos?: [...]} la misma cuenta con
│                                           rangos en borrador (sin guardar), para avisar antes de
│                                           aplicar; no escribe nada
└── /usuarios/                              ADMIN y SUPER; la baja marca la cuenta Inactiva;
                                            el rol ADMINPLAT no se asigna desde aquí; POST exige
                                            password; acceso_agente permite el agente a un OPER
    └── POST /usuarios/lote/                Solo ADMIN: {accion, usuarios: [nums] (1–200), area?} con
                                            accion activar, desactivar o cambiar_area (exige area:
                                            num, o null = todas las áreas). Una sola transacción con
                                            las reglas y efectos del PATCH individual (cierre de
                                            sesiones y teléfonos, avisos y bitácora). Las cuentas que
                                            no se pueden cambiar (la propia al desactivar, las que ya
                                            están así, un SUPER u OPER sin área) se omiten con su
                                            motivo → 200 {accion, hechos: [nums], omitidos: [{num,
                                            nombre, motivo}], usuarios: [usuario serializado]}. 400
                                            {usuarios: [...]} si la lista no es válida o alguna
                                            cuenta no es de la organización (no se cambia ninguna)

Dispositivos
├── /dispositivos/                          Alta y baja: ADMIN; PATCH del nombre: solo ADMIN;
│                                           PATCH del intervalo: ADMIN y SUPER;
│                                           PATCH del área: solo ADMIN (al mover de área se quitan los
│                                           encargados que no son del área destino); un SUPER que
│                                           intenta cambiar el área recibe 403;
│                                           PATCH de encargados: ADMIN y SUPER de sus áreas
│                                           (lista de nums; los usuarios deben ser OPER o SUPER
│                                           activos de la misma organización y del área del
│                                           dispositivo; [] los quita). Se conserva compatibilidad:
│                                           PATCH operador (num|null) equivale a encargados [num]
│                                           o [];
│                                           estados LINEA, CALENT, SINCONEX, BATBAJA, MANT, BAJA;
│                                           Item: {num, area, estado_dispositivo, encargados:
│                                           [{num, nombre, foto_url, rol}], operador (num del
│                                           primer encargado|null), operador_nombre, operador_foto
│                                           (compatibilidad: siempre el primero), registrado_por,
│                                           nombre, codigo_mqtt, intervalo_muestreo_seg,
│                                           nivel_bateria, voltaje_bateria, intervalo_reportado_seg,
│                                           configuracion_pendiente, puente_ia, ultima_conexion,
│                                           ultimo_arranque, fecha_alta, version_firmware,
│                                           version_reportada_en, version_firmware_publicada y
│                                           sensores}. Solo lectura: puente_ia (lo marca la consola
│                                           al flashear el ESP de Nico), operador, operador_nombre,
│                                           operador_foto, encargados, version_firmware y
│                                           version_reportada_en (las informa el ESP en
│                                           /puente/firmware/) y version_firmware_publicada (null si
│                                           no hay ninguna); voltaje_bateria e intervalo_reportado_seg
│                                           (del mensaje del ESP, firmware 1.1.5+) y
│                                           configuracion_pendiente (el ESP mide con otro intervalo:
│                                           su configuración se le reenvía sola). Los encargados
│                                           reciben alertas, correo, push y avisos, y ven el
│                                           dispositivo en su alcance;
│                                           PATCH del estado_dispositivo a MANT (mantenimiento) o
│                                           SINCONEX (reactivar): solo ADMIN (lo usa el menú «…» de
│                                           Dispositivos); DELETE lo deja en BAJA
├── Carga de firmware por USB (página «Cargar firmware» de la web, solo ADMIN; los demás roles y el
│   administrador de plataforma reciben 403; la consola tiene las suyas en /consola/flasheo/):
│   ├── GET /dispositivos/flasheo/                    {version, micropython: [{chip, archivo,
│   │                                                 direccion, tamano}], archivos, puente_ia}
│   ├── GET /dispositivos/flasheo/micropython/{chip}/ Imagen binaria de MicroPython (ESP32 o ESP32-S3;
│   │                                                 404 con otro chip)
│   ├── GET /dispositivos/flasheo/archivos/           {version, archivos: [{ruta, contenido (base64)}]},
│   │                                                 sin secrets.py (imágenes y código son comunes)
│   └── POST /dispositivos/flasheo/configuracion/     {dispositivo, redes: [{ssid, password}] (1–5),
│                                                     puente} → {codigo_mqtt, secrets, aviso}. Crea una
│                                                     contraseña MQTT nueva, la da de alta en Mosquitto
│                                                     y queda en la auditoría de la organización. Solo
│                                                     dispositivos de su organización: uno ajeno o
│                                                     inexistente es 404; uno de baja, 400
├── POST /dispositivos/lote/                Solo ADMIN, en una sola transacción y hasta 200 equipos
│                                           con las reglas y efectos del PATCH individual:
│                                           {accion: "mover_area", dispositivos: [nums], area: num}
│                                           quita a los encargados que no son del área nueva, suelta el
│                                           ESP de Nico del área anterior y aplica los umbrales del
│                                           tipo de área;
│                                           {accion: "encargados", dispositivos, encargados: [nums],
│                                           modo: agregar (por omisión)|reemplazar}: cada encargado
│                                           debe ser válido para todos los equipos elegidos.
│                                           Los que ya estaban así se omiten con su motivo → 200
│                                           {accion, hechos: [nums], omitidos: [{num, nombre,
│                                           motivo}], dispositivos: [Dispositivo serializado]}. 400 por
│                                           campo si algo no es válido o hay equipos, áreas o personas
│                                           de otra organización (no se cambia ninguno)
├── GET /dispositivos/{num}/ultimas-lecturas/    Última lectura de cada variable
├── GET /dispositivos/ultimas-lecturas/     Última lectura estabilizada de cada variable de todos
│                                           los equipos del alcance, en una sola consulta (para el
│                                           Panel y Dispositivos; solo los últimos 7 días); cada
│                                           fila trae dispositivo; ?dispositivo=<num> limita a uno
│                                           y un equipo ajeno devuelve una lista vacía
└── /sensores/                              Escritura: ADMIN y SUPER; filtro ?dispositivo=;
                                            acondicionamiento del CCS811 con inicio_acondicionamiento y
                                            fecha_acondicionamiento (≥ 48 h, sin fechas futuras);
                                            fecha_puesta_servicio (sin fechas futuras: reinicia la
                                            cuenta de las 20 000 h del cambio preventivo) y, de solo
                                            lectura, horas_servicio y horas_vida_util

Umbrales
├── /umbrales/                              Escritura: ADMIN y SUPER; filtro ?dispositivo=;
│                                           peligro_min ≤ advertencia_min < advertencia_max ≤ peligro_max.
│                                           Trae personalizado (bool: true si se ajustó a mano y ya no
│                                           sigue al tipo de área), tipo_area (num|null),
│                                           tipo_area_nombre y puede_volver (bool) de solo lectura.
│                                           Un PATCH de los límites marca el umbral como personalizado;
│                                           el tipo de área solo completa los que no lo están
└── POST /umbrales/{num}/volver-al-tipo/    ADMIN y SUPER: devuelve ese umbral a los rangos del tipo
                                            del área de su dispositivo y lo marca no personalizado →
                                            umbral actualizado; 400 si el área no tiene tipo o el
                                            tipo no define rangos para esa variable

Mediciones
├── GET /lecturas/                          Filtros: dispositivo, sensor, variable, desde, hasta,
│                                           estabilizada (true|false). Orden estable: fecha_hora
│                                           descendente, luego sensor_num y variable_codigo. Las
│                                           páginas (page, page_size) nunca parten un momento:
│                                           todas las filas de una misma fecha_hora salen en la
│                                           misma página, así que una página puede traer unas
│                                           filas más o menos que page_size; count es el total de
│                                           filas, cada fila sale en una sola página y next (si
│                                           quedan más antiguas) apunta a la página donde empieza
│                                           el siguiente momento
├── GET /lecturas/exportar/                 CSV con los mismos filtros; sin fechas, últimos 7 días;
│                                           máximo NUCLEO_EXPORTAR_MAX_FILAS; queda en la auditoría;
│                                           de la más antigua a la más reciente, mismo desempate
└── GET /lecturas/serie/                    Tendencia: dispositivo y variable obligatorios,
                                            intervalo=minuto|hora|dia; sin fechas, últimas 24 h;
                                            solo lecturas estabilizadas

Alertas
├── GET /alertas/                           Filtros: estado, nivel, dispositivo, variable, desde, hasta;
│                                           incluye la lectura que la disparó y los 4 límites;
│                                           al resolverse, atendida_por(_nombre), fecha_atencion
│                                           y observaciones (qué se hizo o por qué se descartó);
│                                           `leida` es por persona (web y app comparten la marca)
├── POST /alertas/marcar-leidas/            {"alertas": [nums]} o sin cuerpo (todas las del alcance);
│                                           respeta el alcance del rol; las ajenas se ignoran; idempotente;
│                                           → {"marcadas": n}; avisa en vivo `alerta.leida` a esa persona
├── POST /alertas/{num}/atender/            {"observaciones"} obligatorio (qué se hizo, 5-500
│                                           caracteres sin espacios sobrantes); ADMIN y SUPER;
│                                           400 si falta o es corto, 409 si ya no está pendiente
├── POST /alertas/{num}/descartar/          {"observaciones"} obligatorio (por qué se descarta,
│                                           mismas reglas); ADMIN y SUPER
├── GET /alertas/exportar/                  CSV con los mismos filtros; queda en la auditoría
└── GET /notificaciones/                    Notificaciones del propio usuario

Avisos (campana: dispositivos, usuarios, reportes y Nico AI; cada usuario solo los suyos)
├── GET /avisos/                            Paginado; filtros tipo (DISPOSITIVO, USUARIO, REPORTE,
│                                           NICO) y no_leidos=1. Item: {num, tipo, nivel (INFO,
│                                           ADVERTENCIA, PELIGRO), titulo, detalle, ruta (ruta de
│                                           la web, p. ej. /dispositivos/12), fecha_hora, leido}
├── GET /avisos/conteo/                     {"no_leidos": n}
└── POST /avisos/marcar-leidos/             {"nums": [..]} → {"marcados": n}; sin nums o con la
                                            lista vacía marca todos los sin leer

Seguridad
├── GET /auditoria/                         ADMIN (su organización) y ADMINPLAT (todo); filtros
│                                           accion, recurso, usuario, desde, hasta; paginado
├── /integraciones/tokens/                  ADMIN; POST {"nombre", "fecha_expiracion"?} → incluye
│                                           "clave" una sola vez; DELETE revoca
├── /integraciones/webhooks/                ADMIN; {"nombre", "url" (https), "eventos", "activo"};
│                                           POST → incluye "secreto" una sola vez
└── POST /integraciones/webhooks/{num}/probar/   Envía un evento "prueba" → {"exito", "estado"}

ESP32 (clave X-Puente-Clave, sin sesión)
├── GET /puente/tomar/?dispositivo=         Respaldo HTTPS del latido de Nico AI
├── GET /puente/firmware/?dispositivo=&version=
│                                           Manifiesto firmado de la versión publicada; 204 si
│                                           ya la tiene o no está en NUCLEO_FIRMWARE_DISPOSITIVOS;
│                                           guarda la versión que informa en el dispositivo
└── GET /puente/firmware/archivo/?dispositivo=&version=&ruta=
                                            Un archivo de esa versión

Formatos de reporte (ADMIN, SUPER y ANALISTA leen; ADMIN y SUPER escriben)
├── GET /formatos-reporte/                  Plantillas + formatos activos de la organización;
│                                           ?archivados=1 incluye los archivados. Cada uno trae
│                                           num, nombre, plantilla, predeterminado, activo,
│                                           es_plantilla, version, conf, creado_por_nombre y
│                                           areas_predeterminado
├── POST /formatos-reporte/                 {"nombre", "conf"} → formato con versión 1
├── GET /formatos-reporte/{num}/            Detalle del formato y su versión actual
├── PATCH /formatos-reporte/{num}/          {"nombre"?, "conf"?}; si viene conf crea una versión
│                                           nueva; las plantillas no se editan (403)
├── DELETE /formatos-reporte/{num}/         Archiva (activo=false), quita el predeterminado y las
│                                           áreas que lo tenían como suyo
├── POST /formatos-reporte/{num}/duplicar/  {"nombre"?} → copia en la organización con versión 1;
│                                           por omisión «Copia de X», luego «Copia de X (2)»
├── POST /formatos-reporte/{num}/predeterminado/
│                                           Predeterminado de la organización (no plantillas)
├── POST /formatos-reporte/{num}/areas/     {"areas": [num de área]} → predeterminado de esas áreas
└── GET /formatos-reporte/{num}/versiones/  [{numero, fecha, creada_por_nombre}]
                                            En conf, hoja.adjuntar_csv (bool, por omisión false)
                                            adjunta el CSV de lecturas al correo del reporte

Analítica (ADMIN, SUPER y ANALISTA leen; ADMIN y SUPER escriben)
├── GET /tableros-analitica/                Plantillas + tableros activos de la organización;
│                                           ?archivados=1 incluye los archivados. Cada uno trae
│                                           num, nombre, descripcion, plantilla, predeterminado,
│                                           activo, es_plantilla, version, conf, creado_por_nombre
│                                           y fecha_creacion
├── POST /tableros-analitica/               {"nombre"?, "descripcion"?, "conf"?, "desde"?} →
│                                           tablero con versión 1. Sin conf usa una página vacía;
│                                           con desde copia la versión actual de ese tablero o
│                                           plantilla; sin nombre usa «Copia de X» y «(2)», «(3)»…
│                                           si ya existe
├── GET /tableros-analitica/{num}/          Detalle y conf de su versión actual
├── PATCH /tableros-analitica/{num}/        {"nombre"?, "descripcion"?, "conf"?}; si viene conf crea
│                                           una versión nueva; las plantillas no se editan (403)
├── DELETE /tableros-analitica/{num}/       Archiva (activo=false) y quita el predeterminado
├── POST /tableros-analitica/{num}/predeterminar/
│                                           Predeterminado de la organización (no plantillas)
├── POST /tableros-analitica/{num}/restaurar/
│                                           {"numero"} → crea una versión nueva igual a esa
├── POST /tableros-analitica/{num}/restaurar-archivo/
│                                           Devuelve a la lista un tablero archivado (400 si su
│                                           nombre choca con uno activo)
├── GET /tableros-analitica/destinatarios/  Usuarios activos de la organización a su
│                                           alcance [{num, nombre, primer_apellido, correo}]
├── POST /tableros-analitica/{num}/enviar/  multipart: destinatarios (JSON [num] o repetidos),
│                                           asunto?, filtros? (JSON) y paginas (1–8 PNG ≤ 5 MB).
│                                           Valida alcance y destinatarios activos de la organización,
│                                           manda el correo con la plantilla de Núcleo y registra el
│                                           intento; devuelve {envio, correos}. ADMIN, SUPER y ANALISTA
├── GET /tableros-analitica/{num}/envios/   Últimos 10 envíos [{num, fecha, origen,
│                                           enviado_por_nombre, destinatarios, filtros, resultado,
│                                           resultado_texto, error, paginas}]
└── GET /tableros-analitica/{num}/versiones/
                                            [{numero, fecha, creada_por_nombre}]
                                            En conf: esquema 2, filtros {periodo}, lienzo? y
                                            paginas [{id, nombre, tarjetas [{id, tipo, x, y, w, h,
                                            titulo, opciones, meta?, colores?, apariencia?}]}] en
                                            una rejilla 24 × 12. x, y, w y h van en celdas enteras
                                            o medias (2.5): la cuadrícula «fina» mueve de media en
                                            media celda; dos tarjetas no pueden encimarse.
                                            La variable va en las opciones de cada tarjeta:
                                            «todas» solo donde suma o promedia variables; en el
                                            resto es obligatoria (TEMP, HUM o AIRE).
                                            colores {borde?, fondo?, texto?} con claves de la
                                            paleta (verde, azul, turquesa, naranja, ambar, rojo,
                                            rosa, morado, grafito); sin color, la variable decide.
                                            apariencia {borde normal|sin|fino|grueso, esquinas
                                            suaves|rectas|redondas, sombra suave|sin|marcada,
                                            titulo visible|oculto, letra_titulo normal|chica|grande,
                                            alinear izquierda|centro}. lienzo {formato auto|16:9|
                                            4:3|a4|cuadrado, fondo blanco|cuadricula|puntos|renglones,
                                            cuadro normal|fina|amplia, separacion normal|compacta|
                                            amplia, color?}. El primer valor de cada lista es el de
                                            por omisión y no se guarda

Consultas en vivo de Analítica (ADMIN, SUPER y ANALISTA)
├── POST /analitica/consulta/               {"tarjetas": [máx. 12], "filtros": {...}, "cruzado": {...}|null,
│                                           "sin_cache"?} → {generado, periodo {inicio, fin},
│                                           previo {inicio, fin}, intervalo (15m|1h|1d|1sem),
│                                           tarjetas: {id: datos|{error}}}
│                                           Los filtros: periodo hoy|24h|7d|30d|mes|mes_anterior|90d|
│                                           personalizado; desde y hasta (ISO o AAAA-MM-DD; el «hasta»
│                                           sin hora incluye el día, fin exclusivo) hasta 366 días;
│                                           areas [num] y dispositivos [num] visibles. Un área o
│                                           dispositivo ajeno responde 403. Caché 60 s por usuario y
│                                           consulta; sin_cache=true la omite y recalcula.
│                                           variable ""|TEMP|HUM|AIRE se acepta por compatibilidad con
│                                           versiones viejas, pero la web ya no la manda: cada tarjeta
│                                           elige la suya. cruzado {dimension: area|dispositivo|variable|
│                                           nivel|estado, valor, origen?}; el origen es el id de la
│                                           tarjeta que no se filtra. Un error de una tarjeta no tumba
│                                           las demás.
├── POST /analitica/consulta/csv/           {"tarjeta": {...}, "filtros": {...}, "cruzado"?} → CSV de
│                                           esa tarjeta, con BOM y fórmulas neutralizadas; el archivo
│                                           se llama analitica_<título>_<AAAAMMDD>_<AAAAMMDD>.csv.
│                                           La tarjeta de hallazgos no tiene CSV (400).
└── POST /analitica/hallazgos/              {"tarjetas": [máx. 12], "filtros": {...}, "cruzado"?} →
                                            {hallazgos: [3–5 textos ≤140], origen: "ia"|"local",
                                            generado}; usa la IA local (mismo modelo y num_ctx que Nico,
                                            sin ESP) y cae a reglas locales si falla o tarda >60 s.
                                            Caché 10 min; no se guarda en la base.

### Tipos de área y herencia de umbrales

Un **tipo de área** agrupa rangos razonables por variable (TEMP, HUM y AIRE) para las áreas
de una organización. El catálogo global de Núcleo tiene `organizacion` nula y es de solo
lectura; cada organización puede crear los suyos (ADMIN) o duplicar un global para ajustarlo.

Modelos y campos nuevos (mismo estilo que el resto: `db_table`, `db_column`, `num` y
restricciones con nombre):

```text
tipo_area       num, organizacion_num (opcional, PROTECT; NULL = global de Núcleo),
                nombre (≤ 60), descripcion (≤ 200, opcional), activo (def. TRUE)
                UNIQUE PARCIAL (organizacion_num, nombre) WHERE organizacion_num IS NOT NULL
                UNIQUE PARCIAL (nombre) WHERE organizacion_num IS NULL
rango_tipo_area num, tipo_area_num (CASCADE), variable_codigo, peligro_min, advertencia_min,
                advertencia_max, peligro_max
                UNIQUE (tipo_area_num, variable_codigo)
                CHECK peligro_min ≤ advertencia_min < advertencia_max ≤ peligro_max
                (la API además exige que queden dentro de variable_ambiental.rango_min/rango_max)
area            + tipo_area_num (opcional, SET NULL)
umbral          + personalizado (def. TRUE; FALSE = lo mantiene el tipo de área)
```

**Herencia, con una sola función** (`apps/umbrales/herencia.py`): los umbrales
`personalizado = false` de los dispositivos de un área toman los rangos de su tipo; se crean
los que falten. Se dispara al asignar o cambiar el tipo de un área, al editar los rangos de un
tipo, al mover un dispositivo de área y al dar de alta un dispositivo. Un umbral con
`personalizado = true` no se sobrescribe salvo que el ADMIN marque «Aplicar también a los M
personalizados» al asignar el tipo (`aplicar_personalizados`); uno por uno,
`POST /umbrales/{num}/volver-al-tipo/` lo vuelve a los del tipo. Cada cambio publica la configuración afectada por el mismo camino de siempre
(`publicar_configuracion` → cola `puente:salida`) y queda en la auditoría; `GET /areas/{num}/alcance-tipo/` cuenta lo
que cambiaría y el PATCH del área devuelve `herencia` con lo que cambió.

La migración que agrega `personalizado` deja **todos los umbrales existentes** en
`personalizado = true` y las áreas sin tipo: nada cambia en producción hasta que un ADMIN
asigne un tipo. El catálogo global se carga en una migración de datos con estos valores
(advertencia mín–máx / peligro mín–máx):

| Tipo | Temperatura °C | Humedad %HR | Aire ppm | Descripción |
|---|---|---|---|---|
| Escuela | 20–26 / 18–28 | 35–60 / 30–65 | 900/1000 | Aulas y espacios escolares. |
| Guardería | 21–25 / 20–27 | 40–55 / 35–60 | 800/1000 | Estancias infantiles. |
| Oficina | 20–26 / 18–28 | 35–60 / 30–65 | 900/1000 | Espacios de trabajo administrativo. |
| Laboratorio | 18–24 / 16–26 | 38–57 / 35–60 | 900/1000 | Laboratorios y salas limpias. |
| Servidores | 18–27 / 15–32 | 30–60 / 20–70 | 1000/1500 | Salas de servidores. |
| Cuarto frío | 2–8 / 0–10 | 50–70 / 40–80 | 1000/1500 | Cámaras y cuartos refrigerados. |
| Producción de moldeo | 18–28 / 16–32 | 40–60 / 30–70 | 1000/1500 | Naves y líneas de producción de moldeo. |

La migración de datos `umbrales/0004_catalogo_tipos_area_globales.py` actualiza el catálogo:
«Aula o guardería» pasa sus áreas a «Escuela» y se borra; «Producción» se renombra a
«Producción de moldeo»; «Consultorio» y «Almacén» se copian como tipo propio en cada organización
que tenía áreas con ellos (si la organización ya tenía un tipo propio con ese nombre y otros
rangos, la copia se llama «Consultorio (Núcleo)» / «Almacén (Núcleo)» para no pisarlo) y se
borran los globales. Los umbrales no personalizados se recalculan
con los rangos del nuevo tipo; los personalizados no se tocan. El aire se expresa como
advertencia/peligro ppm (los mínimos son 0/0). El reverso devuelve las áreas de «Escuela» y «Guardería» a «Aula
o guardería», conserva «Servidores» si alguna área lo usa y solo borra las copias propias
idénticas al global.

Los roles ADMIN, SUPER, ANALISTA y OPER leen los tipos; solo el ADMIN crea, edita, archiva,
duplica y asigna tipos, y el alcance es siempre su organización (los globales se ven, no se
editan). La app móvil solo lee: muestra el tipo y la descripción del área y, en cada umbral,
«Del tipo «X»» o «Personalizado».

### Formato de las tarjetas calculadas

Todas traen `tipo`, `titulo`, `previo`, `variacion`, `meta`, `meta_estado` y `sin_datos` cuando
aplican. `variacion` es `{pct, abs, unidad: "pts"|unidad, sentido: sube|baja|igual, mejora}`;
`meta` es `{valor, sentido, tolerancia, estado, texto}` y `meta_estado` es `cumple|cerca|lejos|null`.
En las barras, `meta` es solo la línea (`valor`, `sentido`, `tolerancia`, `texto`) y `meta_estado` es
nulo porque no hay un valor único. Los elementos clicables llevan `dimension` y `dimension_valor`
(el id del área, dispositivo, variable, nivel o estado; no confundir con el `valor` numérico).

- **kpi**: `indicador`, `variable?`, `valor`, `unidad`, `decimales`, `previo`, `variacion`, `meta`,
  `meta_estado`, `sparkline` (`[{x, y}]` o `null`), `sin_datos`.
- **tendencia**: `variable`, `unidad`, `decimales`, `estadistico`, `agrupar`, `estilo`,
  `intervalo`, `series` (`[{nombre, dimension, dimension_valor, puntos: [{x, y}]}]`), `previo`
  (puntos de la línea punteada), `umbrales` (`{advertencia_min, advertencia_max, peligro_min,
  peligro_max}` o `null`) y `nota_umbrales`.
- **medidor**: `indicador`, `variable`, `valor`, `unidad`, `decimales`, `min`, `max`, `previo`,
  `variacion`, `meta`, `meta_estado`.
- **barras**: `metrica`, `por`, `variable`, `orientacion`, `unidad`, `decimales`, `barras`
  (`[{etiqueta, valor, dimension, dimension_valor, previo, variacion}]`), `meta` (línea de meta).
- **barras_apiladas**: `serie`, `por`, `porcentaje`, `unidad`, `decimales`, `categorias`
  (`[{etiqueta, dimension, dimension_valor}]`), `series` (`[{nombre, dimension, dimension_valor,
  valores}]`). Con `porcentaje` los valores ya son porcentajes y suman 100 por categoría.
- **ranking**: `metrica`, `por`, `variable`, `sentido`, `unidad`, `decimales`, `filas`
  (`[{etiqueta, valor, previo, variacion, dimension, dimension_valor}]`), `maximo`.
- **matriz**: `columnas` (`[{codigo, nombre, unidad, decimales}]`), `filas` (`[{id, etiqueta,
  dimension, dimension_valor, celdas: [{variable, valor, dimension, dimension_valor, nivel?}]}]`),
  `semaforo` y `escala {min, max}`. Si `valor=cumplimiento`, `nivel` es cumple (≥95), cerca (≥90)
  o lejos.
- **mapa_calor**: `variable`, `alertas`, `dias` (lun–dom), `horas` (0–23), `valores` (7 × 24),
  `min`, `max`, `unidad`, `decimales`.
- **dispersion**: `x`, `y`, `info_x`, `info_y`, `puntos` (`[{x, y, etiqueta, dimension,
  dimension_valor, dispositivo, area, area_num}]`), `max_puntos`, `truncado`.
- **histograma**: `variable`, `unidad`, `decimales`, `cubetas` (`[{desde, hasta, etiqueta, valor}]`),
  `total`, `umbrales` y `nota_umbrales`.
- **alertas_dona**: `por`, `total`, `sectores` (`[{etiqueta, valor, porcentaje, dimension,
  dimension_valor}]`), `unidad`, `decimales`.
- **tiempo_atencion**: `por`, `promedio`, `total`, `atendidas`, `grupos` (`[{etiqueta, valor,
  total, atendidas, dimension, dimension_valor}]`), `unidad` (min), `decimales`, `previo`,
  `variacion`, `meta`, `meta_estado`.
- **disponibilidad**: `promedio`, `filas` (`[{etiqueta, valor, recibidas, esperadas, huecos:
  [{inicio, minutos}], dimension, dimension_valor}]`), `limite`, `orden`, `unidad` (%), `decimales`,
  `previo`, `variacion`, `meta`, `meta_estado`.
- **texto**: `nota`.
- **hallazgos**: `bajo_demanda: true`; los textos llegan por `/analitica/hallazgos/`.

El CSV de cada tarjeta escribe: `kpi`/`medidor` → Métrica, Valor, Unidad, Periodo anterior,
Variación, Variación %, Meta, Estado de la meta; `tendencia` → Serie, Fecha, Valor;
`barras`/`ranking` → Categoría, Valor, Unidad, Periodo anterior, Variación %; `barras_apiladas` →
Categoría, Serie, Valor; `matriz` → Fila, Variable, Valor; `mapa_calor` → Día, Hora, Valor;
`dispersion` → Dispositivo, Área, Fecha, X, Y; `histograma` → Desde, Hasta, Cantidad;
`alertas_dona` → Categoría, Valor, Porcentaje; `tiempo_atencion` → Grupo, Promedio (min), Total,
Atendidas; `disponibilidad` → Dispositivo, Disponibilidad (%), Recibidas, Esperadas, Huecos;
`texto` → Nota. `hallazgos` no tiene CSV.

Reportes (ADMIN, SUPER y ANALISTA)
├── GET /reportes/                          Lista y detalle; incluye area, areas, formato (num),
│                                           formato_nombre, formato_version y formato_conf,
│                                           formato_plantilla (EJECUTIVO|CUMPLIMIENTO|OPERATIVO|
│                                           INCIDENTES; "" = formato propio; la misma regla del
│                                           PDF, la app arma el informe con ella),
│                                           estado (GENERANDO|LISTO|ENVIADO|FALLO), error,
│                                           archivado y envios: los 10 intentos de correo más
│                                           recientes [{num, fecha, origen MANUAL|PROGRAMADO|NICO,
│                                           enviado_por_nombre, destinatarios [{num, nombre}]
│                                           congelados al enviar, resultado OK|FALLO, error}].
│                                           Filtros: q, area, formato, origen, estado,
│                                           desde, hasta (ISO; por solapamiento con el periodo) y
│                                           archivados=1; respetan el alcance del rol. ``q``
│                                           busca por formato, área, «Toda la organización» y
│                                           folio (91 o R-0091) sin distinguir acentos ni
│                                           mayúsculas (extensión unaccent)
├── POST /reportes/                         {"area"?, "areas"?, "formato"?, "periodo_inicio",
│                                           "periodo_fin"}; un área con "area", varias con
│                                           "areas" [num de área] y toda la organización sin
│                                           ninguna. El periodo dura hasta 31 días y las áreas
│                                           deben ser visibles para el usuario; sin formato usa
│                                           el predeterminado del área o el de la organización.
│                                           Responde 201 al momento con estado GENERANDO; la cola
│                                           calcula, redacta y arma el PDF después
├── GET /reportes/vista-previa/             ?areas=1,2&desde=…&hasta=… → {cifras, areas} para el
│                                           asistente; sin IA y sin guardar, hasta 31 días y solo
│                                           áreas visibles. Sin areas, el área del usuario
├── GET /reportes/{num}/pdf/                Descarga en PDF; el texto lo redacta IA_PROVEEDOR
│                                           (local: plantillas con las cifras); sin proveedor, 503.
│                                           Las plantillas usan el informe formal: Ejecutivo en 2
│                                           hojas; las demás en 1 hoja + anexo si el detalle no
│                                           cabe. `cifras` conserva sus campos y agrega
│                                           `cumplimiento.graficas` (rangos, series con etiquetas,
│                                           barras con meta, mapa de calor día de la semana × hora,
│                                           cumplimiento global, detalle por dispositivo y
│                                           hallazgos; campos en
│                                           Context/reportes/diseno-informe-formal.md)
├── GET /reportes/{num}/csv/                Anexo CSV en streaming con las lecturas del alcance y
│                                           periodo: fecha local, dispositivo, área, variable,
│                                           valor, unidad y estabilizada
├── POST /reportes/{num}/archivar/         Marca archivado; /desarchivar/ lo devuelve a la lista
├── POST /reportes/{num}/repetir/          {"periodo_inicio", "periodo_fin"} → nuevo reporte en cola
│                                           con el mismo alcance y formato
├── POST /reportes/{num}/formato/           {"formato": num} → usa la versión actual de ese formato
│                                           y regenera solo el PDF, sin llamar a la IA
├── /programaciones-reporte/                Reportes periódicos: {"frecuencia" DIARIA|SEMANAL|MENSUAL,
│                                           "hora" "HH:MM" en punto o y media, "dia_semana" 0–6
│                                           (semanal), "dia_mes" 1–28 (mensual), "formato"?,
│                                           "destinatarios" [num de usuario], "area"?,
│                                           "areas"?, "activa"?}; "areas" sirve para varias
│                                           áreas y deja "area" nula. Destinatarios de la misma
│                                           organización; crear y editar son ADMIN y SUPER;
│                                           DELETE responde 405 y pausar/reanudar se hace con
│                                           PATCH {"activa"}
└── POST /programaciones-reporte/{num}/probar/
                                            Genera el periodo actual y lo envía solo a quien lo pide
                                            con el asunto «[Prueba]»; no mueve las fechas

Consola de Nico AI (solo superusuario: ADMINPLAT activo, sin organización)
└── /nico/
    ├── POST chat/ · POST calificar/       Igual que /agente/, con el dispositivo de cualquier empresa
    ├── GET estado/                         Agentes activos de todas las empresas (exige_puente
    │                                       falso: usa cualquiera, aun sin ESP, en modo de pruebas)
    ├── GET arbol/                          {puente, empresas: [{num, nombre, areas: [{num, nombre,
    │                                       dispositivos: [{num, nombre, activo, fisico}]}]}]}
    ├── GET resumen/                        Cifras y series del dashboard (por_dia, por_hora,
    │                                       por_via, por_empresa, no_entendidas_frecuentes);
    │                                       no_entendidas = las que siguen sin enseñar,
    │                                       ensenadas = las enseñadas desde la consola
    ├── GET incluidas/                      Respuestas que Nico trae en código (explicación, charla,
    │                                       capacidades, consulta)
    ├── banco/                              CRUD de respuestas: {organizacion | todas, pregunta,
    │                                       tema FIJA|RUTA (TEMP/HUM/AIRE aprendidas), plantilla,
    │                                       activa, registro?}; filtros organizacion, tema,
    │                                       activa, q. Con registro (num de la pregunta desde
    │                                       la que se enseña) esa pregunta y las iguales de la
    │                                       empresa quedan enseñadas (también al editar)
    ├── GET registro/                       Preguntas registradas con ensenada (num de la
    │                                       respuesta) y fecha_ensenada; filtros organizacion,
    │                                       via (NO_ENTENDIDA = solo sin enseñar; ENSENADA =
    │                                       las enseñadas), ensenada true|false,
    │                                       calificacion si|no, q
    ├── GET notificaciones/                 Campana del superusuario: {no_leidas, results:
    │                                       [{num, tipo, nivel, titulo, texto, enlace, leida,
    │                                       fecha}]} (100 más recientes); filtros tipo, leida.
    │                                       tipo NO_ENTENDIDA|NEGATIVA|APRENDIDA|PUENTE|CARGA,
    │                                       nivel INFO|OK|ADVERTENCIA|PELIGRO
    ├── POST notificaciones/leer/           {nums?} → {marcadas, no_leidas}; sin nums, todas
    ├── notificaciones/preferencias/        GET {correo, tipos: [{tipo, etiqueta, descripcion,
    │                                       consola, correo}]}; PATCH {tipos: {TIPO: {consola?,
    │                                       correo?}}}
    ├── GET herramientas/                   {herramientas: [{nombre, descripcion, proposito,
    │   PATCH herramientas/{nombre}/        ejemplo, activa, accion, editada, original}],
    │                                       propositos: [{clave, nombre}]};
    │                                       PATCH {descripcion?, proposito?, ejemplo?, activa?,
    │                                       restaurar?}
    ├── chat/sugerencias/                   GET ?dispositivo= → como /agente/sugerencias/
    ├── sugerencias/                        GET [?dispositivo=] → {ajuste, candidatas}; PATCH
    │                                       {activas, maximo (3-10), usar_banco, usar_incluidas,
    │                                       usar_herramientas, usar_frecuentes, fijadas, ocultas}
    └── documentos/                         GET {documentos: [NICO], secciones, limite, usados};
        ├── {num}/                          PATCH {contenido, activo, descripcion}; un solo
        │                                   documento: no hay POST ni DELETE (405)
        └── {num}/generar/                  POST {seccion}: la IA propone respuestas en segundo
                                            plano; GET ?seccion= → {estado, propuestas, error}

Agente IA (ADMIN, SUPER, ANALISTA y OPER con acceso_agente)
├── GET /agente/estado/                     {puente, activos, fisicos, exige_puente, disponibles,
│                                           disponible, motivo}: activos = ESP puente conectado;
│                                           disponibles = los que este usuario puede usar ahora
│                                           (ADMIN: todos, modo de pruebas; SUPER, ANALISTA y OPER:
│                                           solo los activos). Con ?area= u ?organizacion=1
│                                           (este, solo ADMIN y SUPER; si no, 403) responde
│                                           disponible true|false y motivo para ese alcance:
│                                           un área usa su puente_nico; la organización, cualquier
│                                           área visible con su puente en línea. El ADMIN no exige
│                                           ESP. Motivos: «Esta área no tiene un ESP de Nico
│                                           asignado…» o «El ESP de Nico de <área> está sin conexión.»
├── GET /agente/sugerencias/               ?dispositivo= → {activas, maximo, sugerencias:
│                                           [{texto, tipo, etiqueta}], inicio: [{icono, titulo,
│                                           texto}]}; inicio = las 4 tarjetas del chat vacío con
│                                           datos reales del área (alertas sin atender, equipo sin
│                                           conexión, variable con más alertas, reporte del mes)
└── POST /agente/                           {"pregunta", "dispositivo", "alcance"?, "area"?};
                                            alcance DISPOSITIVO (por omisión, exige dispositivo),
                                            AREA (exige area visible) u ORGANIZACION (solo ADMIN
                                            y SUPER). En AREA y ORGANIZACION responde promedios,
                                            máximos, mínimos, alertas y lecturas del alcance; si
                                            el puente del alcance no responde: 503 {detail,
                                            inactivo: true, motivo}. Las respuestas con lecturas
                                            traen "fuente" {lecturas, desde, hasta, dispositivo?,
                                            dispositivo_nombre?, alcance?} (puede venir {} sin
                                            lecturas) y las de alertas pendientes "alertas"
                                            [{num, nivel, variable (nombre), dispositivo, area,
                                            fecha, valor, unidad}], que se atienden con
                                            /alertas/{num}/atender|descartar/. «Resume mis alertas
                                            pendientes» (la pregunta de la burbuja de Nico; también
                                            «resumen de las alertas pendientes») se responde con
                                            todo el alcance de la persona aunque llegue con un
                                            dispositivo: «Tienes N alertas pendientes (X críticas)…»,
                                            el mismo N que /alertas/?estado=PENDIENTE; el OPER solo
                                            ve las de su equipo, y se puede repetir sin «Repetiste…».
                                            Un agente por dispositivo;
                                            {"accion"?} confirma una acción preparada;
                                            responde {"texto", "via", "registro", "pasos"}
                                            y, según el caso, "codigo" (sin_permiso,
                                            datos_faltantes, ambiguo, periodo_invalido,
                                            sin_datos, no_encontrado, fuera_de_alcance,
                                            accion_vencida, ia_no_disponible,
                                            mantenimiento, limite_peticiones), "opciones"
                                            (nombres ambiguos, máx. 5) o "accion" {id,
                                            vence} (reporte, envío por correo o
                                            programación preparados que esperan «sí» o
                                            «cancela», 10 min). Con el ESP puente sin
                                            conexión: 503 {detail, inactivo: true} para
                                            SUPER, ANALISTA y OPER; el ADMIN recibe la
                                            respuesta con "modo_pruebas": true. Una precarga con el servidor
                                            limitado o en mantenimiento recibe 429
                                            ("pasos": lo que el agente hizo, para «Cómo lo
                                            resolví») y, si la pregunta es de una
                                            variable con lecturas sobre el máximo, "picos"
                                            [{cuando, valor}], "serie" y "etiquetas" (máximo
                                            diario de 7 días), "unidad" y "maximo"; 404 si el
                                            dispositivo no está a su alcance. Si se le pide un
                                            «reporte» o «informe» (admin, supervisor o
                                            analista), prepara el del área del dispositivo
                                            con el periodo que nombre (hoy, ayer, esta
                                            semana, mes pasado, octubre, últimos N días; si
                                            no nombra uno, lo pregunta) y responde "accion";
                                            al confirmar («sí») lo genera y responde además
                                            {"reporte": {num, titulo,
                                            periodo_inicio, periodo_fin, dias, lecturas,
                                            alertas, peligro, variables[{variable, nombre,
                                            unidad, promedio, minimo, maximo, alertas}],
                                            resumen}}, que la web y la app muestran en el chat.
                                            Los periodos son de la hora local del servidor
                                            (TIME_ZONE): «hoy» desde las 00:00, «esta semana»
                                            desde el lunes, «este mes» desde el día 1. Sin
                                            lecturas en el periodo: "codigo": "sin_datos" y
                                            "texto" «No hay lecturas de <área> hoy. ¿Quieres
                                            otro periodo?», sin "accion"

Voz de Nico (la app; quien puede usar Nico AI, 120 peticiones por minuto)
├── POST /nico/voz/                         {"texto"} → audio/mpeg (Cache-Control: no-store) con el
│                                           texto leído; antes pasa por `texto_voz.normalizar`
│                                           (cifras, unidades, siglas, direcciones IP, fechas y
│                                           horas dichas en español). 503 si no se pudo sintetizar
└── GET  /nico/voz/                         Precalienta la voz y responde 204 al momento
```

Las fechas se envían y se reciben en ISO 8601 con zona horaria, por ejemplo
`2026-10-23T15:20:00-07:00`.

## Consola de administración (`/consola/`)

Solo el administrador de plataforma (superusuario), desde https://admin.bynucleo.com; cualquier
otro rol recibe 403. Ve y gestiona todas las organizaciones.

```text
GET   /consola/resumen/                 Panel en gráficas: sesiones_activas y sesiones {web, app},
                                        usuarios por estado y sin la 2FA obligatoria, accesos de
                                        hoy y fallidos 24 h/7 días, equipos por estado,
                                        alertas_seguridad {nuevas, criticas}, serie_accesos (14
                                        días: exitosos/fallidos) y accesos_por_hora (24 h, 14 días)
GET   /consola/organizaciones/          [{num, nombre, areas: [{num, nombre}]}]
GET   /consola/usuarios/                ?organizacion&rol&estado&q (paginada); incluye
                                        segundo_factor y sesiones abiertas
POST  /consola/usuarios/                {organizacion, area, rol, nombre, primer_apellido,
                                        segundo_apellido?, correo, password}
PATCH /consola/usuarios/{num}/          rol, área, estado (ACT desbloquea, INA da de baja y cierra
                                        sus sesiones), nombre y correo. No edita al propio
                                        superusuario ni a otro administrador de plataforma
POST  /consola/usuarios/{num}/restablecer/      Le envía el enlace para crear contraseña nueva
POST  /consola/usuarios/{num}/quitar-2fa/       Quita la verificación en dos pasos y cierra sus sesiones
POST  /consola/usuarios/{num}/cerrar-sesiones/  → {cerradas}
GET   /consola/sesiones/                ?organizacion&usuario&cliente=web|app&q (paginada, solo
                                        vigentes): {id, cliente, dispositivo, ip, creada,
                                        ultimo_uso, actual, usuario}
DELETE /consola/sesiones/{id}/          Cierra esa sesión (400 si es la actual)
GET   /consola/dispositivos/            ?organizacion&estado&q (paginada): estado, en_linea,
                                        batería, última conexión y arranque, recibe_ota
PATCH /consola/dispositivos/{num}/      {estado: MANT|BAJA|ACTIVO, recibe_ota}; ACTIVO lo deja sin
                                        conexión hasta su siguiente lectura
GET   /consola/firmware/                {version, publicada, ota_todos, dispositivos_ota}
GET/PATCH /consola/politicas/           {dias_sesion 1–90, intentos_login_por_minuto 3–60,
                                        roles_2fa_obligatorio, dias_auditoria 30–3650, ota_todos}
```

### Alertas de seguridad (módulo «Alertas» de la consola)

Se guardan en `alerta_seguridad` y se abren solas al ocurrir el evento (no al consultar):

| tipo | Cuándo | Nivel |
|---|---|---|
| `ip_fallidos` | ≥5 inicios de sesión fallidos desde una IP en 24 h | crítico desde 10 |
| `cuenta_fallidos` | ≥3 fallidos en una misma cuenta en 24 h | crítico desde 10 |
| `ip_nueva` | acceso desde una IP que la cuenta no usó en los 30 días previos (si ya tenía accesos) | advertencia |
| `cuenta_bloqueada` | la cuenta pasa a `BLQ`; al desbloquearla la alerta queda revisada sola | advertencia |

No se duplica una alerta abierta (`estado = nueva` con la misma `clave`, índice único parcial): los
eventos siguientes actualizan `eventos`, `ultimo_evento` y suben el nivel. Tras revisar o descartar,
los intentos anteriores ya no cuentan para reabrirla. Las cuentas sin la 2FA obligatoria no son un
evento: se calculan al vuelo (`sin_2fa` de `/alertas/resumen/`).

```text
GET   /consola/alertas/                 ?estado=nueva|revisada|descartada&nivel=critico|advertencia
                                        &tipo&q (cuenta, IP o título) (paginada): {num, tipo,
                                        nivel, estado, titulo, detalle, usuario {num, nombre,
                                        correo}|null, ip, eventos, creada, ultimo_evento,
                                        revisada_por, fecha_revision, nota}
GET   /consola/alertas/resumen/         {nuevas, criticas, ultimos_30_dias, por_tipo: [{tipo,
                                        total}], sin_2fa}
POST  /consola/alertas/{num}/revisar/   {nota?} → alerta (400 si ya no es nueva)
POST  /consola/alertas/{num}/descartar/ {nota?} → alerta (400 si ya no es nueva)
POST  /consola/alertas/revisar-todas/   → {revisadas}
GET   /consola/alertas/exportar/        Mismos filtros que la lista (estado, nivel, tipo, q), sin
                                        paginar: text/csv; charset=utf-8 con BOM, adjunto
                                        alertas-seguridad-AAAA-MM-DD.csv (fecha local). Columnas:
                                        alerta, tipo, nivel, estado, titulo, detalle, usuario,
                                        correo, ip, eventos, creada, ultimo_evento, revisada_por,
                                        fecha_revision, nota. Queda en la auditoría (EXPORTAR,
                                        recurso alertas_seguridad); 403 si no es superusuario
GET   /consola/notificaciones/          ?leida=true|false (paginada) + no_leidas: avisos del
                                        superusuario que consulta, con los niveles de su campana:
                                        {num, alerta, nivel, fecha, leida, correo_enviado}
POST  /consola/notificaciones/leer/     {nums?} → {leidas} (sin nums marca todas)
GET/PATCH /consola/notificaciones/preferencias/  {niveles_consola, niveles_correo} (listas de
                                        critico/advertencia; por omisión campana con ambos y
                                        correo solo con las críticas)
```

Una alerta nueva, o una que sube de advertencia a crítica, crea una notificación para cada
superusuario activo y le manda correo si el nivel está en sus `niveles_correo`
(`correo_enviado`: `null` si no tocaba, `true`/`false` según salió). No hay push a la app.

La bitácora (`/auditoria/`, con `?organizacion=`) y las integraciones (`/integraciones/…`, con
`?organizacion=` obligatorio para listar y crear) también son solo del administrador de
plataforma y se gestionan desde esta consola. Todo lo que se hace en ella queda en la bitácora.

## Webhooks

Cada evento elegido (`alerta.nueva`, `alerta.atendida`, `alerta.descartada`; `prueba` desde el
botón) se envía como `POST` JSON `{"evento", "fecha_hora", "datos"}` con los encabezados
`X-Nucleo-Evento`, `X-Nucleo-Entrega` (id único), `X-Nucleo-Fecha` (segundos Unix) y
`X-Nucleo-Firma: sha256=<hex>` = HMAC-SHA256(secreto, `"<X-Nucleo-Fecha>.<cuerpo>"`). El
receptor debe comparar la firma en tiempo constante y rechazar fechas viejas. Hay 3 intentos;
tras 10 fallas seguidas el webhook se pausa. Solo se aceptan direcciones HTTPS con IP pública y
no se siguen redirecciones.

## Canal en vivo (WebSocket)

```text
ws://<host>:8000/ws/panel/?token=<token de la API>   App
ws://<host>:8000/ws/panel/                           Web: va la cookie; solo desde un origen propio
```

Una sola conexión por cliente. Al conectar responde `{"tipo": "conectado", "usuario": <num>}`.
Se rechaza con el código de cierre **4401** si el token falta, es falso o está caducado, o si
la cuenta es del administrador de plataforma. El cliente puede enviar `{"tipo": "ping"}` y
recibe `{"tipo": "pong"}`; los eventos tienen la forma `{"tipo", "datos"}`:

```text
alerta.nueva       num, estado, nivel, tipo, variable, dispositivo, dispositivo_nombre, valor, fecha_hora
alerta.atendida    los mismos campos
alerta.descartada  los mismos campos
dispositivo.estado dispositivo, nombre, estado, nivel_bateria, ultima_conexion
aviso.nuevo        {"tipo": "aviso.nuevo", "aviso": {…}, "datos": {…}}: el aviso con el mismo
                   formato que GET /avisos/ ("datos" repite "aviso")
alerta.leida       {"tipo": "alerta.leida", "datos": {"alertas": [nums]}}: solo a la persona
                   que marcó sus alertas (grupo usuario.<num>); la otra pantalla recarga `leida`
```

Cada conexión recibe solo los eventos de su organización que su rol puede ver: el operador,
los de su dispositivo; el supervisor y el analista con área, los de su área; el
administrador, todos. `aviso.nuevo` y `alerta.leida` son personales: se publican al grupo
`usuario.<num>` de su destinatario, al que solo se unen las conexiones de esa cuenta. Un aviso igual (usuario, tipo,
título y ruta) sin leer de los últimos 30 minutos no se repite. El canal no transmite lecturas: para ellas se consulta
`/dispositivos/{num}/ultimas-lecturas/`. Si la conexión se cae, el cliente debe reconectar
con espera creciente y volver a pedir por la API lo que haya cambiado.

### `GET /health/`

Público, sin autenticación.

```json
{
  "status": "ok",
  "service": "nucleo-backend",
  "version": "0.1.0",
  "timestamp": "2026-10-23T01:26:01.936368+00:00"
}
```

La web y la app móvil usan este endpoint en su pantalla inicial.

## Errores

- Los errores de validación responden 400 con `{"campo": ["mensaje"]}`.
- 401 sin credenciales válidas, 403 sin permiso, 404 fuera del alcance, 405 método
  no permitido.
- 409 cuando el recurso tiene registros relacionados, la alerta ya fue resuelta o la
  organización ya tiene administrador.
- 503 cuando el servicio de IA no está disponible al pedir un reporte.

## Reglas para nuevos endpoints

1. Mantener el prefijo `/api/v1/` mientras no haya un cambio incompatible.
2. Documentar método, ruta, autenticación, entrada y respuesta.
3. Validar la entrada en el backend; no confiar en la web ni en la app.
4. Devolver fechas en ISO 8601 con zona horaria.
5. No exponer credenciales, rutas internas ni detalles de la base.
6. Filtrar siempre con `common/scoping.py` y declarar roles con `PermisoPorRol`.
7. Actualizar este documento y los clientes en el mismo cambio, incluidas las
   constantes del módulo en `FrontEnd/src/api/` y `Mobile/src/api/` (las dos
   carpetas son iguales).

## Datos de IoT

Los dispositivos no usan la API REST: publican por MQTT y el backend guarda las
lecturas en TimescaleDB (`nucleo_iot`; ver `Context/mqtt/broker-mosquitto.md`). Web y
móvil consultan esas mediciones solo a través de la API del backend.
