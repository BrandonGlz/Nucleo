# Estructura de la app móvil

## Decisión

La app móvil usa Expo SDK 58 con React Native 0.88, React 19.3 y JavaScript/JSX.
Se eligió Expo para compartir el lenguaje con la web y evitar configurar Android
Studio o Xcode en esta etapa. No hay carpetas nativas `android/` ni `ios/`
versionadas; Expo las genera cuando haga falta una compilación nativa. Los
identificadores `com.nucleo.mobile` son provisionales.

## Estructura

```text
Mobile/
├── src/
│   ├── api/<modulo>.js             # rutas del backend como constantes, un archivo por módulo
│   ├── api/index.js                # punto único de importación
│   ├── components/ui/              # sistema de diseño en React Native; index.js reexporta
│   │   ├── Texto.js                # T: texto con Plus Jakarta Sans por peso
│   │   ├── Icon.js, icons.js       # íconos de lucide-react-native por nombre
│   │   ├── Logo.js                 # Logo y LogoMark (react-native-svg)
│   │   ├── Basicos.js              # Badge, StatusBadge, IconCircle, Avatar, Battery, Card,
│   │   │                           # Button, IconButton, Input, Chip, Tabs, Toggle, ActivityFeed
│   │   ├── mov.js                  # MOV (duraciones y curvas), useSigue, usePresion, reloj del brillo
│   │   ├── Esqueleto.js            # Skeleton y sus variantes (línea, bloque, fila, tarjeta, gráfica)
│   │   ├── Hoja.js                 # HojaInferior (components/HojaInferior.js la reexporta)
│   │   ├── Opciones.js             # CampoSelector, FilaOpcion, BuscadorOpciones y filtrarOpciones
│   │   ├── Graficas.js             # Sparkline y TrendChart (react-native-svg; Alerta y Nico AI)
│   │   └── TabBar.js               # barra inferior flotante
│   ├── components/graficas/        # gráficas de variable (ver «Gráficas»): GraficaVariable,
│   │                               # TarjetaGrafica, LeyendaGrafica, SparklineVariable, useCursor, colores
│   ├── components/Pantalla.js      # zona oscura + hoja clara, con scroll y recarga; con la prop
│   │                               # `lista` el scroll es un FlatList (listas largas)
│   ├── components/                 # Medidor, BarraRango, Cabecera, Alerta, EstadoError,
│   │                               # HealthStatusCard, ModuloBase, Movimiento,
│   │                               # ReporteChat, SelectorDispositivo
│   ├── context/SesionContext.js    # sesión: restaura la guardada y la valida con /auth/yo/
│   ├── context/TemaContext.js      # tema del sistema o elegido; TemaFijo para zonas fijas
│   ├── context/PreferenciasContext.js  # preferencias del perfil; useAnimaciones()
│   ├── hooks/useDatos.js           # (cargar, deps, { clave }) → { estado, datos, error, reintentar };
│   │                               # caché por clave explícita (utils/claveDatos.mjs)
│   ├── hooks/useOperador.js        # OperadorProvider: dispositivo, lecturas, umbrales, alertas
│   ├── hooks/useAvisos.js          # campana: alertas (lo visto, en el teléfono) + avisos de la API
│   ├── hooks/useHealthCheck.js
│   ├── hooks/useMantenimiento.js   # estado del modo mantenimiento (503 con X-Mantenimiento)
│   ├── modules/index.js            # registro: acceso, publicas (sin sesión) y modulos
│   ├── modules/<modulo>/           # acceso (MarcoAcceso, AccesoScreen, SolicitarAccesoScreen),
│   │                               # panel, historico, mediciones (detalle de variable),
│   │                               # alertas (lista, detalle y HojaResolver), agente (Nico AI
│   │                               # con voz y ConversacionesScreen), notificaciones, perfil (foto, sesiones y
│   │                               # contraseña), reportes, estado;
│   │                               # dispositivos fuera de la navegación
│   ├── modules/reportes/tableros/  # pestaña «Tableros» de Reportes (lista, vista y tarjetas)
│   ├── modules/mantenimiento/      # AvisoMantenimiento: alerta a pantalla completa con «Aceptar»
│   ├── modules/actualizacion/      # AvisoActualizacion: hoja «Hay una nueva versión»
│   ├── modules/agente/BurbujaNico.js  # burbuja flotante de Nico (solo con motivo), useMotivoNico()
│   ├── modules/agente/estadoNico.js   # respuesta de Nico en curso / lista sin ver, para la burbuja
│   ├── navigation/AppNavigator.js
│   ├── services/api/client.js
│   ├── services/api/health.js
│   ├── services/config.js          # USAR_MOCKS, token y pedir() con Authorization
│   ├── services/sesionGuardada.js  # token, usuario e inicio en expo-secure-store
│   ├── services/avisosEnVivo.js    # avisos de la campana en memoria, compartidos
│   ├── services/actualizacion.js   # lee version.json, descarga la APK y abre el instalador
│   ├── services/mantenimiento.js   # pone las peticiones en espera y las repite al volver el servicio
│   ├── services/mock/              # datos.js, handlers.js y analitica.js
│   ├── services/<dominio>.js       # auth, dispositivos, lecturas, alertas, umbrales, usuarios,
│   │                               # organizaciones, agente, reportes, analitica, solicitudes,
│   │                               # notificaciones (push) y tiempoReal (canal en vivo)
│   ├── utils/                      # convertir.js, formato.js (diaRelativo), formatDate.js,
│   │                               # claveDatos.mjs, mantenimiento.mjs y graficas.mjs (+ pruebas)
│   └── theme.js                    # colors.light/dark, marca, space, radius, font
├── App.js
├── index.js
├── app.json
├── package.json
├── package-lock.json
├── .oxlintrc.json
└── .env.example
```

