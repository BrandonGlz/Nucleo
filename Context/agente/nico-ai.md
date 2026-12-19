# Nico AI

Agente de cada dispositivo (o de un área u organización) que responde en lenguaje natural sobre sus lecturas, alertas,
sensores, umbrales y reportes. Es de solo lectura y las cifras siempre salen del backend; la IA
solo interpreta y redacta.

## Recorrido de una pregunta

```mermaid
flowchart LR
    subgraph CL["Clientes"]
        direction TB
        W["Chat de Nico AI<br/>Web React"]
        A["Chat de Nico AI<br/>App Expo"]
    end
    subgraph HOST["Servidor · Debian 13"]
        direction TB
        CF["Cloudflare Tunnel<br/>bynucleo.com"]
        C["Caddy :8081"]
        D["Daphne :8001<br/>Django · DRF<br/>AgenteView"]
        R[("Redis<br/>retos y firmas")]
        MQ["nucleo-mqtt<br/>escuchar_mqtt"]
        M["Mosquitto<br/>WebSocket"]
        subgraph BD["Bases de datos"]
            PG[("PostgreSQL<br/>umbrales · alertas<br/>sensores · reportes")]
            TDB[("TimescaleDB<br/>lecturas")]
        end
        O["Ollama :11434<br/>qwen3:4b-instruct"]
    end
    E["ESP32 · Núcleo A-01<br/>NC-0501 · MicroPython<br/>llave de la IA"]

    W -->|"1 · POST /api/v1/agente/<br/>pregunta + token"| CF
    A -->|"1"| CF
    CF --> C -->|"/api"| D
    D <-->|"1 · consultas"| BD
    D -->|"2 · reto"| R
    R --> MQ --> M
    M <-->|"2 · puente/peticion<br/>3 · puente/autoriza (HMAC)<br/>latido cada 20 s"| CF
    CF <-->|"wss://dispositivos.bynucleo.com/mqtt"| E
    MQ -->|"3 · firma válida"| R
    D -->|"3 · solo con firma"| O
    D -->|"4 · respuesta JSON<br/>texto · gráfica · tabla"| W
    D -->|"4"| A
    classDef cliente fill:#1d4ed8,stroke:#93c5fd,color:#fff,stroke-width:2px
    classDef red fill:#6d28d9,stroke:#c4b5fd,color:#fff,stroke-width:2px
    classDef web fill:#15803d,stroke:#86efac,color:#fff,stroke-width:2px
    classDef backend fill:#c2410c,stroke:#fdba74,color:#fff,stroke-width:2px
    classDef datos fill:#a16207,stroke:#fde047,color:#fff,stroke-width:2px
    classDef iot fill:#0f766e,stroke:#5eead4,color:#fff,stroke-width:2px
    classDef externo fill:#a21caf,stroke:#f0abfc,color:#fff,stroke-width:2px
    class W web
    class A cliente
    class CF,C red
    class D,MQ backend
    class R,PG,TDB datos
    class E,M iot
    class O externo
    style CL fill:transparent,stroke:#64748b,stroke-dasharray:5 5
    style HOST fill:transparent,stroke:#fb923c,stroke-dasharray:5 5
    style BD fill:transparent,stroke:#facc15,stroke-dasharray:3 3
```

1. La web o la app envía la pregunta al backend, que consulta las cifras.
2. Si hace falta la IA, el backend manda un reto al ESP32 de **Núcleo A-01 (NC-0501)** por MQTT.
3. El ESP lo firma con su clave (HMAC-SHA256) y solo con esa firma el backend usa Ollama
   (`qwen3:4b-instruct`, en el mismo servidor).
4. El backend responde al chat.

El ESP manda un latido cada 20 s: sin latido en 75 s, o con su último mensaje al desconectarse,
Nico se desactiva. Solo A-01 usa la IA; los demás dispositivos son simulados y responden sin
ella. Si la firma no llega en 12 s o la IA tarda más de `IA_ESPERA_SEGUNDOS` (40 s en producción), el
agente contesta solo con las reglas.

### Quién necesita el ESP encendido

