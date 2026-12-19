# FrontEnd — Núcleo

> **En simple:** es la parte que se ve en el navegador. Muestra la pantalla, los
> botones y los mensajes. No guarda datos: se los pide al backend.

Está hecho con React y Vite, con el sistema de diseño de Núcleo (`src/design-system/`).
Tiene todas las pantallas del diseño (`Docs/Mockups/nucleo-web.html`) y funciona sin
backend con datos simulados. La app móvil es otro cliente y usa el mismo backend.
Ambos hablan solo con la API REST; el navegador no se conecta al broker MQTT.

## Qué hace

- **Acceso:** inicio de sesión a pantalla completa, recuperación de contraseña y «Solicita una
  cuenta» (una persona sin cuenta pide entrar a su organización y área; un administrador la
  aprueba en `/solicitudes/<num>`). Sin sesión, cualquier ruta lleva a `/acceso`.
- **Monitoreo:** Panel (gráficas de temperatura, humedad y aire con filtro Hoy / 7 / 30 días),
  Dispositivos y su detalle con las lecturas en vivo, Histórico (tabla a todo el ancho con el
  histórico completo del periodo, sin gráfica) y Alertas (atender o descartar con nota
  obligatoria, visible en las resueltas).
- **Análisis:** Reportes (asistente con vista previa, 4 plantillas y formatos propios, PDF y
  CSV, historial de envíos y filtro por periodo) y Nico AI, por dispositivo, área u
  organización, con la fuente de cada respuesta, alertas que se atienden desde el chat,
  historial de conversaciones y reportes que muestra en el chat con la descarga del PDF.
  **Analítica** (ADMIN, SUPER y ANALISTA): tableros de indicadores con páginas, filtros, filtro
  cruzado, zoom y hallazgos de Nico AI; editor en rejilla (ADMIN y SUPER) con colores y apariencia
  por tarjeta y fondo del lienzo; exporta CSV, PNG y PDF iguales a la pantalla y se envía por correo.
- **Configuración:** Umbrales (vista previa con las lecturas de 24 h; heredan los rangos del tipo de
  área salvo los personalizados), Usuarios (ADMIN y SUPER), **Cargar firmware** (solo ADMIN: graba por
  USB, con Chrome o Edge, un ESP32 de su organización) y Organización (`/organizacion`: Empresa, Áreas,
  Núcleos y Tipos; ADMIN, y el SUPER elige el ESP de Nico de sus áreas).
- **Plataforma:** Organizaciones (solo ADMINPLAT): alta, edición, suspensión, baja y
  primer administrador. Esa cuenta entra directo ahí y no ve los demás módulos.
- **Cuenta:** Mi perfil (foto, seguridad, verificación en dos pasos) y Notificaciones, a las
  que se llega desde el avatar y la campana del encabezado. La campana junta las alertas y los
  avisos de dispositivos, usuarios, reportes y Nico AI.
- **Diagnóstico:** `/estado` comprueba si la API responde. Si la API da 502 o 504, el aviso dice
  que el servidor puede estar actualizándose; si el sitio entra en mantenimiento (503 con
  `X-Mantenimiento`, durante un despliegue), una alerta que solo se puede aceptar recarga la página.
- **Nico:** en el celular, una burbuja flotante; en escritorio, su cara junto a la campana. Los dos
  aparecen solo cuando hay un motivo (alertas pendientes o una conversación fuera de su pantalla).
- **Tema:** claro, oscuro o el del sistema, desde el menú del avatar o Mi perfil.

## Cómo funciona

1. `App.jsx` crea una ruta por cada módulo de `src/features/index.js` dentro de
   `MainLayout`, que dibuja el menú lateral agrupado por secciones y filtrado por rol.
2. Cada pantalla se arma con `Pantalla`: el encabezado (con los menús de la campana y
   del avatar), la tarjeta oscura de cifras clave y su contenido, que llena la altura
   de la ventana. En escritorio (más de 900 px) la página no se desplaza: solo las listas y
   tablas largas hacen scroll (excepción: Mi perfil de 901 a ~1150 px). En el celular la
   página se desplaza completa y las tablas se vuelven tarjetas.