- `App.js` carga las cinco variantes de Plus Jakarta Sans (`@expo-google-fonts`) y monta
  `SafeAreaProvider`, `TemaProvider`, `SesionProvider` y `AppNavigator`.
- `AppNavigator` usa `native-stack` en la raíz: sin sesión, `Acceso` y las `publicas`
  (`SolicitarAcceso`); con sesión, `Principal` (pestañas de `bottom-tabs` con el `TabBar` propio:
  Panel, Alertas, Histórico, Nico AI y Mi perfil) más las pantallas apiladas `Variable`,
  `DetalleAlerta`, `Notificaciones`, `Reportes`, `TableroAnalitica`, `Sesiones` y `Contrasena`.
  Alertas, Histórico, Notificaciones y Nico AI solo aparecen para cuentas con
  organización (`permiso`); Reportes y sus tableros, para ADMIN, SUPER y ANALISTA.
- Cada entrada de `modules/index.js` lleva `nombre`, `titulo`, `Pantalla` y, si va en la
  barra inferior, `pestana` con el ícono.
- `OperadorProvider` hace una sola consulta para todas las pestañas y la repite cada 30 s.
- `theme.js` tiene los tokens de `Docs/Mockups/fuente/estilos` en camelCase; el tema sigue
  al sistema (`userInterfaceStyle: "automatic"`) y el Perfil lo puede fijar.
- `utils/formato.js` → `diaRelativo(iso, {largo})` es el único que decide «Hoy» / «Ayer» / fecha
  según el día local de la fecha; `cuando`, `diaCorto` y `haceCuanto` lo usan.
- `react-native-web` y `react-dom` permiten abrir la app en el navegador con `npm run web`.

## Controles, movimiento y carga

Se llevó a la app, con criterio nativo, lo que la web hizo en «Controles de barra», «Select y Desplegable»,
«Movimiento y carga» y «Pestañas: sección vs. filtro»
([`frontend/estructura-frontend.md`](../frontend/estructura-frontend.md)). Solo se mejoraron los componentes que ya
existían; las props nuevas son opcionales y las pantallas siguen funcionando sin cambios.

**Tokens** (`theme.js`):

| Token | Valor | Uso |
| --- | --- | --- |
| `control.alto` / `altoSm` | 44 / 36 | `Input`, `Tabs`, `Button` md y selectores / `Chip`, `Tabs` y `Button` pequeños |
| `control.toque` | 44 | área táctil mínima: si el control es más bajo se completa con `hitSlop` vertical |
| `control.relleno`, `borde` | 3, 1 | hueco de la cápsula de `Tabs` y grosor del borde (la opción mide alto − 2 × (relleno + borde)) |
| `control.letra` / `letraSm` / `peso` | 14 / 13 / 600 | letra de los controles normales y pequeños |
| `colors.*.controlBorde` | #969C91 · #575E5A | borde de todos los controles (mismo valor que `--control-borde`) |
| `colors.*.controlFondo` | #F3F4F0 · #202323 | fondo de todos los controles |
| `colors.*.skelBrillo` | blanco 70 % · 5,5 % | brillo del esqueleto |
| `mov.rapido` / `base` / `lento` | 140 / 220 / 320 ms | ver «Movimiento» |
| `sombraFlota` | sombra + `elevation` | hojas y capas que flotan |

`conAlfa(hex, a)` da un color con transparencia. El realce (verde, aro, borde fuerte) solo aparece al presionar,
al seleccionar y con foco; en reposo todos los controles comparten fondo y borde.

**Controles** (`components/ui/Basicos.js`, todos en cápsula y con la misma letra):

- `Input`: `size` «md» (44, antes 52) o «sm» (36); con foco, borde y aro verdes (`boxShadow`); con `error`, borde de peligro.
- `Chip`: `size` «sm» (36, por defecto) o «md» (44); `count` y `atencion` (ver Pestañas); color y borde pasan en 140 ms.
- `Button`: tamaños sm 36 / md 44 / lg 56; el `secondary` usa el fondo y el borde de los controles; `loading`
  (ver «Carga»).
- `Tabs`: `size` «sm» (el viejo `compacto` sigue funcionando y equivale a «sm»), `accessibilityLabel`. El fondo y el borde
  van en el **mismo** contenedor, con radio = alto / 2 medido con `onLayout`. Antes el borde era una capa aparte
  (`absoluteFill`, radio 999, sin fondo): en Android se dibujaba como una raya recta a la izquierda de todos los `Tabs`
  (0.2.27). Como los hijos absolutos se colocan desde el interior del borde y `onLayout` mide desde el exterior, la
  pastilla resta `control.borde` a su posición. Regla: nunca una capa de borde aparte ni radio 999 en una vista sin fondo.
- `Segmentado` (`ui/Segmentado.js`): control de ancho completo para **filtrar una lista** (la forma «filtro» de las
  pestañas de la web) cuando las opciones son pocas y deben verse todas sin deslizar. Partes iguales con el **nombre
  arriba y el número abajo** (`Cuenta`: burbuja neutra, verde solo con `atencion`); una sola pastilla que se desliza con
  `translateX` en el hilo nativo (el ancho no se anima, sale de medir la cápsula); mismo borde y fondo que `Tabs`
  (en el mismo contenedor, radio medido); etiqueta de una línea con `adjustsFontSizeToFit` y sin alturas fijas.
  Ítems `{ id, label, count?, atencion? }`; sin `count` reserva el hueco. Cabe con cuatro opciones de hasta 11 letras en 360 px
  (cada parte mide 80). Lo usan Alertas (Todas · Pendientes · Atendidas · Descartadas) y Notificaciones (Todas · Sin leer ·
  Alertas · Sistema). `FilaChips` se eliminó (0.2.29): Reportes usa la hoja de Filtros y ya no lo usa
  (sus filtros viven en una hoja).