- **Supervisor, analista y operador:** solo usan a Nico con el ESP del dispositivo activo. Si
  está sin conexión, `POST /agente/` responde 503 con `{"detail": "Nico AI no está disponible:
  <dispositivo> no está activo.", "inactivo": true}` y el chat queda deshabilitado.
- **Administrador de la organización** (y el superusuario en la consola de Nico AI): lo usa
  aunque el ESP esté sin conexión, para probar el agente sin tener el dispositivo conectado
  (**modo de pruebas**). La IA del servidor responde sin esperar la firma del ESP y la
  respuesta trae `"modo_pruebas": true`.

La regla vive en el servidor (`puente.exige_puente` / `puente.disponible`, en `AgenteView`,
que también usa la consola), así que vale para la web, la app y la consola. `GET
/agente/estado/` (y `/nico/estado/`) devuelve `exige_puente` y `disponibles` (los dispositivos
cuyo agente ese usuario puede usar ahora); la web y la app solo leen esos datos. En modo de
pruebas el punto de estado sigue gris (es el estado del ESP) y se muestra el aviso discreto
«ESP32 sin conexión · modo de pruebas del administrador».

El operador sin `acceso_agente` no ve Nico AI: la API lo rechaza y la web lo quita del menú y de
las rutas (`permiso` del módulo `/agente` en `features/index.js`), igual que la app. En la web,
el inicio del chat muestra las cuatro sugerencias completas en una rejilla, sin scroll (en una
columna angosta y alta, en 2×2).

### Alcance por área u organización

Además del dispositivo, el chat (web y app) tiene un solo selector de alcance: **Dispositivo**,
**Área** u **Toda la organización** (esta última solo ADMIN y SUPER; el OPER no ve selector).
`POST /agente/` recibe `alcance` (`DISPOSITIVO`, `AREA`, `ORGANIZACION`) y `area`; con área u
organización responde promedios, máximos, mínimos, alertas y lecturas del alcance
(`agente.responder_alcance`) y, para otras preguntas, pide elegir un dispositivo.

- Cada área tiene un **ESP de Nico** (`Area.puente_nico`, un dispositivo con `puente_ia`), que el
  ADMIN elige en «Organización › Núcleos»; el SUPER puede cambiar solo ese campo de sus áreas.
- `puente.revisar_alcance(usuario, area=…, organizacion=…)` devuelve `None` si se puede usar o el
  motivo: un área usa su `puente_nico`; la organización, cualquier área visible con su puente en
  línea. ADMIN y ADMINPLAT no lo exigen. Motivos: «Esta área no tiene un ESP de Nico asignado.
  Pídele a un administrador que lo elija en Organización › Núcleos.» o «El ESP de Nico de <área> está
  sin conexión.» Con motivo, `POST /agente/` responde 503 `{detail, inactivo, motivo}`.
- `GET /agente/estado/?area=` u `?organizacion=1` agrega `disponible` y `motivo`; los clientes
  muestran el aviso y deshabilitan el campo.

Cada respuesta con lecturas trae `fuente` (lecturas, rango y dispositivo o alcance), que se
muestra como «Basado en …» con «Ver en Histórico» (web: `/mediciones`; app: Histórico con el
«Rango de Nico»). «¿Qué alertas tengo pendientes?» trae `alertas` y el chat permite atenderlas o
descartarlas con observaciones (mismo permiso que la pantalla de Alertas). Las conversaciones se
guardan en el cliente (las 50 últimas por cuenta; un hilo por alcance), con buscador, grupos por
fecha y renombrar o borrar.