3. Las pantallas piden los datos a los servicios de `src/services/` (`dispositivos.js`,
   `alertas.js`…) con el hook `useDatos`, que expone el estado `cargando`, `listo`,
   `vacio` o `error`. Cada consulta lleva una `clave` y se guarda en una caché de la sesión: al
   volver a un módulo se pinta al instante y se refresca en silencio. Los catálogos (áreas,
   dispositivos, umbrales…) se comparten (`useCatalogos`), cada módulo precarga lo suyo al pasar el
   mouse por su opción del menú (`features/<módulo>/precarga.js`) y, tras guardar, `invalidar()`
   refresca lo que dependía de ello. Abrir un módulo no anima su contenido: sin datos se ve su
   esqueleto y después el contenido en su lugar (`useAperturaQuieta`); las animaciones quedan para lo
   que se hace dentro del módulo.
4. Cada servicio decide: con `VITE_USE_MOCKS=true` responde `src/services/mock/`, que
   imita cada endpoint con la forma exacta del contrato; si no, llama a la API con la
   cookie de la sesión. Las rutas salen siempre de `src/api/`. Cada servicio lee la bandera
   por su cuenta (`const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'`), así el
   paquete de producción no incluye los datos simulados.
   Con la API real, la web abre el canal en vivo (`/ws/panel/`) y recarga alertas,
   panel y dispositivos cuando llega una alerta o un cambio de estado.
5. `src/utils/convertir.js` traduce la forma del contrato a las props de los
   componentes (por ejemplo `SINCONEX` → `status="offline"`).

Con la API real (`VITE_USE_MOCKS=false`):

- Las cuentas salen de `manage.py sembrar_demo`. Con `VITE_DEMO_PASSWORD=Nucleo2026` la
  pantalla de acceso las muestra para entrar con un clic.
- `manage.py simular_dispositivos` en otra terminal manda lecturas nuevas para ver el
  «en vivo» sin el ESP32.

Datos simulados (`VITE_USE_MOCKS=true`):

- Cualquier correo y contraseña inician sesión; `error@nucleo.mx` muestra el error de
  credenciales.
- El rol sale de `VITE_MOCK_ROL`: `SUPER` (por defecto), `ADMIN` o `ANALISTA`.
- Las lecturas varían ±0.1 cada 30 s para simular el «en vivo».
- `?estado=cargando`, `?estado=vacio`, `?estado=error` o `?estado=sinConexion` en la
  URL fuerzan ese estado para revisar el diseño; `?agente=caido` en `/agente` simula
  el servicio de IA caído.