**Pestañas: sección vs. filtro.** `Tabs` tiene `tipo`: `"seccion"` (por defecto) muestra el `icon` de cada ítem y va en
su barra; `"filtro"` ignora los íconos y va dentro del bloque de la lista que filtra (tamaño `sm`). Cada ítem acepta
`count` y `atencion`; `Chip` acepta `count` y `atencion` igual. El contador es una burbuja neutra y solo se pinta
verde con `atencion` (p. ej. `atencion: pendientes > 0`). El nombre accesible lo incluye («Pendientes (3)») cuando
la etiqueta es texto. Las pantallas aún no usan `icon`, `tipo` ni `atencion`: quedan listos para cuando se pida.

**Selectores en hoja** (`SelectorDispositivo`, `SelectorAlcance`, `components/ui/Opciones.js`): el disparador es
`CampoSelector` (cápsula de 44, borde sutil, valor truncado, chevron); la hoja es `HojaInferior` con superficie del
tema y `sombraFlota`; cada opción es una `FilaOpcion` con textos de una línea («…»), borde sutil y, la elegida, fondo
`accentSoft`, borde de acento y check. Con más de 8 opciones (`UMBRAL_BUSQUEDA`) aparece `BuscadorOpciones`, que
ignora acentos y mayúsculas (`filtrarOpciones`); la hoja sube con el teclado (`evitarTeclado` de `HojaInferior`) y
dice «Sin resultados» si nada coincide.

**Movimiento** (`components/ui/mov.js`; `MOV` se sigue importando de `components/ui`):

| Token | Valor | Uso |
| --- | --- | --- |
| `MOV.rapido` | 140 ms | color de chips, interruptor, presionado |
| `MOV.base` | 220 ms | pastilla de `Tabs`, entrada de bloques (`Aparece`), salida de hojas |
| `MOV.lento` | 320 ms | entrada de hojas |
| `MOV.entrada` / `MOV.salida` | `bezier(.16,1,.3,1)` / `bezier(.4,0,1,1)` | lo que aparece (frena) / lo que se va (acelera) |
| `MOV.curva` | `bezier(.2,0,0,1)` | lo que solo se mueve (pastilla, interruptor) |

`HojaInferior` sube en 320 ms y baja en 220 ms con su fondo (antes 320/280). `Button` y `Chip` se encogen a 0,97 al
presionar (`usePresion`), con el driver nativo. Solo se animan `transform` y `opacity`; todo pasa por `useAnimaciones()`,
así que «Reducir animaciones» o el ajuste del teléfono lo dejan instantáneo. En la app no hay toasts ni menús flotantes:
no se agregaron.

**Carga** (`components/ui/Esqueleto.js`): `Skeleton` pinta la base del tema con un brillo (`colors.*.skelBrillo`) que la
cruza en 1,8 s; todos los esqueletos comparten un solo reloj nativo (arranca con el primero y se detiene con el último) y
con «Reducir animaciones» quedan quietos. Variantes: `SkeletonLinea`, `SkeletonBloque`, `SkeletonFila` (círculo + dos
líneas, `marca` opcional), `SkeletonTarjeta` (`lineas`, `avatar`, `bloque`) y el ya existente `SkeletonGrafica`.
`<Button loading>` deja el contenido invisible en el flujo (el ancho no cambia), pone un spinner encima, ignora los
toques y marca `busy`; no se atenúa como `disabled`.

## Datos simulados

Con `EXPO_PUBLIC_USE_MOCKS=true` cada servicio responde con `services/mock/handlers.js`,
con la forma del contrato (listas paginadas, campos del modelo relacional, fechas
ISO 8601, unidades `°C`, `%HR` y `ppm`). La sesión simulada es siempre la del operador
(`OPER`) Luis Ortega, con Núcleo T-01 asignado; `error@nucleo.mx` devuelve el error de
credenciales. `EXPO_PUBLIC_MOCK_ESTADO` fuerza `cargando`, `vacio`, `error` o
`sinConexion`; `EXPO_PUBLIC_MOCK_CERRAR_SESION=error` hace fallar solo el cierre de una
sesión (la lista carga normal) para revisar el error dentro de la hoja de Sesiones. Al
poner la bandera en `false` las pantallas llaman a la API sin cambios.

## Comunicación con el backend

La app consume el mismo contrato que la web:
`Context/api/contrato-api.md`. La URL se toma de
`EXPO_PUBLIC_API_BASE_URL`; Expo solo expone al cliente las variables con ese
prefijo.

- Emulador Android: `http://10.0.2.2:8000/api/v1`.
- Simulador iOS: `http://localhost:8000/api/v1`.
- Teléfono físico: `http://IP_LOCAL:8000/api/v1`.

Para un teléfono físico, Django debe escuchar en `0.0.0.0:8000` y la IP local
debe estar en `DJANGO_ALLOWED_HOSTS`. La app nativa no necesita configurar CORS,
pero el backend sí valida el encabezado `Host`.

## Acceso y solicitud de cuenta

`MarcoAcceso` es el marco de las pantallas sin sesión, como `.acceso` en la web: zona superior con
el logo y Nico asomado sobre la hoja del formulario (`assets/nico-acceso-claro.webp` y
`nico-acceso-oscuro.webp`, según el tema; fuentes en `Docs/Nico/`, fuera de git). Con el teclado
abierto la hoja sube y se recorre hasta los campos; respeta «Reducir animaciones».