Para validar cambios: `manage.py evaluar_agente --dispositivo NC-0501` corre el banco de casos
(`apps/reportes/casos_agente.py`) sin guardar nada. El detalle está en
[`backend/estructura-backend.md`](../backend/estructura-backend.md#agente-ia).

### Burbuja y resumen de pendientes

La app y la web hasta 900 px muestran una burbuja flotante con la cara de Nico (abajo a la derecha,
sobre la barra inferior; `Mobile/src/modules/agente/BurbujaNico.js` y
`FrontEnd/src/components/BurbujaNico.jsx`) **solo cuando hay motivo**: respuesta de Nico lista sin
ver > respuesta en curso > aviso NICO sin leer > alertas pendientes (ese es el orden de prioridad).
Al aparecer por un motivo nuevo muestra un globo corto con él que se oculta solo a los 6 s; tocar la
burbuja o el globo abre el chat con la respuesta, con el aviso (que se marca leído) o con «Resume
mis alertas pendientes» enviada. Solo la ve quien tiene organización y puede usar a Nico; no aparece
en el propio chat, con el teclado abierto ni con el menú o un modal abiertos. Lleva el mismo
contador de alertas pendientes que la campana (99+ desde cien). No usa endpoints nuevos: avisos,
alertas y el estado de la conversación que ya tiene cada cliente. En la web de
escritorio (> 900 px) no hay burbuja: la cara de Nico aparece en el encabezado, junto a la campana
(`components/NicoEncabezado.jsx`), solo mientras una conversación sigue fuera de su pantalla
(respondiendo, respuesta lista o error), y abre esa conversación. El motivo de los dos lo decide
`NicoProvider` (`context/NicoContext.jsx`). El detalle está en
[`mobile/estructura-mobile.md`](../mobile/estructura-mobile.md) y
[`frontend/estructura-frontend.md`](../frontend/estructura-frontend.md#burbuja-de-nico).

Esa pregunta (y «resumen de las alertas pendientes») la reconoce `interprete` antes que el
reporte y siempre usa la herramienta `pendientes` con **todo el alcance de la persona**, aunque
llegue con un dispositivo seleccionado: «Tienes N alertas pendientes (X críticas)…», el mismo N de
la campana. El OPER solo ve las de su equipo. Se puede repetir seguida: no cae en «Repetiste la misma
petición» y esa leyenda ya no se duplica en las demás respuestas repetidas.

### Voz de Nico (app)

La app lee las respuestas con la voz del servidor (`POST /nico/voz/`, Supertonic en CPU, MP3 por
fragmentos; si falla usa la voz del teléfono). Pide el siguiente fragmento mientras suena el actual
y los encadena casi sin silencio (`apps/nico/voz.py`). Antes de sintetizar, `texto_voz.normalizar`
convierte el texto a como se dice: cifras, unidades (`°C`, `%HR`, `ppm`, en singular con 1), rangos,
fechas, versiones y códigos de equipo (`NC-0501`). Reglas que conviene recordar:

- **Direcciones IP:** `192.168.1.10` se lee «dirección i pe ciento noventa y dos punto…» sin repetir
  la sigla si el texto ya decía «IP».
- **Siglas con cifra** (`DHT22`, `CCS811`): las letras se deletrean y el número se dice entero.
- **Horas:** «8:05 p. m.» y `20:05` son «de la noche» desde las 20 h («de la tarde» antes); `00:30` es
  «doce treinta de la noche» y `00:00`, «doce de la noche».

Mientras Nico lee hay un solo botón, **Detener**, que corta la lectura
(también al salir de la pantalla o hacer otra pregunta). Respeta «Reducir animaciones».

## Hallazgos de Analítica

La tarjeta «Hallazgos» de los tableros de [Analítica](../analitica/analitica.md) también usa la IA
local (`apps/analitica/hallazgos.py`, `POST /analitica/hallazgos/`): recibe las cifras ya calculadas
de las tarjetas de la página y redacta observaciones cortas. No pasa por el ESP ni por el chat, usa
el mismo modelo y `num_ctx` que Nico (para que Ollama no recargue el modelo), cae a reglas locales si
la IA falla o tarda más de 60 s y guarda el resultado 10 minutos en caché.

## Consola de Nico AI (nicoai.bynucleo.com)

Página solo web para el superusuario (rol administrador de plataforma), para atender al agente sin
cambiar código. Es la misma web compilada: `main.jsx` abre `src/consola/` cuando el host empieza con
`nicoai.` (en desarrollo, `http://nicoai.localhost:5173`). La API vive en `apps/nico`
(`/api/v1/nico/…`).

- **Inicio**: dashboard con cifras y gráficas (preguntas por día y por hora, cómo se resolvieron, uso
  por empresa y lo que más no entiende).
- **Chat**: el mismo Nico eligiendo empresa, área y dispositivo; siempre abre con el del ESP físico
  (NC-0501). Responde como administrador de esa empresa (copia en memoria del superusuario, nunca se
  guarda) y el registro queda a su nombre.
- **Banco de respuestas** (en el menú, «Respuestas»): «Incluidas en Nico» muestra lo que ya trae en código (explicaciones de
  `banco_memoria.json`, charla de `social.py`, capacidades por rol y consultas con datos) y se puede
  personalizar. «Personalizadas»: respuestas *fijas* (tema `FIJA`: se devuelven tal cual y ganan a la
  charla y a las reglas), *rutas* (`RUTA`: responder como si hubieran hecho otra pregunta) y las
  aprendidas de las respuestas útiles. Se crean para una empresa o para todas.
- **Registro de preguntas** (en el menú, «Preguntas»): lo que preguntan los usuarios, filtrado por cómo se resolvió, empresa y
  calificación; «Enseñar» crea la respuesta correcta en el banco y marca la pregunta como
  enseñada (`PreguntaAgente.ensenada` → la respuesta, y `fecha_ensenada`), aunque se haya
  reescrito al enseñarla, junto con las preguntas iguales (normalizadas) de la misma empresa que
  no salieron del banco. La vía con que se resolvió no cambia (es historial): el filtro «No
  entendida» muestra solo las que siguen sin enseñar y «Enseñadas», las atendidas. Crear o
  editar una respuesta desde el banco también marca las preguntas iguales. Si la respuesta se
  borra, sus preguntas vuelven a quedar por atender. `ensenada` es aparte de `aprendida` (que
  cuenta los usos y los votos del banco, y a la que un 👎 desactiva). La migración
  `reportes.0006_marcar_ensenadas` enlazó las no entendidas que ya tenían respuesta fija o ruta.
- **Notificaciones**: campana en el encabezado (la misma de la web, con `ProveedorAvisos`) y página
  `/notificaciones` con la bandeja y las preferencias. Modelo `NotificacionNico` (por
  superusuario, con leída), preferencias en `PreferenciaAvisosNico` y servicio
  `apps/nico/avisos.py`. Eventos: pregunta no entendida nueva (una vez al día por pregunta y
  empresa; las del superusuario no avisan), respuesta con 👎, respuesta que el banco activó por
  los 👍, ESP puente que deja de latir o vuelve e IA suspendida por carga o reanudada. Los dos
  últimos los revisa `avisos.vigilar()` en el ciclo de `marcar_sin_conexion` (servicio
  `nucleo-sin-conexion`, cada 60 s); el último estado se guarda en `MarcaAvisoNico`, así que la
  primera revisión solo lo anota. Cada tipo se activa por separado para la campana y para el
  correo (por defecto, correo solo del puente y de la carga); el correo sale en un hilo aparte
  para no retrasar al agente y enlaza a `nicoai.` + el dominio de `NUCLEO_URL_WEB`. El canal en
  vivo es por organización, así que la consola pregunta cada minuto. No se reutiliza
  `alertas.Notificacion`: es el registro de envío de una alerta de sensores y siempre lleva una.
- **Herramientas**: cada una tiene un propósito de una lista fija (`configuracion.PROPOSITOS`), una
  descripción y un ejemplo editables (modelo `AjusteHerramienta`; «Restaurar» vuelve al original) y
  se puede apagar: Nico contesta que esa consulta está desactivada.
- **Documento**: uno solo, `NICO.md` (modelo `DocumentoNico`), dividido en secciones `## Título`:
  Personalidad, Identidad, Reglas, Usuarios, Herramientas y Memoria (`configuracion.SECCIONES`,
  con contenido de ejemplo) y las que se agreguen. No se crean ni se borran documentos. Cada
  sección se convierte **una vez** en respuestas del banco («Convertir sección en respuestas del
  banco», `nico/generador.py`): la IA la lee en segundo plano (~1 min, sin el límite del chat) y
  propone hasta 8 preguntas con su respuesta; las elegidas quedan como respuestas fijas para
  todas las empresas y se contestan al instante, sin IA. El documento viene apagado; si se activa,
  además va en las instrucciones de cada respuesta de la IA (hasta 2 400 caracteres), lo que la
  hace más lenta. Las cifras siempre salen de las herramientas; el ESP no cambia.
- **Sugerencias**: al escribir en el chat (web y consola) aparece arriba de la caja una lista con
  lo que coincide (cada palabra escrita es el inicio de una palabra de la sugerencia, sin importar
  acentos). Flechas para moverse, Enter pregunta la elegida, Tab la completa y Esc cierra. El
  servidor manda la lista una vez por dispositivo (`agente/sugerencias/`, `nico/sugerencias.py`):
  destacadas, respuestas fijas del banco de la empresa, ejemplos de las herramientas activas (las
  acciones solo a quien puede usarlas), explicaciones y «¿Qué puedes hacer?», y las preguntas
  frecuentes de 60 días sin calificación negativa. La página «Sugerencias» de la consola
  (`AjusteSugerencias`, una fila) las apaga, fija cuántas se ven (3-10), qué fuentes usan, cuáles
  van primero y cuáles nunca salen; se prueba ahí mismo. La app no las muestra al escribir: solo usa las tarjetas del inicio (`inicio`).

**Protecciones de la configuración** (para que un cambio en la consola no rompa al agente):

- El banco no acepta una respuesta fija para una pregunta que pide datos en vivo (última medición,
  gráfica, comparativa, alertas, estado, una variable con periodo o el ejemplo de una herramienta
  activa; `conocimiento.pide_datos`): taparía la lectura del momento con un texto fijo. Las que
  reemplazan a una respuesta incluida se guardan, marcadas «Reemplaza una incluida».
- El documento siempre conserva sus seis secciones base, sin títulos repetidos; no se crea otro ni
  se borra. Si está activo y pasa del límite, a la IA solo llega lo que cabe.
- Con todas las herramientas apagadas, Nico sigue respondiendo la charla, el banco y las
  explicaciones; si la IA tarda o falla, responde con la predefinida.
- Cambiar el banco, una herramienta o el ajuste de sugerencias limpia sus cachés.

Los ajustes se guardan en caché 5 minutos y se limpian al editar.

**Tiempo de respuesta.** La firma del ESP tarda menos de 1 s; lo que cuesta es que Ollama procese
el texto. En la CPU del servidor (i5-12450H con `qwen3:4b-instruct`, 3 hilos y tope de 2.9 GHz por
temperatura) lee la petición a ~30 tokens/s y genera a ~10 tokens/s (medido el 2026-11-21). La caché de Ollama
solo ahorra el inicio idéntico de la petición: las instrucciones sí, pero el texto base, las cifras
y la pregunta cambian cada vez y se procesan siempre, y cada token cuesta más cuanto más largo es
lo que va antes. Medido en producción con el equipo y el modelo anteriores: sin documento, una respuesta de la IA tarda 4-11 s; con el
documento completo en las instrucciones (~1 000 tokens), 15-20 s, y pasaba el límite que entonces tenía
el chat (20 s; hoy `IA_ESPERA_SEGUNDOS` es 40 s). Por eso el documento no va en cada respuesta: se convierte en respuestas del banco.
`puente.calentar` deja en caché los prefijos (redactor y clasificador) al abrir el chat y cada
10 min, y `puente.recalentar` lo repite al guardar el documento.

## Relacionado

- [Herramientas de Nico AI](../backend/herramientas-agente.md): catálogo, acciones en dos pasos,
  personalidad, protección del servidor y pruebas.
- [Firmware y hardware](../iot/firmware-y-hardware.md#llave-de-nico-ai): la llave en el ESP32 y el
  modo puente.
- [Servidor de producción](../servidor/produccion.md) y la sección de Ollama en
  [`deploy/README.md`](../../deploy/README.md).
