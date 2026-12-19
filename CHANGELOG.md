# Changelog

Cambios importantes de Núcleo, medidos contra la [especificación de requisitos](Docs/PDFs/SRS.pdf).
El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y las versiones siguen
[Versionado Semántico](https://semver.org/lang/es/).

## Plan de versiones

| Cambio | Cuándo se usa | Ejemplo |
| --- | --- | --- |
| **MAYOR** (`1.0.0`) | El producto cumple el SRS completo o cambia de forma incompatible | Primera versión estable |
| **MENOR** (`0.9.0`) | Se entrega un hito que hace avanzar el SRS o una función nueva | Nuevo canal de avisos |
| **PARCHE** (`0.9.1`) | Se corrige un error sin agregar funciones | Ajuste de una alerta |

- `dev` concentra el trabajo y `main` es lo que corre en producción.
- Las versiones `0.1.0` a `0.9.0` se asignaron al ordenar el historial de commits y despliegues.
- El porcentaje indica los criterios del SRS cumplidos al cerrar cada versión; el detalle está en el
  [README](README.md#avance-contra-el-srs).

### Versiones por componente

Cada componente conserva su propio número porque se publica por separado.

| Componente | Versión actual |
| --- | --- |
| Proyecto | 0.9.0 |
| App Android | 0.2.31 (código 43) |
| Firmware del ESP32 | 1.1.6 |
| Web | 0.1.0 |
| API | 0.1.0 |

### Para llegar a 1.0.0

Faltan 2 de los 87 criterios del SRS (85 cumplidos, 98 %); detalle en
[`Context/pruebas/pendientes-srs.md`](Context/pruebas/pendientes-srs.md):

- Imprimir la carcasa en 3D; con el equipo armado en ella queda completamente portátil.

## [Sin publicar]

### Agregado

- **Acciones sobre varias filas en la web** (2026-12-19, solo ADMIN): en Dispositivos se mueven de área o se les
  asignan encargados a varios núcleos (agregar o reemplazar, con aviso de los que se quedan sin encargados), y en
  Usuarios se activan, desactivan o cambian de área varias cuentas. Rutas `POST /dispositivos/lote/` y
  `POST /usuarios/lote/`, en una sola transacción y hasta 200 por petición.
- **Tarjetas con miniatura en la web** (2026-12-19): los tableros de Analítica y los formatos de Reportes (también al
  generar un reporte) se eligen en tarjetas con la miniatura de su contenido, con buscador y archivados.
- **Franja de cifras solo en Monitoreo** (2026-12-19): Panel, Dispositivos, Histórico y Alertas la llevan con el mismo
  alto en escritorio; los demás módulos de la web pasan sus datos al subtítulo, las pestañas o las tarjetas, y
  Notificaciones cambia el interruptor por la pestaña «Sin leer».
- **Reportes formales** (2026-12-16): las cuatro plantillas del sistema usan un informe formal igual en
  el PDF, la web y la app, con las gráficas de Analítica (tendencia con la banda del rango permitido y lo
  fuera de rango en rojo, barras con meta, mapa de calor de fallas por día de la semana y hora, y medidor
  de cumplimiento). Ejecutivo ocupa 2 hojas; Cumplimiento, Operativo detallado e Incidentes dejan lo
  esencial en 1 hoja y pasan la tabla de detalle a hojas de «Anexo» cuando no cabe completa. Los datos
  viajan en `cifras.cumplimiento.graficas` (sin quitar campos de `cifras`); los formatos propios conservan
  sus tarjetas. En la app, tocar un reporte abre el informe (sin tablas densas) y «Abrir PDF» sigue a mano.
- **Varios encargados por núcleo y 7 tipos de área** (2026-12-16): cada dispositivo tiene varios encargados
  (OPER o SUPER de su área), que reciben sus alertas, push, avisos y eventos en vivo; la API conserva
  `operador`/`operador_nombre` (el primero) para la app instalada. Organización › Áreas agrega núcleos a un área
  («se moverá de …») y cambia los encargados de cada núcleo (ADMIN; SUPER solo en sus áreas, sin moverlos).
  El catálogo global queda en Escuela, Guardería, Oficina, Laboratorio, Servidores, Cuarto frío y Producción
  de moldeo; Consultorio y Almacén pasan a tipos propios de quien los usaba, sin que ninguna área pierda rangos.
- **Cargar firmware en la web** (2026-12-15, solo ADMIN): la página `/firmware` graba por USB (Web
  Serial, Chrome o Edge) un ESP32 de su organización con la misma lógica de la consola: instalación
  completa, solo actualizar Núcleo o solo la llave de Nico AI, con avance y registro. En Dispositivos
  el ADMIN ve la columna «Firmware» («Al día» / «Actualizar a vX») y un menú «⋯» con Ver detalle,
  mantenimiento, Cargar firmware y Dar de baja. Rutas `/dispositivos/flasheo/…` limitadas a su
  organización; publicar firmware y la OTA siguen solo en la consola de plataforma.
- **Caché por sesión y precarga en la web** (2026-12-16): los catálogos (áreas, dispositivos, umbrales,
  usuarios…) se comparten entre módulos, cada módulo precarga sus datos al pasar el mouse, enfocar o
  tocar su opción del menú (`features/<módulo>/precarga.js`) y las peticiones independientes van en
  paralelo; tras guardar algo, `invalidar()` refresca en silencio lo que dependía de ello. La primera
  visita a un módulo bajó de ~650 ms a ~410 ms en promedio.
- **Nico en el encabezado y chat de Nico AI rediseñado** (2026-12-15): en escritorio, si una
  conversación con Nico sigue fuera de su pantalla (respondiendo, respuesta lista o error), su cara
  aparece junto a la campana y abre esa conversación. El chat tiene un inicio con el resumen del
  equipo, y el login y las gráficas del Panel y del Detalle de dispositivo son nuevos.
- **Landing**: páginas de privacidad y de soporte y una página nueva para descargar la app
  (2026-12-15).
- **Prueba de restauración**: la primera ejecución automática (2026-12-06) restauró el último
  respaldo en contenedores temporales y salió correcta (SRS 3.2.14).

- **Aviso de mantenimiento en la web** (2026-12-10): durante un despliegue se muestra una página de mantenimiento en vez
  de un error, y quien ya tenía abierta la web ve una alerta que solo se puede aceptar y recarga la página. La app (0.2.25, código 37) muestra la misma alerta: sus
  peticiones quedan en espera y siguen cuando el servicio vuelve.
- **SRS revisión 3** (`Docs/PDFs/SRS.docx` y `SRS.pdf`, con `SRS-rev2.pdf` como respaldo): alinea el
  documento con el sistema desplegado (operador en web y app, intervalo por dispositivo, reportes
  con texto automático a partir de las cifras, Nico AI con el ESP32 puente, cambio de sensores a las
  20 000 h, respaldos, disponibilidad del ESP32, módulos nuevos y datos técnicos) y actualiza el
  avance a 74 de 87 criterios (85 %).
- **Acondicionamiento de 48 h del CCS811** (SRS 3.2.1): el Detalle de dispositivo de la web muestra
  si el sensor de aire ya se acondicionó y el ADMIN o el SUPER registran sus fechas de inicio y fin;
  la API rechaza menos de 48 horas y fechas futuras (campo nuevo `sensor.inicio_acondicionamiento`).
- **Cambio preventivo de sensores a las 20 000 h** (SRS 3.3.5): cada sensor guarda su puesta en
  servicio (`sensor.fecha_puesta_servicio`); el Detalle de dispositivo muestra «En servicio desde
  … · N h de 20 000» en ámbar a menos de 30 días y en rojo si ya pasó, y el ADMIN o el SUPER
  registran el cambio (la cuenta vuelve a cero). `revisar_vida_sensores` corre a diario con su
  timer y avisa a los ADMIN de la organización y a los SUPER del área 30 días antes y al cumplirse
  las horas, una sola vez por sensor y puesta en servicio (tabla `aviso_vida_sensor`).
- **Analítica** (web y app, 2026-11-26 a 2026-11-29): tableros de indicadores por organización con
  versiones, cuatro plantillas (Ejecutivo, Calidad ambiental, Alertas y respuesta, Disponibilidad y
  operación), 15 tipos de tarjeta, filtros de periodo, área y dispositivo, filtro cruzado, metas,
  comparativo con el periodo anterior, caché, CSV por tarjeta y hallazgos redactados por Nico AI.
  La web suma el editor en rejilla 24 × 12 (arrastrar, redimensionar por lados y esquinas, empuje,
  páginas, versiones), colores y apariencia por tarjeta, fondo, formato y cuadrícula del lienzo con
  medias celdas en la cuadrícula fina, zoom que cambia el tamaño del lienzo sin achicar la letra,
  PNG y PDF iguales a la pantalla (encabezado con el tema de la app y lienzo siempre claro) y envío
  por correo con historial. La app los consulta en la pestaña «Tableros» de Reportes.
- Rediseño general de la web: animaciones parejas, esqueletos con la forma real de cada pantalla,
  selects en píldora, resumen del punto en las gráficas solo al pasar el mouse o tocar, selector
  Lista/Tarjetas en Dispositivos, botones CSV unificados, Reportes con el «⋯» agrupado, Organización
  en `/organizacion` con pestañas Empresa | Áreas | Núcleos y asignación de dispositivos, Umbrales con
  vista previa de las lecturas de 24 h, Usuarios con filtro por rol deslizante y direcciones limpias.
- App Android 0.2.17 a 0.2.22 (código 34): tableros de Analítica; Panel con esqueleto de las tres
  gráficas; hoja para resolver alertas que apila los botones con letra grande; Histórico con el
  periodo deslizante; Nico AI con el botón «Conversaciones» y contador (sin «Recientes» en el chat);
  hoja de foto de perfil con galería o cámara, vista previa en círculo y reducción a 1024 px antes de
  subir.
- App Android 0.2.23 (código 35): revisión completa del diseño en cualquier celular y con cada rol,
  campana con los mismos números que la web, salida inmediata al cerrarse la sesión, renombrar el
  dispositivo (solo ADMIN), búsqueda de Reportes en el servidor y foto de perfil en el navegador.
- Alertas leídas por persona en el servidor: lo que se marca en la web aparece leído en la app y al
  revés, también en vivo (`POST /alertas/marcar-leidas/`).
- Renombrar un dispositivo desde su detalle (solo ADMIN, web y app); la búsqueda de Reportes ignora
  acentos y encuentra área, formato y folio; `GET /dispositivos/ultimas-lecturas/` da en una sola
  consulta las últimas lecturas de todo el alcance; `/estado` es una tarjeta de salud del servicio.
- **Tipos de área con rangos heredados** (Etapa 29): cada área puede tener un tipo (Almacén,
  Laboratorio, Aula o guardería, Oficina, Producción, Consultorio y Cuarto frío vienen en un
  catálogo global de solo lectura; cada organización crea o duplica los suyos y los archiva en
  lugar de borrarlos) con rangos de advertencia y peligro por variable, dentro de los rangos físicos
  de la variable. Los umbrales de los dispositivos del área toman los del tipo, salvo los que se
  ajustaron a mano (`umbral.personalizado`; «Volver al tipo» los regresa). Al asignar un tipo, la web
  avisa «N se actualizan · M se conservan» y deja aplicar también a los personalizados. Tablas
  `tipo_area` y `rango_tipo_area`, `area.tipo_area_num`; rutas `/tipos-area/`,
  `GET /areas/{num}/alcance-tipo/` y `POST /umbrales/{num}/volver-al-tipo/`. Los umbrales
  existentes quedan personalizados: nada cambia hasta que un ADMIN asigne un tipo. La web suma la
  pestaña «Tipos» en Organización y marca cada umbral «Del tipo» o «Personalizado»; la app los
  muestra en solo lectura.
- **Nico AI, resumen de pendientes y voz**: «Resume mis alertas pendientes» responde con las
  alertas pendientes de todo el alcance de la persona (aunque llegue con un dispositivo
  seleccionado), con el mismo número que la campana, y se puede repetir sin «Repetiste la misma
  petición». El texto a voz lee mejor las direcciones IP, las siglas con cifra (DHT22), las horas
  de la noche (desde las 20 h; la medianoche es «doce de la noche») y más unidades y abreviaturas;
  la voz de la app tiene Pausar/Reanudar y Detener.
- **Burbuja de Nico** (app y web hasta 900 px): botón flotante con la cara de Nico y el contador de
  alertas pendientes (99+); abre Nico con el resumen de pendientes. Solo la ve quien puede usar
  Nico y no aparece en el chat ni con el teclado abierto.
- **Web instalable (PWA)**: manifest, íconos, service worker que guarda solo el armazón (nunca
  `/api/` ni `/ws/`) y abre la tarjeta «Sin conexión» sin red; pantalla completa y zonas seguras.
- **Aviso de actualización de la app**: la app compara su `versionCode` con `version.json`
  (publicado en app.bynucleo.com) al abrir y al volver al frente (cada 6 h como mucho). La
  opcional sale con sesión y se pospone un día; la obligatoria (`versionCodeMinimo`) sale también
  en el acceso. Descarga la APK con progreso, revisa su sha256 y el espacio libre, abre el
  instalador y borra las APK viejas; si falla, reintenta en la siguiente apertura.
- App Android 0.2.24 (código 36): tipos de área, voz y burbuja de Nico, aviso de actualización,
  caché con clave explícita y listas largas con `FlatList` (Notificaciones, Alertas y Reportes).

### Cambiado

- **Avance del SRS a 85 de 87 (98 %)** (2026-12-19): confirmados en la placa el LED RGB, el zumbador, la microSD, la
  actualización remota, las 100 horas continuas con menos de 1 falla y las alertas en 2 minutos. Solo falta la carcasa.
- Documentación revisada contra el código (2026-12-19): sesión de la web en cookie HttpOnly, 46 tablas, variables de
  entorno, grabado de la ESP32-S3, pruebas del CI y versiones.
- App Android 0.2.31 (código 43, 2026-12-19): actualización de mantenimiento, sin cambios de pantalla. Expo 58.1.4, React
  Native 0.88.2, React Native Screens 4.31 y los módulos de Expo que recomienda esa versión, más las correcciones de
  seguridad de las dependencias.
- El CI corre las pruebas unitarias de la web y de la app antes de promover a `main` (2026-12-19). La web pasa de 7
  a 48 pruebas: fechas, niveles de lectura, acomodo de tableros, tipos de área, Nico AI y acciones sobre varias filas.
- **Abrir un módulo de la web ya no anima su contenido** (2026-12-16, como en TMO): sin datos se ve
  su esqueleto y luego el contenido ya en su lugar; con caché, al instante. Las animaciones quedan
  para lo que pasa dentro del módulo (filas nuevas, pestañas, menús, ventanas). Volver a un módulo
  pasó de ~550 ms a ~130 ms hasta quedar quieto (`hooks/useAperturaQuieta.js`).
- **Carga y movimiento más fluidos en la web** (2026-12-16): ningún módulo queda en blanco mientras baja su código
  (un `Suspense` estable conserva el anterior; al recargar se ve el esqueleto del módulo) y el código de todo el menú
  se baja en reposo tras entrar; la banda de cifras, Notificaciones, el detalle de dispositivo y Cargar firmware tienen
  esqueleto con su silueta completa; el contenido reemplaza al esqueleto con un fundido de 180 ms; el encabezado ya
  no salta 10 px al llegar el nombre de la organización. El menú lateral se compacta en 240 ms con la píldora pegada
  y sin redibujar las gráficas en cada cuadro (`ObservadorTamano`); sin `transition: all` y el halo de la alerta
  crítica late con `transform`.
- Rediseño de la web (2026-12-11 a 2026-12-16): pestañas de sección fuera de la tarjeta y de
  filtro dentro con un solo contador, controles de barra con la misma altura, bordes y separadores
  finos, Organización con sus pestañas dentro de la tarjeta y Tipos de área como lista y detalle,
  píldora deslizante y estilo de tarjeta en el menú lateral, alerta crítica del pie más discreta y
  pie del login con enlaces, marca y versión.
- La burbuja de Nico (web hasta 900 px y app) solo aparece cuando hay un motivo y su globo dice cuál.
- App Android 0.2.27 (código 39): controles, movimiento, esqueletos y gráficas con el estilo nuevo.
- App Android 0.2.30 (código 42): varios encargados por núcleo (verlos y, ADMIN o SUPER del área, cambiarlos desde el
  Panel; el operador ve todos sus núcleos y sus alertas), informe de reportes igual al PDF con las gráficas nuevas,
  precarga y caché al entrar, esqueletos completos, listas y gráficas más ligeras, selección sin línea verde y aviso de
  actualización revisado cada 15 min.
- App Android 0.2.29 (código 41): selectores sin raya, filtros segmentados en Alertas y
  Notificaciones, tableros en rejilla, Reportes compacto con hoja de Filtros, inicio de Nico, Panel e
  Histórico más limpios, detalle de una sola variable y sin la tarjeta «Estado de la API».
- App Android 0.2.26 (código 38): al llegar una alerta, la burbuja de Nico da un salto corto, sin anillo, igual que en la web.
- Cerrar una sesión (salir, cambiar la contraseña, desactivar o bloquear la cuenta, o desde la
  consola) corta al momento su conexión en vivo y saca a la web y a la app; cerrar la sesión de un
  teléfono le quita los avisos push y ya no se envían a sesiones caducadas.
- Barras de tabla a 36 px dentro de su tarjeta (`size="sm"` en `Tabs`, `Buscador` y `Desplegable`);
  los filtros por rol o tipo usan `PestanasAdaptables`, que pasa a un desplegable cuando las
  pestañas no caben.
- El Panel de la web ya no repite peticiones al abrir (alertas de `AvisosContext`, umbrales de
  `useMonitoreo`, y el estado de Nico solo se pide en `/agente`).
- La caché de datos de la web y de la app usa una clave explícita por consulta (`useDatos(cargar,
  deps, { clave })`; en la app `utils/claveDatos.mjs`) en lugar del texto de la función, que en el
  APK minificado era igual para todas; sin clave no se guarda. Se borra al cerrar sesión y nunca
  se comparte entre cuentas. `npm test` en `FrontEnd/` y `Mobile/`.

### Agregado (despliegue)

- Despliegue continuo: el workflow «CI» de GitHub Actions prueba backend, web, app y firmware en cada
  push; si pasan en `dev`, adelanta `main`, y el equipo de compilación lo despliega solo (y compila
  el APK si subió `android.versionCode`), con correo del resultado. Procedimiento para volver a una
  versión anterior en `deploy/README.md`.
- `deploy/compilar_apk.sh` publica `version.json` junto al índice de app.bynucleo.com, de forma
  atómica (archivo temporal y `mv`): `version`, `versionCode`, `versionCodeMinimo`
  (`Mobile/app.json` › `expo.extra`; 0 si falta y nunca mayor que el publicado), `apk`, tamaño,
  sha256 y fecha. Caddy lo deja leer con GET y HEAD desde la app, pide la revisión de `sw.js` y del
  manifest en cada visita y manda `Cache-Control: no-store` en `/api/` si Django no puso el suyo
  (las fotos y los logos conservan su caché).

### Corregido

- Seguridad (2026-12-19): Django 5.2.20, Twisted 26.10.0 y filelock 4.7.0 en el backend, y `semver` y `minimatch` en la
  app, cierran las vulnerabilidades conocidas que ya tienen arreglo. El admin de Django deja de publicarse: `/admin` da
  404 en todos los dominios y solo se entra por un túnel SSH al servidor.
- Los buscadores de Usuarios y Dispositivos ya no pierden letras al teclear en equipos lentos (2026-12-19): el campo
  guarda su propio texto y no espera a que la dirección se actualice.
- App Android 0.2.28 (código 40): los tableros ya no cierran la app (el brillo de los esqueletos se
  recrea en cada arranque), chips y pestañas sin cortes, Histórico y Nico sin scroll y los equipos
  sin conexión muestran su última lectura.
- La foto de perfil ya no falla con fotos de cámara grandes: la web y la app la reducen a 1024 px
  antes de subirla (la API rechaza más de 5 MB o 40 megapíxeles).
- Desplegar ya no deja la web en 502 unos dos minutos: `deploy/instalar.sh` solo recarga Caddy y
  reinicia el túnel de Cloudflare si cambió su configuración, el túnel cierra en ≤15 s y la web
  explica un 502/504 como «el servidor puede estar actualizándose».
- El PNG y el PDF de Analítica se arman más rápido (copian solo los estilos necesarios: ~7 veces
  menos datos) y avisan «Preparando el PDF…».
- Validación funcional con el backend real (23 fallas corregidas): la web ya no queda en blanco sin
  conexión o tras un despliegue, Reportes no pierde el foco al buscar ni corta el término, el
  detalle de dispositivo y Alertas ya no piden la lista de usuarios a roles que no pueden verla, la
  gráfica de barras no encima el valor con la meta ni las etiquetas, avisos de reporte que abren su
  reporte, mensajes de error claros en acceso, usuarios, organizaciones y tableros, y el CSV grande
  avisa mientras se descarga.

### Agregado antes del 2026-11-26

- Reportes web con el diseño del resto de Núcleo: subtítulo con datos (sin banda de cifras, no hace
  falta en esta pantalla); la barra pasa a ser el encabezado de la tarjeta de la vista,
  con todos los controles en píldoras de 36 px y el mismo contorno (formato y sus herramientas a la
  izquierda, PDF, CSV y ⋯ a la derecha). La compactación mide lo que de verdad cabe según el nombre
  del formato. La lista ya no repite «Listo»; PDF y CSV son botones secundarios
  neutros como los demás (sin rojo ni verde) y en celular CSV ya no se esconde en «⋯».
- Reportes web (Etapa 11): el visor abre al 100 % con scroll propio desde el borde izquierdo, y el control de
  zoom flota abajo a la derecha, a 12 px de los bordes y sin tapar la barra de scroll, también en
  edición. La barra ya no muestra «Listo», usa PDF rojo (`--danger`/`--danger-soft`) y CSV verde
  (`--success`/`--success-soft`) con el mismo tamaño y texto visible, y ordena Formato (nombre
  completo, «Plantilla»/«Versión N» y «Opciones» con engrane) | Duplicar para editar | PDF, CSV y
  ⋯. Al faltar espacio se compacta en orden hasta llevar Duplicar y Opciones al menú ⋯, sin pasar
  nunca a dos renglones.
- App Android 0.2.16 (código 28): Nico AI estrena un solo selector de alcance con hoja inferior
  (Dispositivos, Áreas y Toda la organización para ADMIN y SUPER), saludo y respuestas por área u
  organización, resumen de últimas lecturas, pendientes y conexión en el inicio, sugerencias
  reales de `inicio` (con «Queda/Quedan»), fuente y acciones en cada respuesta (copiar, regenerar,
  calificar y «Ver en Histórico» con el rango aplicado), atención de alertas desde el chat y la
  pantalla «Conversaciones» con 50 guardadas, buscador, grupos por fecha y renombrar/borrar con
  pulsación larga. Reportes incorpora los chips de periodo (Todos, Este mes, Mes pasado y Últimos
  7 días) y la hoja de historial de envíos con destinatarios, origen, resultado y error.
- Etapa 9 de Reportes y Nico AI: las cuatro plantillas se acomodan en una sola hoja (filas sin
  huecos, altos parejos, tablas sin palabras partidas y listas de dos renglones en media fila),
  con topes de 5 incidentes, 4 observaciones y 8 dispositivos, duraciones legibles, serie en línea
  con más de 8 puntos y barra por grupos con divisores; historial de envíos y filtro por periodo;
  Nico AI estrena cabecera con estado, aviso del puente, sugerencias reales, resumen del equipo,
  fuente de las respuestas, acciones, historial con buscador y atajos «/», y atención de alertas
  desde el chat. Se agregó el reporte de estrés R-0099 al mock y su caso equivalente a las pruebas
  del PDF. En la revisión se corrigieron la disponibilidad en tarjetas angostas, los altos
  parejos (con medición de filas), la barra en un solo renglón, el prefetch de envíos, el
  selector de dispositivo de Nico, la concordancia «Queda/Quedan» y las filas de fuente y
  acciones de las respuestas. La 9.9 agregó el ESP de Nico por área (`puente_nico`), su
  selector en Empresa y áreas, el alcance Dispositivo/Área/Toda la organización en Nico y
  respuestas agregadas por área y organización.
- Etapa 8 de ajustes finos: hojas que acomodan tablas y tarjetas sin encimarse; títulos
  «formato · lugar · periodo»; edición del formato por clic en la hoja con pestañas Hoja/Tarjetas;
  Reportes/Programados a todo el ancho; espera de «Generando» con hoja esqueleto y pasos reales;
  confirmaciones y avisos con el diseño de Núcleo; estándar de formularios en modal; Temperatura
  a la mitad del Panel; barra sin título, hoja más ancha al abrir y lista de reportes en dos
  renglones.
- Reportes rediseñado: la hoja se ajusta completa en un visor con zoom (`−`, porcentaje,
  `+`, «Ajustar» y Ctrl + rueda), las acciones viven en una barra sobre la vista y la lista
  tiene pestañas Reportes/Programados, buscador, filtros por panel y chips, archivado y
  «Generar de nuevo». En móvil la lista y la vista se alternan con «Volver».
- El asistente de reportes muestra la hoja completa en el paso 3 y el visor de Nico AI usa
  los mismos controles de zoom.
- «Empresa y áreas» queda sin scroll: resumen compacto de la empresa con logo y color, la
  marca se edita dentro de «Editar datos» y la tabla de áreas se ajusta al ancho.
- Generación de reportes en segundo plano: la API responde al momento con el reporte en
  «Generando», un servicio de cola calcula cifras, redacta y arma el PDF, y la lista se
  actualiza sola. Los programados envían el correo al terminar y los fallos guardan el mensaje.
- Lista de reportes con búsqueda por título, filtros por área, formato, origen, estado y fechas,
  archivados, «Generar de nuevo» y «Archivar» con confirmación.
- La app móvil muestra el estado de cada reporte, permite buscar y filtrar por origen, y bloquea
  el PDF mientras se genera o si falló.
- Nico AI entiende el formato del reporte, rangos de fechas explícitos, alcance por áreas o toda
  la organización, y la hora y el día al programar.
- Reportes con la marca de la organización: logo validado con Pillow y servido solo con sesión,
  y color propio para títulos, barras y gráficas del PDF (los colores de estado no cambian).
- Hojas de reporte configurables por formato: carta o A4, vertical u horizontal, portada con
  logo y firmas, y largo del análisis (breve, normal o detallado) sin cambiar el modelo de IA.
- Ajustes por tarjeta en los formatos: título propio, filtro por área o dispositivo, decimales y
  nota al pie, respetados por la web y el PDF.
- Reportes con contenido nuevo: cumplimiento contra los límites de advertencia, comparativo
  contra el periodo anterior, tabla por dispositivo, gestión de alertas, disponibilidad,
  incidentes principales y observaciones. Las cuatro plantillas incluyen estas tarjetas en una
  versión nueva y los reportes viejos muestran «Sin datos para este reporte».
- Anexo CSV de las lecturas de cada reporte, descargable y opcional adjunto al correo desde la
  configuración del formato (comprimido en ZIP si pasa de 5 MB).
- Reportes con alcance flexible (un área, varias áreas o toda la organización), periodo
  personalizado de hasta 31 días y un asistente de tres pasos con vista previa de las cifras
  reales sin llamar a la IA. «Uno por cada área» conserva el comportamiento anterior.
- Programaciones de reportes administrables desde la web: crear, editar, pausar, reanudar y
  «Enviar prueba ahora» (solo a quien la pide, sin mover las fechas). Se elige la hora, el día de
  la semana o del mes (1–28) y el formato. Solo ADMIN y SUPER las administran; ANALISTA las
  consulta, y ya no se eliminan.
- Formatos de reporte en el servidor, compartidos por la organización: cuatro plantillas
  (Ejecutivo, Cumplimiento, Operativo detallado e Incidentes), versiones al guardar,
  predeterminados de la organización y de cada área, duplicar, archivar y consultar versiones.
  La web y Nico AI crean y editan formatos por la API; las plantillas se duplican antes de
  tocarlas.
- El PDF de los reportes se genera en el servidor con la versión del formato del reporte y la
  web lo descarga directamente, igual que la app y los correos.
- Aviso para que ADMIN y SUPER suban a la organización los formatos que quedaron guardados en
  el navegador, o los descarten.
- Dictado por voz en los chats de Nico AI de la web y de la app (0.2.7): un micrófono junto al botón de enviar
  transcribe en español lo que se dice y, al terminar de hablar, el mensaje se envía solo; a lo dictado Nico
  siempre contesta en voz alta.
- Voz propia de Nico, masculina y amigable, generada en el servidor e igual en la web y en la app; se lee por
  fragmentos para que suene continua y, si el servidor no responde, se usa la voz del navegador o del teléfono.
- Opción «Leer respuestas» (bocina junto al micrófono) para que Nico lea en voz alta también las respuestas a
  mensajes escritos; la preferencia se recuerda.
- Voz de Nico más natural (Supertonic 2, masculina, local): lee bien cifras, unidades, siglas y fechas, y empieza
  a hablar antes (primer fragmento corto y modelo precargado). Dictado más rápido y con menos memoria en el
  servidor (Whisper sin MKL, precarga al tocar el micrófono, fin de frase en 1 s) y barra de avance mientras se
  transcribe. App 0.2.8.
- La voz de Nico lee por frases completas (sin cortar en comas, que daban entonación de final), dice «Nico» en lugar
  de «Nico ei ai» y no lee los signos de menú (›). App 0.2.9.

### Corregido

- Firmware 1.1.5: la configuración del dispositivo (nombre, intervalo y umbrales) llega al ESP32
  por la cola de `escuchar_mqtt` (retenida en `nucleo/devices/<código>/config`, publicada solo por
  esa conexión y otra vez en cada reconexión) y el ESP informa `intervalo_seg` y `bateria_v`; si el
  intervalo no coincide se le reenvía y «Sin conexión» usa el intervalo más largo.
- Firmware 1.1.6: el zumbador pulsa con el RMT en lugar de un PWM a 1 Hz que dejaba el LEDC a
  medias y hacía fallar el reinicio suave de mpremote.
- El canal en vivo (panel, alertas y avisos de Nico) ya no se desconecta cada pocos segundos: redis-py 8 cortaba
  la lectura a los 5 s, justo lo que Channels espera un mensaje, y cada conexión caía con «Timeout reading».

### Eliminado

- Voz de Nico en la web: el chat ya no tiene micrófono, lectura en voz alta ni botón para callar a Nico; dictar y
  oír a Nico queda solo en la app móvil. Se quitan también el dictado de respaldo con Whisper del servidor, el
  permiso de micrófono y la reproducción de audio de la web; la voz del servidor queda para la app.

## [0.9.0] - 2026-11-18 · SRS 82 %

### Agregado

- Voz de Nico en la web: el mensaje dictado se envía solo al terminar de hablar, Nico contesta con su propia voz
  masculina (Piper, en el servidor) y se puede activar que lea también las respuestas a lo escrito. En Brave,
  Firefox y otros navegadores sin servicio de dictado, el audio se transcribe en el servidor con Whisper.
- Solicitud de acceso desde el inicio de sesión: el administrador la aprueba desde el enlace del correo y Nico
  envía la bienvenida con una contraseña temporal que se cambia al entrar.
- Landing pública en `info.bynucleo.com` con planes, dispositivo interactivo y Nico como guía.
- Respaldo de lecturas sin conexión en microSD, pendiente de probar con una tarjeta real.

### Cambiado

- Los avisos de alerta llegan a los supervisores del área, los administradores y el operador asignado.
- El SRS pasa a la revisión 2, alineada con el sistema real y pendiente de validación por las partes; la revisión
  anterior se conserva en `Docs/PDFs/SRS-rev1.pdf`. El avance de todas las versiones se recalculó con sus criterios.
- El SRS define los proveedores: Ollama como IA local, Gmail para el correo y Firebase Cloud Messaging para las
  notificaciones push.
- El SRS define el intervalo de muestreo como programable según las necesidades de cada área, de 5 a 120 segundos.
- Los dispositivos nuevos miden cada 60 segundos por defecto; los ya registrados conservan su intervalo.
- Los correos de Núcleo usan la paleta oficial y los íconos de la web, llegan firmados por Nico y con un asunto
  más claro.

### Corregido

- El CCS811 físico vuelve a reportar la calidad del aire a la plataforma.

## [0.8.0] - 2026-11-16 · SRS 80 %

### Agregado

- ESP32-S3 físico midiendo temperatura y humedad en producción.
- Consola de administración con seguridad, accesos, equipos y auditoría.
- Vigía externo que revisa los servicios cada 15 minutos.
- Modo claro y oscuro en la app y estado de los sensores en la plataforma.

## [0.7.0] - 2026-11-15 · SRS 67 %

### Agregado

- Respaldos cifrados con prueba mensual de restauración.
- Firewall, auditoría y avisos de fallas.
- Actualización remota del firmware, pendiente de confirmar en la placa.
- MQTT dentro de WebSocket para los ESP32.

## [0.6.0] - 2026-11-11 · SRS 64 %

### Agregado

- Producción en `bynucleo.com` con HTTPS mediante Cloudflare Tunnel.
- El dispositivo como llave de Nico AI.
- Opción «Reducir animaciones» en la app.

## [0.5.0] - 2026-11-10 · SRS 62 %

### Agregado

- Notificaciones push con la app cerrada y avisos con sonido.
- Selector de dispositivos en la app para supervisores.

## [0.4.0] - 2026-11-09 · SRS 57 %

### Agregado

- Primer despliegue en el servidor y publicación del APK para Android.

## [0.3.0] - 2026-11-08 · SRS 54 %

### Agregado

- Web y app conectadas a la API con canal en vivo.
- Agente de IA, reportes y simulador de dispositivos.

## [0.2.0] - 2026-11-04 · SRS 26 %

### Agregado

- Interfaces web y móvil con datos simulados.

## [0.1.0] - 2026-10-24 · SRS 25 %

### Agregado

- API con roles por organización, modelo de datos, broker MQTT y firmware base.