«Solicita una cuenta» abre `SolicitarAccesoScreen`: elige organización y área
(`GET /auth/solicitar-acceso/`) y manda nombre, apellidos y correo (`POST`, 204). Nico avisa a los
administradores, que la aprueban desde la web (`/solicitudes/<num>`); la persona recibe por correo
una contraseña temporal que cambia al entrar. Contrato en
[`api/contrato-api.md`](../api/contrato-api.md#solicitud-de-acceso).

## Autenticación

La pantalla de salud es pública. El resto de la API exige el token de DRF
(`Authorization: Token <token>`): `services/config.js` lo agrega a cada petición
después de iniciar sesión. Token, usuario y fecha de inicio se guardan cifrados con
`expo-secure-store` (`services/sesionGuardada.js`; en la web no se guardan). Al abrir la app la
sesión guardada se valida con `/auth/yo/` (sin red se entra con el usuario guardado). Vale 30 días
desde el último inicio de sesión; aparte, el servidor la cierra tras `NUCLEO_TOKEN_DIAS_SIN_USO`
(7) días sin uso, y cualquier 401 la borra y vuelve al acceso. No se guardan contraseñas en el
dispositivo. En producción la API debe servirse por HTTPS.

Si la cuenta tiene la verificación en dos pasos, el acceso pide el código de la app de
autenticación (o uno de recuperación) después de la contraseña. Se configura solo en la web: si
el rol la exige y aún no la tiene, la app cierra esa sesión y avisa que se configure en Mi
perfil de la web. «¿Olvidaste tu contraseña?» pide el enlace por correo
(`POST /auth/recuperar/`); la contraseña nueva se elige en la web.

## Alertas, campana, perfil y reportes

- **Atender o descartar** (botón o gesto) abre `alertas/HojaResolver.js`, que pide la nota
  obligatoria (5 a 500 caracteres, como la API y la web).
- **Campana:** junta las alertas de medición con los avisos de `/avisos/` (`services/avisosEnVivo.js`,
  se piden al entrar, al volver al frente y al abrir el Panel o la campana; los nuevos llegan en
  vivo como `aviso.nuevo`). Un aviso REPORTE abre Reportes con ese reporte resaltado; uno USUARIO,
  Mi perfil.
- **Mi perfil:** foto con `expo-image-picker` desde la galería o la cámara (con permisos), vista
  previa circular en una hoja, reducción a 1024 px con `expo-image-manipulator` antes de
  `POST /auth/foto/` (JPEG, PNG o WebP ≤ 5 MB; HEIC/HEIF se convierte) y `DELETE /auth/foto/` para
  quitarla; datos según el rol: área (o «Área a cargo» del supervisor), dispositivo y, solo para
  SUPER, los operadores de su área (`/usuarios/` responde 403 a OPER y ANALISTA). Ya no muestra el
  diagnóstico «Estado de la API»: la ruta `Estado` se retiró de la navegación y `components/EstadoError.js`
  conserva solo su tarjeta de error con «Reintentar». Conserva el acceso a Reportes (única entrada
  directa además de los avisos), seguridad y cierre de sesión.
- **Reportes** (`modules/reportes/ReportesScreen.js`, ADMIN, SUPER y ANALISTA; se abre desde Mi
  perfil y los avisos): arriba de la lista hay un buscador y un solo botón **«Filtros»** que abre una
  `HojaInferior` con origen (Todos, Manual, Programado, Nico AI) y periodo (Todos, Este mes, Mes
  pasado, Últimos 7 días → `?desde=&hasta=`); el botón lleva un punto cuando hay filtros activos y
  «Limpiar» los quita sin tocar la búsqueda. Las tarjetas son compactas: título «formato · área», una
  línea discreta con periodo y fecha de generación, insignia de estado solo si no está listo
  (Generando…, Falló o Archivado) y resumen de máximo 2 líneas (o el error si falló). Tocar la
  tarjeta abre el **informe en la app** (`InformeVista.jsx`, `GraficasInforme.js`, `informe.js`;
  plantilla según `formato_plantilla`, un formato propio se ve como Operativo detallado) con
  la misma composición y gráficas que el PDF y la web: Ejecutivo en dos bloques (resumen, medidor,
  cifras clave y variables; tendencias con banda y fuera de rango en rojo, barras con meta, mapa de
  calor hora × día y hallazgos) y una hoja esencial para Cumplimiento, Operativo detallado e
  Incidentes. Sin tablas densas: el anexo de lecturas/incidentes se muestra como lista de tarjetas
  compactas, un renglón por variable con su unidad (la tabla completa va en el PDF). Los reportes
  viejos sin `cumplimiento.graficas` muestran sus tendencias desde `cifras.series`. El botón
  atrás de Android cierra el informe y vuelve a la lista. La cabecera (botón neutro) y el menú
  **«⋯»** tienen **«Abrir PDF»** (se descarga y se comparte con el menú del teléfono); el «⋯» conserva **«Historial de envíos»**
  (`envios`: fecha, origen, quién, destinatarios, resultado y error). Arriba tiene las pestañas
  **Reportes | Tableros** (de sección, con ícono, en la zona oscura). Un aviso de reporte siempre
  entra por «Reportes».
- **Tableros de Analítica** (pestaña «Tableros» y pantalla `TableroAnalitica`, solo consulta):
  - La lista muestra los tableros de la organización (★ en el predeterminado), con nombre y
    descripción; el buscador filtra por ambos. Las plantillas se crean o duplican desde la web.
  - La vista de un tablero (`modules/reportes/tableros/TableroScreen.js`, rediseño 0.2.29 al estilo
    de la web adaptado a móvil) abre con una barra compacta: `Tabs` de periodo (Hoy / 7 días / 30 días,
    sin personalizado; solo se muestra el rango si el tablero trae un periodo viejo) y el **selector de
    página** (si hay más de una) en la misma fila; en 320 px la página pasa debajo. El selector es una
    cápsula de 36 px con el nombre actual en una línea (elipsis y `accessibilityLabel` completo) que
    abre una `HojaInferior` con la lista de páginas en `FilaOpcion` (nombre completo, número de
    tarjetas y check en la actual): nunca chips en un `ScrollView` que se corten. Debajo quedan
    «Filtros» (áreas y dispositivos, que no están en la barra) y el texto discreto «Actualizado hace…»;
    no hay botón de actualizar porque jalar para refrescar ya cumple esa acción.
  - Las tarjetas usan el lenguaje de la web: fondo del tema (o velo del color elegido), **borde fino de
    1 px** mezclado con el color de la tarjeta (`colorBordeTarjeta`; «grueso» no engorda la tarjeta
    móvil), radio 16 y encabezado discreto con punto de 8 px del color de la tarjeta y título de 12 px
    (sin círculo de ícono). Los **KPI van siempre en cuadrícula de dos columnas compactas** (también
    en 320–360 px, con hueco si queda uno solo): título chico, cifra 26 con unidad, variación
    «▲ +2.3 % vs anterior», meta opcional con semáforo y sparkline medido al ancho de la tarjeta. Las
    **gráficas y listas van debajo a todo el ancho**, en orden `y` y luego `x`, con la misma cabecera
    discreta; los esqueletos de la primera carga imitan esa rejilla (`CargandoTablero`). Se conservan
    `TarjetaSegura`, `porcentaje()` y las coordenadas finitas del SVG.
  - Las gráficas son SVG propio con `react-native-svg`: tendencia, medidor, barras horizontales,
    barras apiladas, dona, histograma, mapa de calor y dispersión. Ranking, matriz, tiempo de
    atención y disponibilidad se muestran como listas con barra fina, nunca como tablas densas.
  - Tocar una barra, un sector, una fila, una celda o un área de la leyenda aplica un solo filtro
    cruzado con su chip y ×; la tarjeta de origen resalta lo elegido y atenúa el resto. Cambiar de
    página lo quita.
  - Los datos son en vivo: WebSocket de la app con espera de 5 s, consulta cada 60 s si el periodo
    incluye «ahora», jalar para refrescar y «Actualizado hace…». Hay estados de carga, sin datos,
    error con «Reintentar» y sin conexión. No hay CSV, PNG, PDF ni editor.
  - Las tarjetas siguen el tema de la app: en oscuro el fondo es la superficie con un velo del color y la
    letra y las gráficas usan una versión clara del color (`tableros/colores.js`, `estiloTarjeta(tarjeta, c, oscuro)`).
  - Los íconos y textos de los tipos son los mismos de la web (`ICONOS_TIPO`); las consultas usan
    `services/analitica.js` (`tableros-analitica/`, `analitica/consulta/` y `analitica/hallazgos/`).
    En mocks, `services/mock/analitica.js` genera las cinco plantillas/tablero de ejemplo y los
    datos de las 15 tarjetas; con `EXPO_PUBLIC_MOCK_ESTADO=vacio` todas quedan sin datos y con
    `sinConexion` la consulta del tablero falla como una API sin red.

## Nico AI en la app

`modules/agente/AgenteScreen.js` es el chat (con dictado y voz). Igual que la web:

- Un solo selector de alcance en hoja inferior (`components/SelectorAlcance.js`): dispositivos,
  áreas y «Toda la organización» (ADMIN y SUPER); el OPER no lo ve. Si el alcance no puede usar a
  Nico (`GET /agente/estado/?area=` u `?organizacion=1` → `motivo`), muestra el aviso y deshabilita
  el campo.
- Inicio con saludo, resumen del dispositivo (últimas lecturas, pendientes y conexión; solo en
  alcance de dispositivo) y las sugerencias reales de `GET /agente/sugerencias/` (`inicio`).
- Cada respuesta: fila «Basado en» (`fuente`), copiar (`expo-clipboard`), regenerar, 👍/👎 y «Ver en
  Histórico», que abre Histórico con el dispositivo y el «Rango de Nico» (`route.params` desde/hasta).
- Las alertas pendientes que trae una respuesta se atienden o descartan ahí con `HojaResolver`.
- La voz de Nico tiene Pausar/Reanudar y Detener (`modules/agente/voz.js`); texto a voz y lectura en
  [`Context/agente/nico-ai.md`](../agente/nico-ai.md#voz-de-nico-app).
- **Burbuja de Nico** (`BurbujaNico.js`): botón flotante de 48 px sobre la barra inferior (12 px sobre
  la zona segura en los detalles) que **solo aparece con motivo** (`useMotivoNico`, regla pura en
  `utils/motivoNico.mjs` con sus pruebas). Motivos, en este orden de prioridad: respuesta de Nico
  lista sin ver > respuesta en curso > aviso NICO sin leer (`services/avisosEnVivo`, llega en vivo con
  `aviso.nuevo`) > alertas pendientes del alcance (`useOperador`). El estado de la respuesta lo publica
  `AgenteScreen` en `modules/agente/estadoNico.js` (sigue montada al cambiar de pestaña, así que la
  respuesta llega igual; queda «lista» si llega con el chat fuera de la vista, hasta que se abre).
  Al aparecer por un motivo nuevo muestra un globo corto a su izquierda («Nueva respuesta de Nico
  lista», «Nico está respondiendo…», «Nico: Núcleo A-01 se quedó sin conexión», «Alerta pendiente:
  Núcleo T-02 · temperatura», «3 alertas pendientes · 1 crítica») que se oculta solo a los 6 s; cada
  motivo tiene su globo una vez. Tocar la burbuja o el globo abre el chat: con la respuesta, con el
  aviso (que se marca leído) o con «Resume mis alertas pendientes». El contador sigue siendo el de
  alertas pendientes (99+). Entra y sale con escala y opacidad (200 ms; instantáneo con «Reducir
  animaciones»). El globo es región viva «polite» (Android) y se anuncia con `AccessibilityInfo` en
  iPhone. Se oculta en el chat, con el teclado abierto y para quien no tiene organización o acceso a
  Nico; `Pantalla` deja el espacio al final del contenido solo mientras se ve (`useBurbujaVisible`).
  Mismas reglas y textos que la web.
- **Panel sin desplazarse** (`PanelScreen.js`): zona oscura (saludo, campana, equipo con su lápiz de
  renombrar en el mismo renglón, área y tipo en un renglón y la descripción en otro con «…», que se
  despliega al tocarla, cifra de temperatura y su rango) y en la hoja la franja de estado en un
  renglón (ícono + valor; el rótulo va en la etiqueta accesible), humedad, aire y la gráfica de
  temperatura. `useAltoGrafica` mide la zona, el bloque superior y la parte fija de la tarjeta y le
  da a la gráfica el alto que sobra (44–150 px), y lo que aún sobre a las sparklines (hasta +40),
  restando el pie de la barra inferior o de la burbuja si se ve. Con menos de 800 px útiles la cifra
  baja de 88 a 72 y los mosaicos se achican. Solo se desplaza si ni con la gráfica mínima cabe (letra
  del sistema muy grande o una descripción desplegada). Sin conexión la zona deja el equipo en gris,
  la cifra atenuada y el estado real «Sin conexión · Última lectura …»; no muestra ningún texto sobre
  LED o buzzer, porque la app no puede saber qué hace el equipo mientras no reporta.
- **Tipos de área** (solo lectura): el selector de alcance muestra el tipo y la descripción de cada
  área, y el detalle de umbrales dice «Del tipo «X»» o «Personalizado». Se edita en la web (ADMIN).

## Gráficas

Las gráficas de variable de la app (Panel, Histórico y detalle de variable) llevan el lenguaje de las
del Panel de la web ([`frontend/estructura-frontend.md`](../frontend/estructura-frontend.md), «Pantallas
de monitoreo › Panel»), adaptado a móvil y sin tablas. Se dibujan con `react-native-svg`, sin
dependencias nuevas. `TrendChart` y `Sparkline` de `components/ui/Graficas.js` siguen solo en el detalle
de alerta, Nico AI y los tableros.

- **Cálculo** (`utils/graficas.mjs`, puro y con pruebas en `graficas.test.mjs`): limpia los puntos de
  `/lecturas/serie/` (solo números finitos), los agrupa por tiempo si pasan de 200 (30 días por hora
  serían 720; promedio ponderado, mínimo de mínimos y máximo de máximos), ajusta el eje y, comprime los
  huecos, coloca marcas y píldoras y da los textos («Prom 19.8 °C · mín 16.9 · máx 20.9», «Prom 540 ppm ·
  pico 728», «21.6 °C · normal», descripción para lectores de pantalla).
- **Dibujo** (`components/graficas/`): `GraficaVariable` (la gráfica, con `variable`, `puntos`,
  `umbral`, `intervalo` `'hora'|'dia'`, `alto` y `cursor`), `LeyendaGrafica`, `TarjetaGrafica` (título con
  su color, resumen, leyenda y gráfica o esqueleto), `SparklineVariable` (mosaicos del Panel), `useCursor`
  y `coloresGrafica` (paleta por tema; celeste y naranja de la escala no son tokens).
- **Codificación por variable:**
  - Temperatura: línea y área con degradado vertical anclado a `peligro_min`…`peligro_max` (azul →
    celeste → verde en el medio → naranja → rojo; un valor tiene el mismo color con cualquier zoom) y una
    escala fina junto al eje; líneas de peligro.
  - Humedad: azul, franja de confort (rango de advertencia) y sombra del mín–máx; puntos ámbar o rojos donde
    un intervalo salió del confort.
  - Aire: columnas finas del mínimo al pico, una ruta SVG por nivel; normal tenue (45 %), advertencia y
    peligro en color pleno; líneas de advertencia y peligro (sin el mínimo en 0).
- **Comunes:** eje y = rango de los datos + 10 % (mínimo 2 °C, 5 %HR o 60 ppm); un umbral fuera de vista va
  como píldora en el borde («Peligro 28 ↑») y, si cae dentro, como línea con su píldora (las píldoras se
  ocultan si el área es menor de 50 px, como en el Panel); cada hueco de más de 1.5 intervalos se reduce a
  un corte con «⋯ 8 días sin lecturas» (o «⋯ 8 días» si no cabe); el último dato lleva su marcador.
- **Un color por variable:** temperatura = la escala (naranja en íconos), humedad azul, aire verde. Lo usan la
  cifra promedio del Histórico, el ícono del título de cada tarjeta y las sparklines del Panel (la humedad
  va en azul hondo sobre su mosaico verde para que se lea).
- **Cursor:** tocar o arrastrar (`onResponder*`, sin quitar el desplazamiento vertical) muestra una línea,
  el punto y un recuadro compacto con la hora, el valor y el nivel **en texto** («21.6 °C · normal», «Pico
  910 ppm · advertencia»); en gráficas altas agrega el rango del intervalo y en las bajas (menos de 150 px,
  como la del Panel) queda en dos líneas (hora y valor con nivel). Se coloca dentro de la gráfica a un
  lado o arriba/abajo del punto, esquiva las píldoras de umbral y nunca tapa el punto señalado; se retira
  2.5 s después de soltar. `useCursor()` es local por gráfica. Accesibilidad: cada gráfica es un control
  `adjustable` con su descripción y acciones «Intervalo siguiente/anterior»; el recuadro es región viva.
- **Pantallas:**
  - **Panel:** temperatura 24 h o 7 días **por hora** (antes 7 barras por día) con su resumen en el renglón
    que ocupaba el pie; la altura la sigue dando `useAltoGrafica` (48–150 px con los ejes incluidos) y el
    Panel sigue sin desplazarse. Las sparklines de Humedad y Aire usan las 24 h completas, con cortes en los huecos.
  - **Histórico:** la variable elegida con el estilo nuevo, cifra promedio con el color de la variable,
    resumen y leyenda; 24 h/7 días por hora y 30 días por día. La gráfica llena el alto disponible entre
    100 y 300 px (133/197/285 px en 360×780, 390×844 y 430×932) y las cifras Mín/Máx/En rango quedan
    visibles sin scroll ni hueco; el alto se calcula midiendo zona, aviso, rango, cabecera de la tarjeta y
    cifras, nunca la tarjeta que contiene la gráfica (antes se restaba la propia gráfica y en Android
    podía crecer hasta el máximo y empujar las cifras).
  - **Detalle de variable** (`mediciones/MedicionesScreen.js`, el único detalle que hay; se abre desde los
    mosaicos y la tarjeta del Panel): muestra **solo la variable elegida**: su medidor arriba con la última
    lectura, estado y umbral, y una sola `TarjetaGrafica` de 24 h con el resumen, la leyenda, la gráfica
    (155–320 px según la pantalla, 155/219/307 en 360×780, 390×844 y 430×932) y el origen del umbral. Pide
    únicamente la serie de esa variable (`CLAVES_DATOS.medicionesSerie` con la variable en las
    dependencias); ya no trae las tres ni repite Mín/Prom/Máx en tarjetas porque el resumen de la gráfica
    ya los muestra.
- **Rendimiento:** el cuerpo de la gráfica es `memo` y el cursor va en un SVG aparte; la geometría se
  recalcula solo si cambian datos, ancho o alto; con más de 200 intervalos se agrupa.

## Caché de datos y listas largas

`useDatos` guarda lo último que respondió cada consulta para pintarlo al instante y refrescarlo sin
esqueleto. Cada llamada pasa una `clave` del catálogo `CLAVES_DATOS` (`utils/claveDatos.mjs`): no se
usa el texto de la función porque Hermes lo deja igual en el APK. La clave suma el token y los
parámetros, y la caché se borra al cerrar sesión, con 401 y con 4401. `npm test` revisa que cada
llamada declare una clave válida y única. Notificaciones, Alertas y Reportes usan
`<Pantalla lista={{ data, renderItem, keyExtractor, … }}>`: un `FlatList` que solo dibuja las filas
cercanas (Notificaciones llegaba a ~4 600 nodos).

**Precarga.** Al entrar, `PrecargaDatos` (`hooks/usePrecarga.js`) pide en segundo plano lo que abren las pestañas
principales: serie del Panel, Histórico de temperatura de 24 h, notificaciones y datos de Mi perfil. Usa `precargar(clave,
cargar, deps)` con la misma clave y los mismos `deps` que la pantalla; si no coinciden, la pantalla vuelve a pedir. Una
consulta en camino se comparte, y un error de la precarga no se muestra: la pantalla lo pide otra vez al abrirse. No se
precarga lo que depende de un toque (7 días, detalle de una alerta).

**Invalidar.** Tras guardar, `invalidar('<prefijo>')` borra las entradas cuya clave empieza así, descarta las respuestas
que venían en camino y recarga en silencio las pantallas montadas que las usan.

## Aviso de actualización

`services/actualizacion.js` y `modules/actualizacion/AvisoActualizacion.jsx` leen
`https://app.bynucleo.com/version.json` (lo publica `deploy/compilar_apk.sh`: `version`,
`versionCode`, `versionCodeMinimo`, `apk`, `tamano`, `sha256`, `fecha`) y lo comparan con el
`versionCode` instalado. Revisan al abrir y al volver al frente, como mucho cada 15 min (6 h hasta la 0.2.29); si la consulta
falla, reintentan en la siguiente apertura.

- **Opcional** (hay una más nueva): hoja «Hay una nueva versión de Núcleo» con «Actualizar» y «Más
  tarde» (pospone hasta el día siguiente). Solo con sesión.
- **Obligatoria** (instalada < `versionCodeMinimo`, que sale de `expo.extra.versionCodeMinimo` de
  `app.json`): sin «Más tarde» y también en la pantalla de acceso, porque una versión vieja puede
  no lograr entrar.
- **Actualizar** descarga la APK con progreso, comprueba el `sha256`, revisa antes el espacio libre
  («Libera N MB…») y abre el instalador de Android (`expo-intent-launcher`; permiso
  `REQUEST_INSTALL_PACKAGES`; si falta «instalar apps desconocidas», lleva a Ajustes). Al arrancar
  borra las APK descargadas de versiones iguales o menores. En Expo web abre la página de descarga.
  Para probar sin una build, `EXPO_PUBLIC_VERSION_URL` apunta a un `version.json` local.
- El chat no lista conversaciones: la cabecera tiene «Conversaciones» con su contador y, cuando hay
  mensajes, el botón rápido «Nueva conversación».
- `ConversacionesScreen.js`: las 50 últimas conversaciones de la cuenta (AsyncStorage, un hilo por
  alcance), «Nueva conversación» arriba (sobre el teclado, con `KeyboardAvoidingView`), buscador,
  grupos Hoy/Ayer/Esta semana/Antes y renombrar o borrar con pulsación larga.

## Comandos

```bash
cp Mobile/.env.example Mobile/.env
cd Mobile && npm ci
cd Mobile && npm start
cd Mobile && npm run web
cd Mobile && npm run android
cd Mobile && npm run ios
cd Mobile && npm run lint
cd Mobile && npm test
cd Mobile && npm run export:android
cd Mobile && npm run export:web
```

`npm start` abre Expo y muestra un código QR para Expo Go. `npm run web` abre la app en
el navegador. `npm run android` e `npm run ios` requieren el emulador o simulador
correspondiente.

## Verificación realizada

- `npm run lint`: sin avisos.
- `npx expo install --check`: dependencias alineadas con SDK 58 (expo 58.0.23).
- `npx expo export --platform android` y `--platform web`: bundles generados.
- Recorrido de todas las pantallas en el navegador a 390 × 844, en claro y oscuro, y de
  los estados `cargando`, `vacio` y `sinConexion`.
- Pestaña **Tableros** de Reportes probada con mocks en 390 × 844 y 360 × 740, claro y oscuro,
  con ADMIN, SUPER y ANALISTA: lista con predeterminado y plantillas, las 15 tarjetas (gráficas,
  listas y hallazgos), filtros, periodo personalizado, filtro cruzado, estados `vacio` y
  `sinConexion`, y la pestaña Reportes (lista, PDF, envíos y aviso).
- Lista de Reportes (buscador + Filtros en hoja, tarjetas compactas, «⋯» → historial de envíos) y
  Mi perfil sin diagnóstico revisados en Expo web con la API real a 390 × 844 y 360 × 780, claro y
  oscuro (sin probar en un teléfono físico).
- Rediseño de **Tableros** revisado en Expo web con la API real en 390 × 844 y 360 × 780, claro y
  oscuro, y medido además en 320 × 720 y 430 × 932: KPI en dos columnas, gráficas debajo, selector
  de página en hoja, «Filtros», filtro cruzado, estados de carga y sin desbordes horizontales ni textos
  recortados (sin probar en un teléfono físico).
- No se probó en un teléfono ni emulador real.

`npm audit` reporta vulnerabilidades en dependencias transitivas de Expo CLI. No se
aplicó `npm audit fix --force` porque puede romper la compatibilidad del SDK; conviene
revisarlas al actualizar Expo.

## Compilación y publicación

El APK firmado se compila en el equipo de compilación con `compilar-apk-nucleo` (solo cuando se
pide; nunca dos a la vez) y se publica en https://app.bynucleo.com. Cada cambio de `Mobile/` sube
`version` y `android.versionCode` de `app.json` en el mismo commit. Detalle en
[`deploy/README.md`](../../deploy/README.md#app-móvil-apk).

Ya funcionan con la API real: canal en vivo (`/ws/panel/`), registro del teléfono (`token_expo`),
push con `expo-notifications` (Expo + Firebase) y las preferencias del perfil (reducir animaciones,
push y sonido).

## Pendientes

- Publicación en tiendas.

### Sin conexión y última lectura (0.2.28)
- Si el equipo está sin conexión, Panel, Histórico y el inicio de Nico muestran la **última medición registrada**, atenuada, con «Última lectura · 3 dic, 20:57» (`textoUltimaLectura`, `esLecturaVieja` en `hooks/useOperador.js`; `ultimas-lecturas` solo cubre 7 días, así que `completarLecturas` pide lo que falte a `lecturasApi.ultimaLectura`, marcado `historica: true`).
- Si el periodo elegido no tiene datos, las gráficas muestran el último periodo con datos con la marca «hasta el …» (`serieConDatos` en `services/lecturas.js`, `textoHasta` en `components/graficas/hasta.js`).
- El brillo de los esqueletos usa un reloj nativo compartido que se **crea de nuevo en cada arranque** (`components/ui/mov.js`): reutilizar un `Animated.Value` nativo cuyos nodos ya se borraron cierra la app en Android (pasaba al abrir un tablero).
- `utils/estilosNativos.test.mjs` impide estilos solo de web (`light-dark(`, `color-mix(`, `var(--`, `oklch(`) en `Mobile/src`.

### Nico AI (0.2.29)
- Inicio sin medición de alturas (`modules/agente/Inicio.js`): `ScrollView` con `flexGrow: 1` y contenido centrado; sugerencias 2×2 con texto completo (sin `numberOfLines`), 2 en pantallas bajas; una línea discreta con lecturas, conexión («Sin conexión · Última lectura · …» con la `fecha_hora` real de la API) y pendientes. Antes medía con `onLayout` y `numberOfLines`, y en Android el texto no se dibujaba.
- Cabecera: solo «Leer respuestas» (voz) y conversaciones con contador; «Nueva conversación» vive en `ConversacionesScreen`, como en la web.
- Compositor: micrófono y enviar (mientras Nico habla, un solo «Detener»). Pausar/reanudar se eliminó también de `voz.js` (decisión del usuario).
- Respuestas: acciones como 4 íconos grises con la hora; «Basado en N lecturas · periodo ›» en texto gris es el único acceso al Histórico.
- Panel sin conexión: la franja de estado muestra solo «Sin conexión» y la batería (sin fecha); la única fecha es «Última lectura · …» de arriba (decisión del usuario, 2026-12-15, para no contradecir la fecha de conexión con la de la lectura).