Los íconos salen únicamente de [Lucide](https://lucide.dev/icons/), a través de
`<Icon name="bell" />` del sistema de diseño o con `import { Bell } from 'lucide-react'`.
El lint marca como error cualquier otra librería de íconos.

Para agregar un módulo: crear `src/features/<modulo>/<Modulo>Page.jsx` y una
línea en `src/features/index.js` con su `seccion`, `icono` y `roles`; la ruta y el
menú aparecen solos.

## Carpetas

```text
FrontEnd/
├── public/                     Archivos que se sirven tal cual (favicon.svg, robots.txt, manifest e
│                               íconos de la PWA y la plantilla de sw.js)
├── src/
│   ├── api/                    Rutas del backend como constantes, un archivo por módulo
│   ├── assets/logos/           Logos oficiales (logo e ícono, en verde)
│   ├── components/             Pantalla, CifrasClave (tarjeta oscura), Esqueleto, EstadoError, Modal,
│   │                           Confirmar, Desplegable, Buscador, MenuAcciones, PestanasAdaptables,
│   │                           BurbujaNico, NicoEncabezado, AvisoMantenimiento y la tarjeta de /estado
│   ├── context/                SesionContext (sesión y tema), AvisosContext (alertas pendientes y
│   │                           notificaciones), AgenteContext (Nico AI) y NicoContext (su motivo)
│   ├── design-system/          Componentes, estilos y fuentes de Núcleo
│   ├── features/               Un módulo por carpeta; index.js es el registro
│   ├── hooks/                  useDatos (caché, precarga, invalidar), useCatalogos, useMonitoreo,
│   │                           useSalida, useAperturaQuieta, useMenuMovil, useIndicadorMenu,
│   │                           useLatido y useHealthCheck
│   ├── layouts/                MainLayout (menú lateral) y Encabezado (campana y avatar)
│   ├── pages/                  HomePage, el diagnóstico de /estado
│   ├── services/               Un servicio por dominio (cada uno con su bandera de
│   │   │                       mocks); config.js con pedir()
│   │   ├── api/                Cliente HTTP (client.js) y salud
│   │   └── mock/               datos.js (datos de ejemplo), handlers.js (endpoints simulados) y los
│   │                           de formatos, analítica, cuenta (2FA y solicitudes) y las consolas
│   ├── styles/                 fluido.css (tamaños que escalan con la ventana, los dos puntos de
│   │                           quiebre y los umbrales @container), global.css (marco y pantallas),
│   │                           movil.css (≤ 900 px), controles.css (controles y movimiento),
│   │                           bordes.css, menu-lateral.css, acceso.css y analitica.css
│   ├── utils/                  convertir.js (contrato → componentes), formato.js (fechas),
│   │                           mantenimiento.js (fetchApi y el aviso), tablasMovil.js, foto.js…
│   ├── App.jsx                 Rutas y protección por sesión y rol
│   └── main.jsx                Enciende la aplicación
├── index.html                  Página que abre el navegador
├── vite.config.js              Configuración de Vite
├── package.json                Comandos y programas necesarios
├── package-lock.json           Versiones exactas
├── .oxlintrc.json              Reglas de revisión
├── .env.example                Plantilla de configuración
├── README.md                   Este documento
├── node_modules/               Programas instalados, no se versiona
└── dist/                       Paquete final, no se versiona
```

## Comandos

Todos se ejecutan desde la carpeta principal del proyecto:

- `cp FrontEnd/.env.example FrontEnd/.env` — "crea la configuración local: API en `http://localhost:8000/api/v1` y datos simulados activos."
- `cd FrontEnd && npm ci` — "instala React, Vite y las herramientas; crea `node_modules/`."
- `cd FrontEnd && npm run dev` — "abre la web en `http://localhost:5173`; se detiene con `Ctrl+C`."
- `cd FrontEnd && npm run build` — "genera el paquete final en `dist/`; muestra `built in ...`."
- `cd FrontEnd && npm run lint` — "revisa errores; sin errores, con avisos conocidos en `nc-lib.js`, `AgenteContext.jsx`, `NicoContext.jsx` y `VisorHoja.jsx`."
- `cd FrontEnd && npm test` — "corre las 48 pruebas unitarias: caché de `useDatos`, fechas, niveles, tableros, tipos de área, Nico AI y acciones por lote."
- `cd FrontEnd && npm run preview` — "muestra el paquete final en `http://localhost:4173` después del build."

Abre `http://localhost:5173` y entra con cualquier correo y contraseña, por ejemplo
`yadira.salazar@grupoaltamira.mx` y `nucleo2026`. Si cambias el `.env`, reinicia
`npm run dev` para que Vite lo lea.

## Para profundizar

La explicación técnica completa está en [`Context/`](../Context/README.md),
pensada para el equipo y para asistentes de IA.

- [Contrato compartido de la API](../Context/api/contrato-api.md)
- [Estructura del frontend](../Context/frontend/estructura-frontend.md)
- [Guía de desarrollo local](../Context/instalacion/guia-desarrollo-local.md)
- [Decisiones tecnológicas](../Context/decisiones-tecnicas/stack-tecnologico.md)
