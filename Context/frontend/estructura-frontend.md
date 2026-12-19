# Estructura del frontend

## Tecnologías

- React 19.3.1 y React DOM 19.3.1.
- React Router (`react-router-dom` 7) para la navegación entre módulos.
- Vite 8.3.8.
- `lucide-react` 1.72.0 (versión fija) como única fuente de íconos ([lucide.dev](https://lucide.dev/icons/)).
- JavaScript con JSX.
- npm 11.16.0; `package-lock.json` fija el árbol instalado.
- Oxlint para análisis estático.

La aplicación se creó con el scaffolding oficial de Vite y se adaptó a la
estructura de Núcleo. La interfaz usa el sistema de diseño propio de
`src/design-system/` (copiado de `Docs/Mockups/fuente/`), sin librerías de UI externas.
Los íconos se importan de `lucide-react`, directo o con `<Icon name="…" />`, y la regla
`no-restricted-imports` de `.oxlintrc.json` marca como error otras librerías de íconos
(react-icons, Heroicons, Font Awesome, MUI, Tabler, Phosphor, Feather, Radix, Iconify,
Ionicons, Ant Design). Es el cliente web; la app móvil vive en `Mobile/` y comparte el
contrato de `Context/api/contrato-api.md`.

## Organización

```text
FrontEnd/
├── public/               # favicon.svg, robots.txt, manifest.webmanifest, íconos de la PWA y la
│                         # plantilla de sw.js (el build la completa), se sirven tal cual
├── src/
│   ├── api/
│   │   ├── <modulo>.js   # rutas del backend como constantes, un archivo por módulo
│   │   └── index.js      # punto único de importación
│   ├── assets/logos/     # logos oficiales e index.js que los exporta
│   ├── assets/nico/      # Nico del acceso (nico-asoma en 240/320/460/620/724 px) y del chat
│   ├── components/
│   │   ├── Pantalla.jsx       # encabezado + tarjeta de cifras + contenido
│   │   ├── CifrasClave.jsx    # franja oscura nc-ink (solo Monitoreo)
│   │   ├── EstadoError.jsx    # tarjeta de error con reintento
│   │   ├── AvisoMantenimiento.jsx  # alerta que bloquea la web en mantenimiento; solo «Aceptar» (recarga)
│   │   ├── BurbujaNico.jsx    # burbuja de Nico (≤ 900 px), solo con motivo, con su globo
│   │   ├── NicoEncabezado.jsx # Nico junto a la campana (> 900 px) con una conversación fuera de su pantalla
│   │   ├── Esqueleto.jsx      # esqueletos con la silueta real (tabla, fila, tarjeta, línea, bloque, gráfica)
│   │   ├── PestanasAdaptables.jsx  # pestañas (de filtro o de sección) o, si no caben, desplegable
│   │   └── HealthStatusCard.jsx
│   ├── admin/            # consola de administración (admin.<dominio>), se descarga aparte
│   ├── consola/          # consola de Nico AI (nicoai.<dominio>), se descarga aparte
│   ├── context/
│   │   ├── SesionContext.jsx  # usuario, login, logout y tema (la sesión va en la cookie)
│   │   ├── AvisosContext.jsx  # alertas pendientes y campana: notificaciones de alertas + avisos
│   │   ├── AgenteContext.jsx  # estado de Nico AI (puente, disponibles) y conversaciones
│   │   └── NicoContext.jsx    # motivo de la burbuja y del ícono del encabezado (NicoProvider)
│   ├── design-system/
│   │   ├── componentes/  # módulos ES (Button, Card, TrendChart…); index.js reexporta
│   │   ├── estilos/      # tokens de color, tipografía, espaciado y clases nc-*
│   │   └── fuentes/      # Plus Jakarta Sans 400–800
│   ├── features/
│   │   ├── index.js      # registro de módulos: ruta, título, página, sección, ícono y roles
│   │   └── <modulo>/     # acceso (con recuperar y solicitar acceso), panel, dispositivos
│   │                     # (lista y detalle), mediciones (Histórico), alertas, reportes
│   │                     # (formatos, versiones y PDF del servidor), analitica, agente,
│   │                     # umbrales, usuarios, areas (Organización), firmware (Cargar firmware),
│   │                     # organizaciones, solicitudes, perfil y notificaciones; los que abren
│   │                     # desde el menú traen `precarga.js` (y varios `datos.js` con sus consultas)
│   ├── hooks/
│   │   ├── useDatos.js        # (cargar, deps, { clave, … }) → { estado, datos, error, reintentar,
│   │   │                      # recargar, actualizar }; caché por clave explícita (useDatos.test.mjs),
│   │   │                      # precargar() e invalidar()
│   │   ├── useCatalogos.js    # catálogos compartidos de la sesión (cat-*) y ayudas que los invalidan
│   │   ├── useMonitoreo.js    # dispositivos + últimas lecturas + umbrales + alertas
│   │   ├── useSalida.js       # useSalida (menús y listas) y useCierre (modales): animación de salida
│   │   ├── useAperturaQuieta.js # al abrir un módulo termina sus animaciones de entrada (MainLayout)
│   │   ├── useMenuMovil.js    # CONSULTA_MOVIL (max-width: 900px): menú lateral como cajón
│   │   ├── useLatido.js       # GET /latido en producción: cada 15 s con la pestaña visible (detecta el
│   │   │                      # mantenimiento) y cada minuto oculta con sesión (Caddy cuenta conectados)
│   │   └── useHealthCheck.js
│   ├── layouts/
│   │   ├── MainLayout.jsx     # menú lateral por secciones y filtrado por rol
│   │   └── Encabezado.jsx     # título, búsqueda, menú de la campana y del avatar
│   ├── pages/HomePage.jsx     # diagnóstico de la API en /estado
│   ├── services/
│   │   ├── api/               # client.js (fetch y errores) y health.js
│   │   ├── config.js          # pedir(): peticiones con la cookie de sesión
│   │   ├── mock/              # datos.js, handlers.js, formatos.js, analitica.js, cuenta.js (2FA y
│   │   │                      # solicitudes), consola.js (admin) y nico.js (consola de Nico AI)
│   │   └── <dominio>.js       # auth, dispositivos, lecturas, alertas, umbrales,
│   │                          # reportes, formatos, usuarios, organizaciones, agente,
│   │                          # seguridad (auditoría, integraciones y descarga de CSV)
│   ├── styles/
│   │   ├── fluido.css         # tokens que escalan con la ventana (clamp) y los dos puntos de quiebre
│   │   ├── global.css         # marco de la app y piezas propias de las pantallas
│   │   └── movil.css          # celular y tableta (≤ 900 px)
│   ├── utils/                 # convertir.js, formato.js, formatDate.js, foto.js (foto_url → URL),
│   │                          # tablasMovil.js (data-label para tablas como tarjetas),
│   │                          # mantenimiento.js (fetchApi y detección del 503 con X-Mantenimiento)
│   ├── App.jsx
│   └── main.jsx
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── package-lock.json
└── vite.config.js
```

## Módulos y navegación

`src/features/index.js` exporta `modulos` (`ruta`, `titulo`, `Pagina`, `seccion`,
`icono`, `roles`) y `acceso`. `App.jsx` crea las rutas:

- `/acceso` va sin marco, a pantalla completa; pide el código de la verificación en dos pasos
  cuando la API responde `requiere_codigo`.
- `/recuperar` y `/restablecer?uid=&token=` (enlace del correo) son públicas, con el mismo
  marco que el acceso.
- Si la API responde 403 `segundo_factor_pendiente`, `services/api/client.js` lanza el evento
  `nucleo:segundo-factor-pendiente`; la sesión lo guarda y cualquier ruta lleva a `/perfil`
  hasta configurarla.
- `/` redirige a `/panel` si hay sesión y a `/acceso` si no.
- `/estado` muestra el diagnóstico de la API.
- El resto va dentro de `MainLayout` y exige sesión. Una ruta con `roles` devuelve al
  panel a quien no tiene el rol. Un módulo puede llevar además `permiso(usuario)`
  (`puedeVer(m, rol, usuario)`): `/agente` se oculta y se bloquea al OPER sin `acceso_agente`, como
  exige la API y la app (`puedeUsarAgente`).

El menú lateral se agrupa en Monitoreo (Panel, Dispositivos, Histórico, Alertas),
Análisis (Reportes y Analítica para ADMIN, SUPER y ANALISTA; Nico AI), Configuración (Umbrales;
Usuarios para ADMIN y SUPER; **Cargar firmware** solo para ADMIN) y Organización (`/organizacion`, pestañas Empresa | Áreas | Núcleos | Tipos con
la asignación de dispositivos, encargados y ESP de Nico, y los tipos de área; `/areas` redirige con `navegacion/Redirigir.jsx`). El administrador de plataforma solo ve
Plataforma › Organizaciones (`puedeVer` / `inicioDe`). Auditoría e Integraciones se mudaron a la
consola de administración. Histórico y Alertas tienen **Exportar CSV** con los filtros de la
pantalla. `/dispositivos/:num`, `/perfil`, `/notificaciones` y `/solicitudes/:num` (ADMIN y
ADMINPLAT, enlace del correo de una solicitud de acceso) no aparecen en el menú; perfil y
notificaciones se abren desde los menús del encabezado. `/solicitar-acceso` es pública, con el
marco del acceso; el acceso la enlaza con «¿Necesitas acceso? Solicita una cuenta» (igual que la app).

Las páginas públicas (acceso, recuperar, solicitar acceso) comparten `features/acceso/NicoAsoma.jsx`:
Nico asomado a propósito desde el borde del panel, que lo tapa por la derecha (la imagen ya viene recortada
ahí, por el ojo), centrado en vertical y con un desvanecido abajo. Mide el 70 % del alto de la ventana
(`clamp(300px, 70vh, 730px)`, o menos si el lema no deja lugar). `<picture>` con `srcSet` de cinco anchos
(240–724 px), `sizes` según el alto de la ventana y `fetchPriority="high"`; con ≤1000 px de ancho Nico se
oculta y la fuente es un GIF vacío, así que no se descarga. El panel del formulario es el `<main>` de la
página (también `/estado`). Los estilos propios de la web principal están en `styles/acceso.css`
(`html[data-sitio="principal"]`); el marco base y las consolas siguen en `global.css`.

**Acceso (`/acceso`, `features/acceso/AccesoPage.jsx`):**
- Lado izquierdo: logo, «PLATAFORMA IOT» y la frase forman un solo bloque centrado junto a Nico.
- Formulario: el botón mide `--control-alto`, igual que los campos; Correo con ejemplo «nombre@empresa.com».
  Errores junto a su campo (correo vacío o mal formado, contraseña vacía, código vacío; se quitan al corregir y
  el foco va al primero) y el del servidor sobre el formulario, en una región `aria-live`. Aviso «Bloq Mayús
  activado» bajo la contraseña (`getModifierState('CapsLock')`, en la fila de «¿Olvidaste tu contraseña?»,
  sin mover nada). Enviando, el botón dice «Entrando…» con un spinner, sin cambiar de ancho ni de color.
  No hay «Mantener sesión iniciada»: la API no recibe ese dato (la cookie y el token duran lo que fija la
  política, `NUCLEO_TOKEN_DIAS_SIN_USO`).
- Pie, en dos renglones fijos (`.acceso__pie-fila`, así ningún punto separador queda suelto): «© año Núcleo · Privacidad ·
  Soporte» y «App para Android (a `https://app.bynucleo.com`) · v<versión>» (`VITE_VERSION`, la misma del menú; el build va en el
  `title`). Privacidad y Soporte abren en pestaña nueva (`rel="noopener"`) `https://info.bynucleo.com/privacidad` y `/soporte`,
  páginas de la landing estática (`Landing/`). No genera scroll en escritorio (1280×720, 1440×900, 1920×1080) ni en 390 px.
  Ya no hay bloque de descarga ni botón negro.
- Movimiento: entra primero Nico (fundido + subida de 36 px, 640 ms), luego el lema y después el formulario,
  escalonado (`--i`, 70 ms entre pasos). Al iniciar sesión el formulario se desvanece (`is-saliendo`, 220 ms)
  y recién entonces navega: por eso `App.jsx` ya no redirige `/acceso` (lo hace `AccesoPage`, que sale de
  inmediato si ya había sesión al abrirla). Solo `transform` y `opacity`; con `prefers-reduced-motion` no hay animación.

## Pantallas de monitoreo

- **Panel:** franja negra de cifras y debajo las gráficas de temperatura, humedad y calidad del
  aire del dispositivo elegido en el encabezado (por defecto el primero en línea), con un único
  filtro de periodo Hoy / 7 días / 30 días para las tres. La franja muestra la última temperatura
  de ese dispositivo con su barra de rango de advertencia y de cuándo es la lectura, su humedad y
  su aire, y del alcance completo los dispositivos en línea y las alertas pendientes (con las
  críticas). El rótulo de la temperatura usa los mismos textos y tonos que la app según el nivel:
  «En rango» (`verde`), «Cerca del límite» (`advertencia`, ámbar) o «Fuera de rango» (`peligro`),
  seguido del rango de advertencia (`advertencia_min – advertencia_max`), no del de peligro.
  `CifrasClave` acepta los tonos `verde`, `advertencia`, `peligro`, `tenue`, `apagado` y `claro` (el Panel agrega `azul` para la humedad en `graficasPanel.css`). Se actualiza cada 30 s y con el canal en vivo (`useMonitoreo`). En escritorio franja y
  gráficas se reparten el alto sin scroll; las tres conservan su subtítulo de resumen. Abre sin peticiones repetidas: las alertas vienen de `AvisosProvider`,
  los umbrales de `useMonitoreo` y `AgenteContext` solo pide el estado de Nico dentro de `/agente`.
  Las tres gráficas son propias del Panel (`features/panel/GraficaPanel.jsx`, `graficasPanel.css`
  y `utilidadesGraficas.js`; el Detalle de dispositivo las reutiliza (ver abajo) y Umbrales sigue con
  `GraficaAjustable`/`TrendChart`). La tarjeta completa (título, resumen, leyenda y gráfica) es
  `TarjetaGrafica`, exportada de `GraficaPanel.jsx` para las dos pantallas. Temperatura va arriba a todo el ancho y humedad y aire abajo, lado a lado (filas
  de igual alto, sin scroll en escritorio); en ≤900 px se apilan. Usan los puntos de
  `/lecturas/serie/` tal cual (promedio, mínimo y máximo por hora; por día en 30 días: a lo más
  168 puntos, sin muestreo). Lo común a las tres:
  - **Subtítulo** con el resumen del periodo (promedio ponderado por muestras, mínimo y máximo
    reales): «Prom 19.8 °C · mín 16.9 · máx 20.9», «Prom 54.2 %HR · mín 45.3 · máx 65.3» y
    «Prom 540 ppm · pico 728». El umbral está en la leyenda y en el tooltip.
  - **Eje y** = rango de los datos + 10 % de margen (rango mínimo 2 °C, 5 %HR o 60 ppm para que una
    serie plana no se exagere), con marcas redondas dentro de él y 44 px de margen en las tres.
    Una línea de umbral solo se dibuja si cae en la vista; si no, el umbral más cercano de cada lado
    va como píldora en el borde («Peligro 28 ↑», «Peligro 10 ↓»). Vocabulario de las píldoras:
    «Advertencia N» y «Peligro N».
  - **Eje x de tiempo con huecos comprimidos:** cada tramo continuo ocupa su parte proporcional y un
    hueco de más de 1.5 intervalos se reduce a un corte fijo (línea punteada, dos rayitas sobre el
    eje y la píldora «⋯ 8 días sin lecturas», o solo «⋯ 8 días» si no cabe). Las fechas se calculan
    por tramo y no caen sobre los cortes; el último dato queda al final de la serie con el mismo
    marcador «actual» en las tres (punto de 4 px con aro de la superficie).
  - **Cursor sincronizado** (`useCursorPanel`): pasar el mouse o tocar una gráfica marca la hora en
    las tres (cada una toma su intervalo más cercano) con línea vertical, punto y tooltip: hora,
    valor y nivel en texto («21.6 °C · normal», «Pico 910 ppm · advertencia»), rango del intervalo y
    umbral. Se quita al salir o 2.5 s después de soltar; sin transición con `prefers-reduced-motion`.
  - **Un color por variable** en todo el Panel: temperatura la escala azul→rojo, humedad azul
    (`--chart-series-2`), aire verde (`--chart-ok`) con ámbar y rojo por nivel. La banda de cifras usa
    los mismos: humedad `tono-azul` en rango, aire `verde`, y `advertencia`/`peligro` por nivel.
  Codificación de cada una:
  - **Temperatura:** línea del promedio con un degradado vertical anclado a los valores del umbral
    (`gradientUnits="userSpaceOnUse"`, 0 % en `peligro_min`, 50 % en el medio, 100 % en
    `peligro_max`): azul → celeste → verde → naranja (72 %) → rojo, así un valor tiene el mismo color
    con cualquier zoom. Los tonos sin token están en `graficasPanel.css` (`--gp-*`, uno por tema).
    Área desvanecida desde la línea (máscara por área), escala de 2 px junto al eje y leyenda
    `▬ mín–máx °C`. Líneas de peligro.
  - **Humedad:** franja de confort (rango de advertencia, velo leve con borde punteado, recortada a la
    vista; la leyenda dice «Confort 40–65»), sombra del mínimo–máximo de cada intervalo, línea del
    promedio y puntos ámbar/rojos donde un intervalo salió del confort o del peligro. Líneas de peligro.
  - **Calidad del aire:** columna fina flotante por intervalo (la mitad del espacio, máx. 10 px) del
    mínimo al pico, con una marca discreta en el promedio, coloreada por el nivel del pico (normal
    `--chart-ok` al 45 %, advertencia `--chart-warn`, peligro `--chart-danger`). Líneas de
    advertencia y peligro (sin los mínimos en 0).
  Si el título y la leyenda no caben en un renglón (tarjeta de media columna con la ventana
  angosta, ~900 px) la leyenda baja bajo el resumen en vez de encimarse al título, y en `baja` el
  resumen de esas tarjetas angostas cede su renglón (`@container gcabecera`) para no dejar la
  gráfica sin alto.
  Con poco alto el tooltip va en un renglón; el estado sin lecturas y el aviso «Sin lecturas
  recientes · se muestran hasta…» no cambian.
- **Detalle de dispositivo** (`/dispositivos/:num`, `features/dispositivos/DetalleDispositivo.jsx`,
  `TarjetaSensores.jsx`, `detalleDispositivo.css`): la franja de cifras (variable en peor estado grande,
  las demás a la derecha), la ficha del equipo (renombrar solo ADMIN) y el cuerpo en dos columnas:
  - **Gráficas (2/3):** las mismas tarjetas del Panel (`TarjetaGrafica`: color por variable, eje
    ajustado, píldoras de umbral, huecos comprimidos, resumen «Prom · mín · máx» y leyenda) con **un solo
    filtro Hoy / 7 días / 30 días** en el encabezado (junto a «Editar umbrales») y el cursor
    sincronizado de las tres (`useCursorPanel`). Solo se dibujan las variables que el equipo mide (las que
    traen sus últimas lecturas): con 3, temperatura a todo el ancho y humedad y aire debajo; con 2,
    lado a lado; con 1, a todo el ancho; sin lecturas, un estado vacío. Las series se piden juntas con la
    clave de caché `dispositivo-series`. En la tarjeta de media columna el título no se parte y la
    leyenda baja bajo el resumen si no cabe.
  - **Derecha (1/3):** Sensores (cuadrícula por sensor: ícono, nombre y función, estado; sus fechas de
    calibración, acondicionamiento y puesta en servicio en renglones completos debajo, así nada se monta;
    firmware al pie) e Intervalo de muestreo (solo con permiso y conexión). En `baja` (≤820 px de alto) se
    compactan para que todo se vea sin scroll: Sensores cede el resumen y la función, Intervalo la
    etiqueta (queda para lectores de pantalla) y humedad y aire ceden el resumen (regla de `graficasPanel.css`, la misma del Panel).
    El resumen de Intervalo («Cada 120 s», ya en la ficha) solo se ve con el aviso «Intervalo guardado».
  - Con la columna de contenido de 529 a 850 px (ventana de 901 a ~1150) las gráficas pasan arriba y
    Sensores/Intervalo debajo, y la página puede desplazarse (rango del Perfil); en ≤900 px todo se apila.
  Se conservan el aviso «Sin conexión», los estados vacíos y de error y guardar el intervalo.
- **Histórico** (`/mediciones`): sin gráfica. La franja de cifras da máximo, mínimo y promedio del
  periodo; la tabla ocupa todo el ancho con el histórico real del periodo por páginas («Cargar
  más») y el CSV exporta dispositivo, variable y periodo elegidos. Con el contenido ≤528 px la tabla
  pasa a una lista (`ui-lecturas-lista`: hora, fecha, ícono del estado y las tres variables).
- **Alertas:** atender o descartar exige una **nota** (5 a 500 caracteres, igual que la API:
  «¿Qué se hizo para atenderla?» o por qué se descarta); la nota se ve después en las resueltas.

- **Usuarios:** filtro por rol con `PestanasAdaptables` (pestañas de filtro con contadores que pasan
  a un desplegable si no caben en la barra); rol y búsqueda viajan en la URL enmascarada
  (`history.state.masked`).
- **Barras de tabla:** el filtro, el buscador y los selects van dentro de la tarjeta de la tabla, en
  una fila de 36 px (`size="sm"` en `Tabs`, `Buscador` y `Desplegable`).

### Pestañas: sección vs. filtro

Las pestañas (`Tabs`, cápsula con indicador deslizante) tienen dos formas, según lo que cambian:

1. **De sección.** Cambian la página o sección entera (otras tarjetas, otro contenido). Van **integradas
   en el contenido**, no en una franja suelta entre la banda de cifras y las tarjetas: en la fila superior
   de la **primera tarjeta** de cada sección, a la izquierda, con el título y el subtítulo de la tarjeta
   debajo (y sus acciones, si las hay, a la derecha de esa fila). Llevan ícono (`icon`) y se usan con
   `PestanasAdaptables` (desplegable si no caben). La tarjeta es el mismo elemento en todas las secciones
   para que la barra no salte de lugar y la pastilla se deslice. Referencia: Organización
   (Empresa · Áreas · Núcleos · Tipos, componente `TarjetaSecciones` en `AreasPage.jsx`).
2. **De filtro.** Filtran una sola lista o tabla. Van **dentro** de la tarjeta de esa lista, en la misma
   fila que sus acciones (CSV, buscador, selects, botones), con `size="sm"` y **sin ícono**. Se usan con
   `PestanasAdaptables`: si no caben en el espacio que les deja la barra, pasan a un desplegable con las
   mismas opciones («Pendientes (3)»). Referencia: Alertas (Pendientes · Atendidas · Descartadas · Todas + CSV).

**Contador:** el mismo en las dos formas, `count` en el ítem: una burbuja discreta y neutra. Solo se pinta
en verde de acento cuando el número pide atención, y eso lo declara la página con `atencion: true`
(p. ej. `atencion: pendientes > 0`; con 0 queda neutra). El `aria-label` incluye el número
(«Pendientes (3)»); `Tabs` lo arma solo si el rótulo es texto.

**No son pestañas de navegación ni de filtro** y se quedan como están: el tema Claro/Oscuro
(encabezado y Mi perfil), `PeriodFilter` (Hoy/7/30), la vista Lista/Tarjetas de Dispositivos, la
variable de la vista previa de Umbrales, las páginas de un tablero y los controles internos de un
editor (Hoja/Tarjetas, Agregar/Tarjeta/Lienzo).
- **Umbrales:** vista previa por variable con las lecturas reales de 24 h (o «Ejemplo»), la banda
  en vivo mientras se edita y los tramos fuera de rango marcados. Cada umbral dice «Del tipo «X»» o
  «Personalizado» (`personalizado`, `tipo_area_nombre`) y «Volver al tipo» lo regresa a los rangos
  del tipo de su área (`POST /umbrales/{num}/volver-al-tipo/`); un ajuste a mano lo marca
  personalizado.
- **Organización › Áreas y Tipos** (`features/areas/`): el formulario del área lleva tipo y
  descripción. Al guardar un área con un tipo nuevo, un diálogo cuenta lo que pasa (llama a
  `GET /areas/{num}/alcance-tipo/`): «N se actualizan · M personalizados se conservan», con la casilla
  «Aplicar también a los M personalizados» (desmarcada; el PATCH manda `aplicar_personalizados` y
  responde `herencia`). La pestaña Tipos (`TiposArea.jsx`) lista el catálogo global (solo lectura,
  se duplica) y los propios, con áreas y núcleos que los usan, y su editor muestra los cuatro
  límites por variable con validación contra el rango físico de la variable; un tipo se archiva
  (y se restaura), no se borra. Solo el ADMIN asigna y edita; el SUPER solo cambia el ESP de Nico de su área.
- **Organización: diseño de las pestañas** (2026-12-12, `AreasPage.jsx`, `areas.css`): fichas con la
  etiqueta arriba y el valor abajo, separadas por `--linea`; cada dato una sola vez.
  - **Empresa:** «Datos de la empresa» es una ficha en dos columnas (el nombre a todo el ancho; una
    columna si la tarjeta mide ≤420 px, `@container datos`). Ya no lista las áreas (repetía la pestaña
    Áreas): debajo va «Configuración de las áreas», solo con lo que falta (áreas sin tipo, sin supervisor
    o sin ESP de Nico, con sus nombres) y cada renglón lleva a la pestaña donde se resuelve; sin
    pendientes, una línea «Todas las áreas tienen tipo, supervisor y ESP de Nico». «Marca en reportes»
    usa la misma ficha para logo y color bajo la hoja de muestra.
  - **Áreas:** cada tarjeta lleva el nombre, una línea con tipo · núcleos · usuarios (sin los recuadros
    de cifras), la descripción solo si existe y al pie, con separadores, Supervisor y ESP de Nico.
  - **Núcleos:** la tabla es de texto plano (Dispositivo, Área, Operador, Estado); el ESP de Nico se marca
    con «Nico» junto al área de ese núcleo. Un lápiz por fila abre «Asignar» (`AsignarNucleo`): el ADMIN
    cambia área, operador y ESP de Nico; el SUPER solo ve el lápiz en los núcleos de su área que pueden ser
    ESP (`puente_ia`) y solo cambia esa casilla. Al guardar se aplican área → operador → ESP en ese orden con
    un solo aviso (`guardarNucleo`). Sin filas editables no hay columna de acción. De 529 a 760 px de
    contenido el estado queda como punto de color; en ≤528 la tabla pasa a tarjetas y el lápiz va arriba a
    la derecha.
  - **Tipos:** «Archivar» pasó al menú «⋯» del detalle (rojo solo dentro del menú); Editar y Duplicar
    siguen como botones secundarios.

## Analítica

`/analitica` (`features/analitica/`): entra a una cuadrícula de tarjetas con miniatura (propios y de
Núcleo); cada tablero tiene páginas, filtros, filtro cruzado, zoom,
editor en rejilla, exportación a CSV, PNG y PDF y envío por correo. Detalle en
[Analítica](../analitica/analitica.md).

## Campana y notificaciones

`AvisosContext` junta en una sola lista, de la más reciente a la más vieja, las notificaciones de
alertas de medición (`/notificaciones/`; lo leído se recuerda en `localStorage` porque el contrato
no lo guarda) y los **avisos** de dispositivos, usuarios, reportes y Nico AI (`/avisos/`, que sí
traen `leido` y se marcan con `/avisos/marcar-leidos/`). El canal en vivo trae `aviso.nuevo` solo a
su destinatario. Los avisos se piden de 50 en 50 (`page_size`); el contador sin leer sale de
`/avisos/conteo/` (cuenta también los no cargados) y `/notificaciones` trae más con «Cargar más».
La campana del encabezado muestra los últimos y `/notificaciones` los separa en pestañas, solo de
los tipos que la cuenta recibió. El administrador ve como notificación cada alerta de su organización.

## Burbuja de Nico

El estado de Nico fuera de su pantalla lo lleva `context/NicoContext.jsx` (`NicoProvider` en
`MainLayout`, dentro de `AgenteProvider`, que está por encima del `<Outlet />`): respuesta pendiente,
motivo vigente y globo corto. Se pinta distinto según el ancho y **solo cuando hay motivo**:

- **Escritorio (> 900 px): ícono en el encabezado** (`components/NicoEncabezado.jsx`, dentro de
  `layouts/Encabezado.jsx`, a la izquierda de la campana; sin motivo no se pinta ni deja hueco). Es el
  círculo con la cara de Nico de la medida de la campana (`.nc-iconbtn`, `--control-alto`, mismo borde
  y fondo). Motivos únicos, y solo fuera de `/agente`: «Nico está respondiendo…» (anillo verde que
  respira), «Nueva respuesta de Nico lista» (punto verde) y «Nico no pudo responder» (punto ámbar). Los
  avisos NICO y las alertas **no** son motivo: se quedan en la campana y el menú lateral. El texto sale
  en un globo **debajo** del ícono, una vez por motivo, y se oculta a los 6 s; también va en
  `aria-label`/`title`. Tocarlo abre `/agente` con la conversación. Entra y sale con escala y fundido
  (`useSalida`, clase `is-saliendo`; solo `transform`/`opacity`; sin animación con «reducir
  movimiento»). No hay burbuja flotante en escritorio. Las consolas (`ConsolaLayout`, `AdminLayout`) no
  montan `NicoProvider`: `useNico()` es `null` y no se pinta nada.
- **Web chica (≤ 900 px, también PWA): burbuja flotante** (`components/BurbujaNico.jsx`, 48 px,
  abajo a la derecha, sin cambios) con prioridad respuesta lista sin ver > respuesta en curso > aviso
  NICO sin leer > alertas pendientes, con el contador de alertas pendientes del menú y el globo a su
  izquierda. Se oculta con el cajón del menú o un modal abierto.

Usa lo que ya hay, sin endpoints nuevos: `pensando` y `conv` de `AgenteContext` (la petición vive en el
marco y no en la página, así que sigue viva y la respuesta llega aunque se cambie de módulo; si llega
fuera de `/agente` queda «lista» hasta abrirlo), los avisos NICO sin leer de `AvisosContext` (`/avisos/`
y `aviso.nuevo` en vivo) y sus alertas `pendientes`. Textos del globo: «Nueva respuesta de Nico lista»,
«Nico está respondiendo…», «Nico no pudo responder», «Nico: Núcleo A-01 se quedó sin conexión»,
«Alerta pendiente: Núcleo T-02 · temperatura», «3 alertas pendientes · 1 crítica» (los tres últimos solo
en web chica). Tocar abre `/agente`, y con aviso lo marca leído o con alertas envía «Resume mis alertas
pendientes». El globo vive en una región `aria-live="polite"`. Mismas reglas y textos que la app
(`Mobile/src/utils/motivoNico.mjs`) en la web chica.

## Web instalable (PWA)

`public/manifest.webmanifest` (nombre «Núcleo», `display: standalone`, íconos 192, 512 y maskable,
colores del tema claro y oscuro) y `index.html` (`viewport-fit=cover`, `theme-color`, ícono de
Apple) hacen la web instalable; las zonas seguras (`env(safe-area-inset-*)`) cuidan el marco
instalado. `public/sw.js` es una plantilla: el plugin `pwa()` de `vite.config.js` la completa al final
del build con la versión, la marca de tiempo y la lista de `/assets/*`. El service worker guarda
solo el armazón (index, assets, íconos) para abrir sin red y mostrar la tarjeta «Sin conexión»;
**nunca** guarda `/api/`, `/ws/`, `/admin/` ni `/static/`, así que no hay datos viejos. El armazón se
pide primero a la red, de modo que un despliegue nuevo entra sin bucles y sin dejar la web en blanco.
Se registra solo en producción (`main.jsx`, 2 s después de cargar) y sirve igual en `admin.` y
`nicoai.` (mismo build). Caddy manda `sw.js` y el manifest con `no-cache`.

## Foto de perfil

En Mi perfil (`features/perfil/FotoPerfil.jsx`) cada quien sube o quita la suya (`POST` / `DELETE
/auth/foto/`); el servidor la recorta a 256×256 WebP. `utils/foto.js` resuelve `foto_url` contra
la URL de la API y `Avatar` muestra las iniciales si no hay o no carga. La usan el encabezado, las
listas de usuarios y las consolas.

## Sistema fluido de estilos

`styles/fluido.css` (se importa antes que `global.css` y `movil.css`) redefine los tokens del design
system con `clamp()`: tipografía, espacios, radios, ancho del menú, márgenes, alto de controles y
filas, cifras de la franja negra y alto de las gráficas se interpolan entre 360 px (celular) y
1920 px (PC) de ancho, y entre 700 y 1100 px de alto para que el escritorio quepa sin scroll; lo
que depende de los dos ejes toma el menor. En una PC grande los valores son los originales. La
fórmula está al inicio del archivo.

Solo quedan **dos puntos de quiebre con nombre** (no hay otros `@media` de ancho, como los viejos
560 o 1200 px):

- `movil` = `(max-width: 900px)`: el menú lateral pasa a cajón (☰) y la página hace scroll completo
  (`CONSULTA_MOVIL` de `hooks/useMenuMovil.js` debe coincidir).
- `baja` = `(min-width: 901px) and (max-height: 820px)`: escritorio bajo; se ocultan textos
  secundarios (también la versión bajo la tarjeta del usuario del menú) y Panel, Umbrales, detalle
  de dispositivo y panel de la consola de administración se compactan para caber sin scroll. El
  menú lateral se desliza si sus grupos no caben.

**Escritorio sin scroll:** desde 901 px ni el documento ni la columna `.app__main` se desplazan;
solo las listas y tablas largas, dentro de su tarjeta. Las excepciones son Mi perfil de 901 a
~1150 px (es un formulario; decisión del usuario) y lo que no quepa en `baja` (p. ej. Umbrales a
901–1024 × 720, que desplaza `.app__main` como mucho 40 px).

Lo demás responde al ancho de su contenedor: rejillas `repeat(auto-fit, minmax(min(100%, X), 1fr))`,
`@container cifras` (720 px: la cifra principal en su renglón; 520 px: de dos en dos) y
`@container contenido` (720 px: las acciones del encabezado bajan; 528 px: tablas como tarjetas con
`data-label` de `utils/tablasMovil.js`, filtros y formularios en una columna). Entre 528 y 1150 px de
`contenido` cada pantalla tiene sus propios umbrales (ocultar columnas secundarias, compactar
filtros, pasar Umbrales a 2 columnas a 730…); la lista completa, en orden, está en el comentario
inicial de `fluido.css`. Hay además contenedores propios: `umbral` (290 px), `intervalo` (270 px),
`chat` (por ancho 560/420 y por alto 820/700/620), `notificaciones` (consola Nico, 600 px) y
`alertas` (consola admin, 560 px).

**Tablas angostas:** las columnas se nombran con una clase por columna (`ui-admin-col--<columna>` en
las consolas, `ui-nucleos-col--<columna>` en Núcleos…) y los anchos y lo que se oculta van por clase,
no por posición. Las tablas de admin usan anchos fijos desde 621 px de contenido y ocultan columnas
secundarias en 529–1000; en **529–620** usan su ancho natural con scroll horizontal: la primera
columna (nombre, persona, equipo o fecha) y la de acción quedan fijas (`position: sticky`) y una
sombra en el borde (más un degradado junto a la acción) avisa que hay más. En **≤528** todas las
tablas son tarjetas.

**Accesibilidad y contraste** (tokens en `design-system/estilos/colors.css`, iguales en claro y
oscuro salvo donde se dice):

- `--accent-contrast` es verde oscuro `#0B4128` (no blanco): texto e íconos sobre el verde de marca
  `--accent` y `--accent-hover` pasan de 2.3:1 a ≥4.5:1. `--accent-contrast-soft` es ese verde al 94 %.
- `--accent-hover` en claro es `#4BD08F` (más claro, como en oscuro), para que el texto oscuro siga
  contrastando al pasar el mouse.
- `--accent-thumb` (blanco) es la perilla del interruptor encendido, que no es texto.
- `--success-contrast` es el texto sobre `--success` (pestañas y chips activos en claro): blanco en
  claro, `#0B4128` en oscuro.
- `Input` y `Select` generan un `id` con `useId` si no lo reciben y la etiqueta (`Field`) lo apunta
  con `htmlFor`. Todo `Input type="password"` trae el botón de mostrar u ocultar la contraseña
  (`.nc-input__ver`, `aria-pressed`, ícono `eye`/`eye-off`; se oculta el ojo propio de Edge). Un
  campo de solo lectura termina en «…» si no cabe y lleva el valor completo en `title`.
- `Desplegable` acepta `ariaLabel` y `title` para el botón (para controles que en una
  barra angosta quedan solo con su ícono).

**Movimiento:** las salidas usan `useSalida` (menús y listas) y `useCierre` (modales) con la clase
`is-saliendo`; `Tabs` tiene indicador deslizante. Todo respeta `prefers-reduced-motion`.
Tokens, patrones y esqueletos en «Movimiento y carga» (más abajo).

Cada pantalla ocupa la altura de la ventana: las tarjetas que llenan el resto llevan
`nc-grow` y solo las listas y tablas largas hacen scroll dentro de `nc-scroll`, con el
encabezado de la tabla fijo.

Las gráficas toman el alto libre de su tarjeta con `components/GraficaAjustable.jsx`: por debajo de
170 px pasa `tooltipFijo={false}` a `TrendChart` (el tooltip solo aparece al pasar el mouse, en un
renglón). `TrendChart` coloca las etiquetas Máx/Mín del umbral por dentro si por fuera chocarían,
las quita si no hay alto para las dos y no dibuja eje negativo para variables que no bajan de 0.

`TrendChart` acepta `fueraDeRango={{ min, max }}` para pintar en `--chart-danger` los tramos y
puntos que quedan fuera de una banda (vista previa de Umbrales); las `bandas` aceptan `color` y
`opacidad` para usar los tonos `--chart-*` en los rellenos.

`design-system/componentes/charts` reúne las gráficas reutilizables: `TrendChart` (series múltiples,
comparativa punteada y bandas), `BarChart` (vertical u horizontal, meta y selección; opcionales `colorBarra(d, i)` para pintar cada barra según su estado y `meta.etiqueta` para el texto de la píldora, que usa el informe formal), `StackedBarChart`,
`Heatmap`, `ScatterChart`, `Histogram`, `MatrixChart`, `Gauge`, `DonutChart`, `KpiTile` y
`RankingList`. Todas usan tokens, `useWidth` (`ResizeObserver`), `role="img"` con resumen y, cuando
aplican, `seleccion` + `alSeleccionar({dimension, valor})` con atenuado del resto y
`ChartTooltip` de `charts/comun.js`.

### Cargar firmware (`/firmware`, solo ADMIN)

`features/firmware/` (`FirmwarePage.jsx`, `useCargaFirmware.js`, `firmware.css`): graba un ESP32 por USB
con Web Serial, con la misma lógica de la consola de administración (`admin/esp/placa.js`, que no cambia)
y `services/flasheo.js` → `flasheo.organizacion` (rutas `/dispositivos/flasheo/…`, `api/firmware.js`); la
consola sigue con `flasheo.*` y sus rutas `/consola/flasheo/…`. La lista del selector «Dispositivo» son los
dispositivos de su organización que no están de baja. Sin franja de cifras: la tarjeta «ESP32»
lleva «Conectar ESP32» y los datos de placa, Núcleo y MicroPython; tarjeta «Cargar firmware» (modo como opción de
tarjeta: «Instalación completa» o «Solo actualizar Núcleo», Wi-Fi, respaldo, «Solo llave de Nico AI»),
barra de avance y registro (que se pega al último paso). Avisos y campos entran y salen con
`useSalida` (`Presencia`). Estados vacíos: navegador sin Web Serial y celular («usa una computadora con
Chrome o Edge»). Escritorio sin scroll de la página; el registro y la tarjeta hacen scroll por dentro.

**Dispositivos para ADMIN** (`features/dispositivos/DispositivosPage.jsx`, `dispositivosAdmin.css`): la
tabla agrega la columna «Firmware» (versión del equipo y «Al día» / «Actualizar a vX», oculta con el
contenido angosto) y la acción pasa a un menú «…» con Ver detalle, Poner en mantenimiento / Reactivar,
Cargar firmware y Dar de baja (con confirmación). El código MQTT ya se veía bajo el nombre. No se trae de
la consola lo exclusivo de plataforma: todas las organizaciones, publicar firmware, activar o quitar la
OTA por equipo y la OTA masiva (política). Los demás roles ven lo mismo de siempre.

### Controles de barra: misma altura y borde

Todo lo que convive en una fila de herramientas (Desplegable/Select, Buscador, Input, `Tabs` y
`PestanasAdaptables`, `PeriodFilter`, Lista | Tarjetas, chips y botones secundarios de barra) se lee como
una familia: mismo alto, borde, fondo, radio (cápsula) y letra. Vive en `styles/controles.css` y solo
aplica a la web principal (`html[data-sitio="principal"]`, lo pone `main.jsx`); las consolas no cambian.

| Token | Valor | Uso |
| --- | --- | --- |
| `--control-alto` | 40–44 px fluido por alto (44 en `movil`) | encabezado (selector, periodo, campana, avatar) y formularios |
| `--control-alto-sm` | 36 px (40 en `movil`) | barras dentro de una tarjeta (`size="sm"`) |
| `--control-relleno` | 3 px | hueco entre la cápsula de pestañas/periodo y su pastilla |
| `--control-borde` | `--borde-fuerte` (#969C91 claro · #575E5A oscuro) | borde de todos los controles |
| `--control-fondo` | `--superficie-2` (#F3F4F0 · #202323) | fondo de todos los controles |
| `--control-letra` / `-md` / `--control-peso` | 13 px / 14 px / 500 | letra de `sm` / tamaño normal |

- Una pantalla no fija alturas ni bordes propios a estos controles: usa `size="sm"` en la barra de una
  tarjeta (también `Tabs`, `PeriodFilter` y `Select`) y el tamaño normal en el encabezado. La cápsula de
  `Tabs`/`PeriodFilter` mide lo mismo por fuera que el buscador (la opción = alto − 2 × relleno − borde).
- El borde es sutil (≈2.8:1 en claro, ≈2.6:1 en oscuro) y el fondo `--superficie-2` completa la pista del
  campo; el realce queda para hover (`--border-strong`), foco (anillo verde) y elegido (pastilla).
- En el celular los campos de texto conservan 16 px para que iOS no haga zoom.

**Select y Desplegable** (`components/Desplegable.jsx`; `Select` es el mismo con la forma de evento del sistema de
diseño): el botón es un `nc-input` (misma altura y borde que el resto de la barra, `size="sm"` para barras de tarjeta),
texto con «…» y chevron que rota al abrir. La lista flota con superficie del tema, filo `--linea` y `--sombra-flota`,
scroll interno (máx. 280 px, o menos si la ventana no da), y se abre hacia arriba si abajo no cabe y alineada a la
derecha si se saldría de la pantalla (en el celular nunca pasa del ancho). Opciones: hover suave, anillo de foco solo
con teclado (`is-teclado`), la elegida en `--accent-soft` con check. Teclado: flechas, Inicio, Fin, Enter, Escape (devuelve
el foco al botón) y Tab. Props nuevas, todas opcionales: `buscar` (caja de búsqueda sin acentos dentro de la lista; sola
con más de 8 opciones en la web principal, `buscar={false}` la quita), `placeholderBusqueda` y, en cada opción, `grupo`
(encabezado cuando cambia entre opciones consecutivas). `MenuAcciones` también abre hacia arriba si no cabe y se recorre
con flechas.

### Movimiento y carga

Tokens (`design-system/estilos/spacing.css` y `colors.css`); las reglas viven en `styles/controles.css` › «Movimiento»
y solo aplican a la web principal. Ahí `--duration-fast/base/slow` valen lo mismo que `--mov-*`, así lo que ya usaba
los viejos sigue el mismo ritmo; las consolas conservan 120/200/320.

| Token | Valor | Uso |
| --- | --- | --- |
| `--mov-rapido` | 140 ms | hover, color/fondo, presionado, salida de menús, tooltip |
| `--mov-base` | 220 ms | entrada de menús, listas y popovers; salidas de modal y aviso; pastilla de pestañas |
| `--mov-lento` | 320 ms | entrada de modales, hojas y avisos |
| `--ease-entrada` | `cubic-bezier(.16,1,.3,1)` | todo lo que aparece (desacelera, sin rebote) |
| `--ease-salida` | `cubic-bezier(.4,0,1,1)` | todo lo que se va (acelera) |
| `--sombra-flota` | claro y oscuro | menús, listas, modales, tooltips y avisos (única sombra de capa flotante) |
| `--skel-brillo` | blanco 70 % claro · 5,5 % oscuro | brillo del esqueleto |

- Abrir un módulo no anima su contenido (decisión del usuario, 2026-12-16, como en TMO): sin caché se ve el
  esqueleto y luego el contenido ya en su lugar; con caché, el contenido de una vez. `useAperturaQuieta` (en
  `MainLayout`, por `pathname`) termina con `Animation.finish()` toda animación CSS de entrada que nace en `<main>`
  hasta que no queda esqueleto (`.nc-skel`, `.ui-cargando-seccion`, `aria-busy` + `aria-label` «Cargando…») durante
  3 cuadros (tope 5 s). Después, lo que cambia por interacción sí se anima (filas nuevas al filtrar o cambiar de
  pestaña, detalle elegido, menús, modales). Las cascadas de `.app__main > *`, `.ui-fila > *` y filas siguen en CSS
  para esas interacciones; no hace falta quitarlas módulo por módulo.
  Tampoco se suelta mientras quede una carga con esqueleto de `useDatos` en curso (`hayCargasVisibles()`), así un
  módulo sin esqueleto propio no repite sus cascadas al llegar los datos.
- Paso de esqueleto a contenido: si el módulo pasó por una espera, lo que entra a `<main>` en su lugar aparece con
  un fundido de 180 ms (solo opacidad, WAAPI; como `useAparece` de TMO); con caché aparece de una vez.
- Sin pantallas en blanco: los módulos comparten un `<Suspense>` estable alrededor del `<Outlet>` (MainLayout); al
  navegar se queda el módulo anterior mientras baja el trozo nuevo y, al recargar, se ve `EsperaModulo`
  (encabezado y tarjeta en esqueleto; con la franja solo en Monitoreo, `CON_CIFRAS`). Tras entrar, en reposo, se baja el código de todos los módulos del
  menú. La banda `CifrasClave` acepta `cargando` (esqueletos con el mismo número de cifras que la final) y el
  encabezado reserva el renglón del eyebrow mientras llega el nombre de la organización (`''`; se recuerda en
  `sessionStorage`). Notificaciones, el detalle de dispositivo y Cargar firmware tienen esqueleto con la silueta
  completa.
- Menú lateral compacto: el ancho cambia en 240 ms. Mientras tanto `MainLayout` pone `html[data-menu-animando]`
  (lo quita al `transitionend`, tope 400 ms, y lanza `nucleo:menu-listo`): la píldora verde sigue al menú sin
  transición propia (ancho = menú − 2 × su relleno) y lo que se redibuja según su tamaño usa `ObservadorTamano`
  (`design-system/componentes/core/nc-lib.js`: `useWidth` de todas las gráficas, `GraficaPanel`, `GraficaAjustable`,
  lienzo de Analítica, hojas de Reportes, barra de Reportes, inicio de Nico AI, detalle de Alertas), que espera ese
  evento y mide una sola vez en lugar de redibujar en cada cuadro. Con la ventana sigue en vivo.
- Solo `transform` y `opacity` se animan; color y fondo, con transición corta. Sin `transition: all` (chips, pestañas
  y barra de pestañas listan sus propiedades) ni animaciones infinitas de `box-shadow` o `background-position`: el
  halo de la alerta crítica late con un `::after` en `transform`/`opacity`. `useSalida.DURACION_SALIDA` = 220 ms
  (= `--mov-base`). Con `prefers-reduced-motion` no hay animaciones, transiciones ni espera de salida.
- Entradas: lista/menú/popover/aviso breve = fundido + desplazamiento de 6 px y escala 0,98 desde el botón
  (`mov-lista-entra`, o `-arriba` con `is-arriba`); modal = fundido del fondo + subida de 12 px y escala 0,97 (hoja de 32 px
  en ≤900); toast = subida de 12 px. La salida es la misma figura invertida y más corta (`is-saliendo`).
  `aviso()` anima también su salida (`Confirmar.jsx` espera `DURACION_SALIDA` antes de quitarlo).
- Botones: presionado `scale(0.97)`. Pestañas: la pastilla se desliza en 220 ms sin rebote. Chips y pestañas: color
  y fondo en 140 ms. Filas de tabla y lista: fondo en 140 ms.
- Esqueleto: `Skeleton` (`.nc-skel`) pinta una base `--superficie-2` y un brillo `--skel-brillo` que la cruza (1,8 s,
  solo `transform`; en oscuro es apenas un velo). En `components/Esqueleto.jsx`: `EsqueletoLinea`, `EsqueletoBloque`,
  `EsqueletoTarjeta` (`lineas`, `avatar`, `bloque`), `EsqueletoFilaTabla` (`<tr>`), `EsqueletoTabla` y `EsqueletoGrafica`.
- Botón cargando: `<Button loading>` deja su contenido oculto en el flujo (mismo ancho), muestra un spinner de 16 px
  (14 en `sm`), ignora los clics y marca `aria-busy`; no se deshabilita, así conserva su color.
- Selección (2026-12-16): lo elegido se marca solo con el fondo suave (y negrita donde ya la tenía), sin línea
  verde lateral; la consola de Nico AI conserva la suya. Histórico y Umbrales muestran el esqueleto hasta tener el
  dispositivo y sus lecturas (su `precarga.js` pide ambas con las mismas claves); al cambiar de dispositivo, los
  controles conservan el foco y solo se recarga el contenido. Histórico dibuja 50 filas y luego el resto.

### Bordes y separadores

Lenguaje del panel de servidores con la paleta de Núcleo (`styles/bordes.css`, solo web principal):
líneas de 1 px de un solo tono y sin sombras en lo que no flota.

| Token | Valor (claro · oscuro) | Dónde |
| --- | --- | --- |
| `--linea` | `--border` (#DEE1D8 · #2C302F) | contorno de `nc-card` y `ui-disp-card`, sub-tarjetas, filas de tabla y lista (`.ui-alerta`), encabezado de tabla, columnas de `CifrasClave`, `hr` y `.ui-divisor`, línea entre cuerpo y pie |
| `--superficie-2` | #F3F4F0 · #202323 | sub-tarjetas (lecturas de un dispositivo, áreas, cifras del tablero, datos de Nico AI, códigos) y columnas laterales (lista de Reportes, panel de Nico AI) |
| `--borde-fuerte` | #969C91 · #575E5A | campos y controles (ver «Controles de barra») y hover de una tarjeta clicable |

- La tarjeta se separa del fondo por su filo (`--linea`), no por sombra; al pasar el puntero sobre una
  tarjeta clicable el filo pasa a `--borde-fuerte`. Las capas flotantes (menús, modales, hojas, burbuja)
  conservan su sombra.
- El encabezado de tabla usa la misma línea de 1 px en los dos temas (antes, 2 px verdes en claro).

### Menú lateral de la web principal

Decisión del usuario (2026-12-16): el menú es de la **misma familia que las tarjetas**, no un bloque oscuro aparte.
Todo en `styles/menu-lateral.css` (y el radio del cajón en `styles/movil.css`), con `:where(html[data-sitio='principal'])`;
las consolas `admin.` y `nicoai.` conservan su menú oscuro.

| Pieza | Regla (web principal) | Tokens |
| --- | --- | --- |
| Menú | fondo, filo de 1 px y radio de `.nc-card` en claro y en oscuro (en claro ya no es negro); el cajón móvil lleva el radio solo en las esquinas de la derecha | `--surface`, `--linea`, `--radius-lg` |
| Texto del menú | los tokens `--sidebar*` se redefinen en el propio `.nc-sidebar`, así logo, botón de cerrar y pie los resuelven solos: ítems `--text-secondary`, hover y tarjeta del usuario `--superficie-2`, títulos de grupo y versión `--text-muted` | `--sidebar`, `--sidebar-text`, `--sidebar-text-muted`, `--sidebar-hover` |
| Ítem activo | sin cambios: la cápsula verde llena de siempre (`--accent` con `--accent-contrast`, el estilo global de selección), sin barra lateral ni tinte (decisión del usuario) | `--accent`, `--accent-contrast` |
| Tarjeta del usuario | sub-tarjeta: `--superficie-2` con filo `--linea` como sombra interior (no suma alto) | `--superficie-2`, `--linea` |
| Alerta crítica del pie | mismo fondo (`--superficie-2`), filo (`--linea`, no rojo) y radio que la tarjeta del usuario, para que las dos se vean como un par (decisión del usuario), punto rojo (`--danger-soft` con el ícono en `--danger`, aro que crece y se desvanece), texto normal y cifra en `--danger`; sigue siendo un botón `role="alert"` a `/alertas` | `--linea`, `--danger`, `--danger-soft`, `--danger-contrast` |

- El indicador (`useIndicadorMenu`) sigue igual en la web principal y en las consolas: la píldora verde se desliza
  entre módulos (también entre grupos) con solo `transform`/`opacity`, respeta `prefers-reduced-motion` y los títulos
  de grupo que cruza pasan a `--accent-contrast` (`is-cruzado`).
- El filo del menú, la tarjeta del usuario y la alerta es una sombra interior (`inset 0 0 0 1px var(--linea)`): no suma ancho ni alto. No cambian las medidas ni la compactación por alto (`is-denso`, ventanas bajas).
- Contraste AA medido (texto ≥ 4,5:1) en claro y oscuro: ítems, ítem activo (`--accent-contrast` sobre `--accent`), títulos de grupo, versión,
  usuario, contador, alerta y su cifra.

## Consolas por dominio

`main.jsx` elige la aplicación por el host; las dos son de la misma web compilada, se descargan
aparte (lazy) y solo deja entrar al administrador de plataforma (superusuario):

- `nicoai.<dominio>` → `src/consola/` (consola de Nico AI): Agente (Panel, Chat), Conocimiento
  (Respuestas, Preguntas: rótulos cortos del menú; el título de cada página sigue siendo «Banco de
  respuestas» y «Registro de preguntas») y Configuración (Herramientas, Sugerencias,
  Documento, Notificaciones). El Chat usa cualquier dispositivo, aun sin ESP (modo de pruebas).
- `admin.<dominio>` → `src/admin/` (consola de administración): Seguridad (Panel, Alertas de
  seguridad con lista, detalle y **Exportar CSV** con los filtros de la lista, Auditoría, Políticas), Accesos (Usuarios, Sesiones
  abiertas) y Dispositivos (Dispositivos ESP32, Cargar firmware por USB, Integraciones; la web principal
tiene su propia versión de Cargar firmware para el ADMIN de cada organización, ver arriba); la bandeja
  de la campana (`/notificaciones`) va fuera del menú. Rutas de la API en `src/api/consola.js`,
  llamadas en `src/services/admin.js` y `src/services/seguridad.js`.

Las dos consolas declaran sus secciones en `secciones.js` (ruta, título, ícono, grupo y página
lazy) con los mismos nombres e íconos que la web (Panel `layout-dashboard`, Alertas `bell`,
Usuarios `users`, Dispositivos `cpu`), comparten el lenguaje visual de la web (menú lateral por
grupos, franja de cifras, listas con detalle) y cada una tiene su campana con desplegable a una
línea y página de notificaciones. En `movil` las dos usan el mismo cajón (☰) que la web
(`useMenuMovil`; se cierra con su X, el fondo o Escape) y el menú compacto guardado no aplica.

En esos hosts `services/api/client.js` usa la API de su propio dominio (Caddy la sirve igual),
así la cookie de sesión es del mismo origen. En desarrollo se abren en
`http://admin.localhost:5173` con `VITE_API_BASE_URL=http://admin.localhost:8000/api/v1` (la
cookie no viaja entre `admin.localhost` y `localhost`) y el backend con `admin.localhost` en
`DJANGO_ALLOWED_HOSTS` y CORS.

## Datos y servicios

Cada servicio exporta funciones `async` con nombres de negocio y decide con
`USAR_MOCKS`: devuelve `services/mock/` o llama a `apiRequest` con las rutas
de `src/api/`, con la cookie HttpOnly de la sesión (`credentials: include`) y el encabezado
`X-Nucleo-Cliente: web`; la web nunca ve el token. Cada servicio declara su propia
constante `const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'` (no la importa de
`config.js`): así el build la resuelve al podar y, con `treeshake.moduleSideEffects` de
`vite.config.js` (marca sin efectos `services/mock/` y los módulos de `design-system/componentes/`),
los mocks no entran en el paquete de producción y las gráficas salen del trozo inicial; el acceso
descarga ~27 % menos JavaScript. Un servicio nuevo sigue el mismo patrón. Los mocks responden con la
forma del contrato: listas paginadas `{ count, next, previous, results }`, campos del
modelo relacional, fechas ISO 8601, unidades del catálogo (`°C`, `%HR`, `ppm`), estados
`LINEA`… y roles `ADMIN`… Las pantallas convierten esa forma a las props de los
componentes con `utils/convertir.js`.

- La sesión simulada acepta cualquier correo y contraseña; `error@nucleo.mx` devuelve
  el error de credenciales y el rol sale de `VITE_MOCK_ROL` (por defecto `SUPER`).
- `mock/cuenta.js` simula la verificación en dos pasos (vale cualquier código de 6 dígitos salvo
  `000000`) y las solicitudes de acceso (1 pendiente, 2 aprobada, 3 rechazada); `mock/nico.js`, la
  consola de Nico AI (`?nico=caido` simula la API caída), y `mock/consola.js`, la de administración.
- Con la API real, `pedir()` agrega `page_size=1000` a cada `GET` y las pantallas
  desempaquetan `results` con `pagina()`.
- `services/reportes.js` convierte las cifras que guarda la API (variables y series por
  código, dispositivos por código MQTT) en la forma de la hoja del reporte: título,
  lecturas, nombres de dispositivos, una fila por variable y la serie principal. Las gráficas
  del informe formal viajan dentro de `cifras.cumplimiento.graficas` y ese objeto se conserva
  tal cual; `features/reportes/formal.js` lo normaliza y arma los datos de la hoja formal.
- `services/formatos.js` habla con `/formatos-reporte/`: lista las 4 plantillas y los
  formatos de la organización, crea, edita (cada edición es una versión nueva), duplica,
  archiva, marca predeterminados y consulta versiones. `personalizacion.js` mantiene una
  caché compartida y `useEdicion` carga el formato del reporte (`formato` y `formato_conf`),
  guarda el borrador por la API y cambia el reporte con `POST /reportes/{num}/formato/`.
  Las plantillas no se editan: se duplican antes de modificarlas. Editar un formato
  («Personalizar», «Duplicar para editar») es solo de escritorio: en `movil` el menú «⋯» deja
  «Formato…» y la gestión que no abre el editor (archivar, predeterminado…), y los grupos del menú
  solo llevan encabezado si tienen dos o más opciones. Si un ADMIN o SUPER
  conserva formatos viejos en `nucleo.reportes.formatos`, Reportes le ofrece subirlos a la
  organización o descartarlos; ANALISTA no ve ese aviso y su navegador no se toca.
- Reportes muestra el historial de envíos de cada reporte (`envios`) y filtra por periodo con
  `?desde=&hasta=`. «Organización» (`/organizacion`; `/areas` redirige) tiene las pestañas Empresa, Áreas, Núcleos y
  Tipos; la pestaña vive en `?pestana=empresa|areas|nucleos|tipos` (en `history.state.masked` con las direcciones
  limpias). Áreas muestra tarjetas con tipo, conteos, supervisor y ESP de Nico; Núcleos lista los
  dispositivos con su área, operador y estado, con filtros, y el lápiz de cada fila abre «Asignar» para
  cambiar área, asignar o quitar operador y marcar el ESP del área (`puente_nico`; el SUPER solo ese campo
  en las suyas). Detalle del diseño en «Organización: diseño de las pestañas».
- Nico AI (`features/agente/AgentePage.jsx` y `context/AgenteContext.jsx`): un selector de
  alcance (dispositivo, área u organización para ADMIN y SUPER) que manda `alcance`/`area`;
  con `motivo` de `/agente/estado/` muestra el aviso y deshabilita el campo. Cada respuesta
  muestra «Basado en» (`fuente`) con enlace a `/mediciones`, acciones (copiar, regenerar,
  calificar) y, si trae `alertas`, permite atenderlas o descartarlas. Las conversaciones se
  guardan en `localStorage` con su `etiqueta` de alcance (historial con buscador; en `movil` es un
  panel con fondo que se cierra con su X, el fondo o Escape). En escritorio las cuatro sugerencias
  del inicio van completas en una rejilla, sin scroll; en columnas angostas y altas, en 2×2. El diseño de la web
  principal (estado vacío con Nico grande, compositor y fila de controles) está en «Chat de Nico AI en la web principal».
- El PDF de un reporte lo genera el servidor con la versión de formato del reporte; la web
  solo lo descarga con `descargarArchivo`, igual que la app y los correos. La vista previa
  de `DashboardReporte` sigue siendo la previsualización en pantalla.
- **Informe formal (`features/reportes/InformeFormal.jsx`, `formal.js`):** para las cuatro
  plantillas del sistema (`plantillaFormal`: Ejecutivo, Cumplimiento, Operativo detallado e
  Incidentes) `DashboardReporte` pinta la misma composición que el PDF con los componentes
  `Gauge`, `TrendChart` (banda del rango permitido, el color de su variable, sin área
  rellena y tramos fuera de rango en rojo), `BarChart` con meta y `colorBarra` (verde cumple, ámbar cerca, rojo no
  cumple, el mismo criterio que el PDF y la app) y `Heatmap` (fallas por día de la semana × hora),
  y la paleta de Analítica. Las listas (hallazgos, disponibilidad) calculan cuántos renglones caben
  y escriben «y N dispositivos más» en vez de cortar en silencio; el pie dice «Página N de M». Ejecutivo son 2 hojas
  (portada con resumen, medidor y cifras; tendencias y hallazgos); los demás son 1 hoja
  esencial y hojas `Anexo · detalle de lecturas/incidentes` con la tabla si tiene más de 4
  filas o no cabe en la hoja 1 (la misma regla que el PDF). La vista previa del asistente usa la
  plantilla del formato elegido; los formatos propios y la edición conservan las tarjetas
  configurables. El
  esqueleto de la columna izquierda de Reportes tiene fondo y líneas con más contraste, y la
  selección ya no lleva línea verde lateral. Detalle en `Context/reportes/diseno-informe-formal.md`.
- **Reportes (`features/reportes/ReportesPage.jsx`, `VisorHoja.jsx`, `reportes.css`):** una sola tarjeta con la
  lista a la izquierda y la barra + hoja a la derecha. La lista es un `ul/li`; la selección es un
  indicador deslizante (`useIndicadorDeslizante`) y los ítems entran escalonados solo la primera vez. El «⋯»
  de cada fila se ve al pasar el mouse, con el foco o en la fila elegida (siempre visible en táctil y en
  ≤900 px). «Filtros» va junto al buscador, con un punto cuando hay filtros activos, y abre un panel con
  «Limpiar» y cerrar (los activos quedan como chips). La barra lleva la píldora «Formato», que abre
  `PanelFormatos.jsx`: tarjetas con la miniatura de la hoja (`MiniaturaFormato.jsx`), buscador,
  «Archivados» y «Nuevo formato» (`EditorFormatoNuevo.jsx`, el mismo del asistente). Elegir una tarjeta
  cambia el formato del reporte abierto; la gestión va en el «⋯» de cada una y editar otro formato no
  toca el reporte. Junto a la píldora va «Sistema» con candado (o «Versión N») y PDF/CSV/⋯ en una sola pieza; con poco ancho se compacta por
  niveles. La hoja va centrada en `VisorHoja`, con margen de 24 px (`margen`) y una sombra suave; el zoom
  es una píldora flotante (`ControlZoom flotante`). «Ajustar» llena el ancho sin pasar de 100 %
  (`ajusteMaximo={1}` en `ProveedorZoom`; en celular abre a 100 %). Al cambiar de reporte la hoja anterior
  sale y la nueva entra con una animación corta (`.ui-reportes__escena`, solo opacidad en `movil`). Mientras
  carga se ve un esqueleto con la forma de la página (lista + barra + hoja) y los estados vacíos
  (sin reportes, sin resultados, reporte no disponible, elegir uno) usan `EmptyState`.
- **Franja de cifras (`CifrasClave`):** solo en Panel, Dispositivos (y su detalle), Histórico y Alertas (Pendientes y
  Críticas). En escritorio mide lo mismo en los cuatro, también al cargar: el alto mínimo va en `.nc-ink__principal`
  (`global.css`) y el selector de variable del Histórico va arriba a la derecha para no sumar alto. Los demás módulos
  llevan sus datos en el subtítulo, las pestañas o las tarjetas.
- **Acciones sobre varias filas (solo ADMIN):** `hooks/useSeleccion.js`, `components/BarraSeleccion.jsx` y
  `components/ElegidosLote.jsx`. Dispositivos: mover de área y asignar encargados (`ModalesLote.jsx`); Usuarios: activar,
  desactivar y cambiar de área. La barra cubre los filtros sin mover la tabla; con tarjetas queda fija al pie.
- **Tarjetas con miniatura (`components/TarjetaMiniatura.jsx`, `Glifo.jsx`, `miniaturas.js`):** las usan
  Analítica, el panel de formatos y el paso 3 de «Generar reporte» (`compacta`). Las miniaturas son SVG
  hechos con la configuración; no piden datos.
- `useDatos.recargar()` vuelve a pedir los datos sin mostrar el esqueleto; se usa después de
  acciones de formatos para no reemplazar la pantalla mientras llega la respuesta.
- **Caché de `useDatos`:** al volver a una pantalla se pinta al instante lo último que respondió y se
  refresca sin esqueleto. Cada llamada **debe** pasar una `clave` propia (`{ clave: 'panel-historial' }`;
  minúsculas, dígitos y guiones): no se deriva del texto de la función, que cambia al minificar. Sin
  clave válida no se guarda nada y en desarrollo avisa. La clave suma el usuario y los `deps`; una
  misma consulta en camino se comparte; se borra al cerrar sesión y con 401 o 4401 (nunca se ve el
  dato de otra cuenta). Guarda hasta 150 entradas en memoria. `npm test` revisa que cada llamada a
  `useDatos` traiga una clave válida y que no se repita ninguna.
- **`Buscador` guarda su propio texto:** donde la búsqueda vive en la URL (`?q=`), React Router la actualiza en
  diferido; si el campo mostrara ese valor directo, en un equipo lento se perderían letras al teclear.
- **Precargar e invalidar (`useDatos.js`):**
  - `precargar(clave, cargar, deps = [], { usuario, esVacio } = {})`: si la clave (usuario + `clave` +
    `deps`, la misma que calcula `useDatos`) no está en caché, pide y guarda; si ya está en camino
    comparte la petición; nunca lanza el error (lo traga) y si la sesión se cerró mientras llegaba
    no guarda nada. Devuelve una promesa con los datos (o `undefined` si falló o se descartó).
  - `invalidar(prefijo)`: borra las entradas cuya parte `clave` empieza con el prefijo, descarta lo
    que estaba en camino de esas claves y avisa a los `useDatos` montados con esas claves para que
    recarguen en silencio (sin esqueleto). Ejemplo: `invalidar('cat-')`.
- **Catálogos compartidos (`hooks/useCatalogos.js`):** viven toda la sesión con clave fija
  `cat-<nombre>` y usan los servicios existentes:
  - `useDispositivosCat()` → `dispositivosApi.lista()` (`cat-dispositivos`)
  - `useAreasCat()` → `organizacionesApi.areas()` (`cat-areas`)
  - `useUmbralesCat()` → `umbralesApi.lista()` (`cat-umbrales`)
  - `useOrganizacionCat()` → `organizacionesApi.propia()` (`cat-organizacion`)
  - `useFormatosReporteCat()` → `formatosApi.lista()` (`cat-formatos-reporte`)

  Cada uno devuelve lo mismo que `useDatos` (`{ estado, datos, error, reintentar, recargar,
  actualizar }`), con `datos` tal como lo entrega el servicio. **Regla: nunca vuelvas a pedir un
  catálogo a mano ni con otro `useDatos`; usa `useCatalogos`.** Sus precargas son
  `precargarDispositivos(usuario)`, `precargarAreas(usuario)`, `precargarUmbrales(usuario)`,
  `precargarOrganizacion(usuario)` y `precargarFormatosReporte(usuario)` (llaman a `precargar` con la
  misma clave). `invalidarCatalogo(nombre)` equivale a `invalidar('cat-' + nombre)`.

  Invalidación automática: un evento `dispositivo.*` del canal en vivo (`nucleo:evento`) invalida
  `dispositivos`. Tras una mutación, las páginas deben llamar a los helpers de `useCatalogos.js` en
  lugar del servicio directo: `guardarUmbral`, `volverUmbralAlTipo` (invalidan `umbrales`);
  `actualizarOrganizacion`, `subirLogoOrganizacion`, `quitarLogoOrganizacion` (invalidan
  `organizacion`); `crearArea`, `actualizarArea`, `eliminarArea` (invalidan `areas` y `organizacion`;
  `actualizarArea` con `tipo` también `umbrales`); `crearTipoArea`, `actualizarTipoArea`,
  `archivarTipoArea` (invalidan `areas` y `umbrales`) y `duplicarTipoArea` (`areas`);
  `cambiarNombreDispositivo`, `cambiarIntervaloDispositivo`, `cambiarEstadoDispositivo`,
  `darDeBajaDispositivo`, `cambiarAreaDispositivo`, `cambiarOperadorDispositivo`,
  `registrarAcondicionamiento`, `registrarCambioSensor` (invalidan `dispositivos` y, cuando aplica,
  `areas`/`organizacion`); la pantalla de Organización › Núcleos también llama a
  `invalidar('org-')` y `invalidar('cat-dispositivos')` después de guardar encargados o mover
  núcleos; y `crearFormato`, `actualizarFormato`, `archivarFormato`,
  `duplicarFormato`, `predeterminadoFormato`, `areasFormato` (`formatos-reporte`). Si una página
  prefiere hacerlo a mano tras su mutación, llame a `invalidarCatalogo('<nombre>')`.
- **Precarga desde el menú:** cada módulo puede tener `features/<módulo>/precarga.js` exportando
  `precargar(usuario)`. `features/index.js` los descubre con `import.meta.glob('./*/precarga.js')`
  (si el archivo no existe, el módulo simplemente no lleva `precarga` y no falla) y los expone como
  `precarga` del módulo (`panel`, `mediciones`, `dispositivos`, `alertas`, `reportes`, `analitica`,
  `areas` → `/organizacion`, `usuarios`, `umbrales`, `notificaciones`). En `MainLayout`, al pasar el
  mouse (`onMouseEnter`), enfocar (`onFocus`) o tocar (`onTouchStart`) un ítem del menú se llama una
  sola vez por sesión y por módulo, 80 ms después (el temporizador se cancela con `onMouseLeave` /
  `onBlur`), `(await m.precarga()).precargar(usuario)` sin bloquear la navegación y tragando
  cualquier error; en ese mismo momento se adelanta el trozo de la pantalla con `m.Pagina.cargar()`
  (la misma descarga diferida de `features/index.js`). Una entrada recién precargada (≤ 5 s) se usa
  en el primer montaje sin repetir la petición; a partir de ahí rige el refresco silencioso normal.
- `services/tiempoReal.js` abre `/ws/panel/` al entrar (el navegador manda la cookie) y reenvía cada evento como
  `nucleo:evento` en `window`. Con un evento de alerta se recargan la campana y el
  contador; Panel, Dispositivos y Detalle (`useDatos` con `enVivo`) vuelven a pedir sus
  datos. Además se actualizan cada 30 s; el mock varía las lecturas ±0.1.
- **Modo mantenimiento:** un 503 con la cabecera `X-Mantenimiento` (de la API o de `/latido`) enciende
  `AvisoMantenimiento` hasta recargar; un 503 sin ella, un 502 o la red caída no cuentan. Mientras tanto las
  peticiones quedan en espera, así que no salen errores ni se cierra la sesión. Por eso toda llamada a la API,
  descargas incluidas, usa `fetchApi` de `utils/mantenimiento.js` y no `fetch` directo.
- `?estado=cargando|vacio|error|sinConexion` fuerza un estado de pantalla y
  `?agente=caido` simula el 503 del agente.
- El contrato no guarda si una notificación se leyó; eso se recuerda en `localStorage`.

## Configuración de la API

`VITE_API_BASE_URL` se define en `FrontEnd/.env`:

```env
VITE_API_BASE_URL=http://localhost:8000/api/v1
VITE_USE_MOCKS=false
VITE_MOCK_ROL=SUPER
VITE_DEMO_PASSWORD=Nucleo2026
```

Con `VITE_DEMO_PASSWORD`, la pantalla de acceso muestra las cuentas de `sembrar_demo`
para entrar con un clic; vacía, no aparecen.

`src/services/api/client.js` elimina la barra final, centraliza `fetch` y expone
errores claros. Si la variable no está definida, usa el mismo valor por defecto
de desarrollo.

`src/hooks/useHealthCheck.js` consulta `GET /api/v1/health/` en `/estado`, cancela
peticiones anteriores con `AbortController` y ofrece una acción de reintento.

## CORS

El backend de desarrollo acepta peticiones desde `http://localhost:5173` y
`http://127.0.0.1:5173`. Vite se fija al puerto 5173 con `strictPort`. Si se
cambia el origen, actualiza `CORS_ALLOWED_ORIGINS` en `BackEnd/.env`.

## Scripts

```bash
npm run dev      # desarrollo en http://localhost:5173
npm run build    # compilación en dist/
npm run preview  # vista previa en http://localhost:4173
npm run lint     # Oxlint
npm test         # pruebas unitarias: src/**/*.test.mjs (node --test)
```

Cada prueba va junto al archivo que prueba (`formato.js` → `formato.test.mjs`). `pruebas/resolver.mjs` completa los
imports sin extensión, que Vite acepta y Node no.

No hay framework de pruebas de pantallas. La compilación, `npm test` y el lint (sin errores; avisos conocidos en
`design-system/componentes/core/nc-lib.js`, `context/AgenteContext.jsx`, `context/NicoContext.jsx` y
`features/reportes/VisorHoja.jsx`) se verifican en cada cambio.

## Pendientes

- Añadir pruebas.

El build estático se compila en el equipo de compilación y Caddy lo sirve en el servidor
([`deploy/README.md`](../../deploy/README.md#despliegue-en-dos-equipos)). Caddy manda a
`index.html` solo las rutas sin extensión (las de la SPA, cuyos nombres legibles usan a-z, 0-9 y
guiones) y `/restablecer/*`; un archivo inexistente (`/llms.txt`, `/algo.json`) o
`/.well-known/*` da 404. `public/robots.txt` deja indexar solo `/` y `/acceso`.
