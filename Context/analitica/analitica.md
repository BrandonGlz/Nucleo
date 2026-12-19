# Analítica

Tableros de indicadores que cada organización arma con tarjetas (KPI, tendencias, medidores, barras,
mapas de calor…) sobre sus lecturas, alertas y disponibilidad. Se consultan en vivo en la web
(`/analitica`) y en la app (pestaña «Tableros» de Reportes), se editan en la web, se exportan a CSV,
PNG y PDF y se envían por correo.

## Quién puede hacer qué

| Rol | Ver y exportar | Enviar por correo | Crear, editar, archivar |
| --- | --- | --- | --- |
| ADMIN, SUPER | Sí | Sí | Sí |
| ANALISTA | Sí | Sí | No |
| OPER, ADMINPLAT | No | No | No |

Todo se calcula dentro del alcance del usuario (organización y, para SUPER, sus áreas) con
`common/scoping.py`.

## Backend (`BackEnd/apps/analitica/`)

| Archivo | Qué hace |
| --- | --- |
| `models.py` | `TableroAnalitica` (`tablero_analitica`), `VersionTablero` (`version_tablero`) y `EnvioTablero` (`envio_tablero`) |
| `catalogo.py` | Tipos de tarjeta, opciones, mínimos de tamaño, paleta, apariencia y la validación de la `conf` (`validar_conf`) |
| `filtros.py` | Periodo (hoy, 24h, 7d, 30d, mes, mes anterior, 90d), áreas, dispositivos y filtro cruzado |
| `consultas.py`, `tarjetas.py` | Un barrido compartido por variable en TimescaleDB y el cálculo de cada tipo de tarjeta |
| `servicio.py` | Arma la respuesta de una página; caché de 60 s por consulta |
| `exportacion.py` | CSV por tarjeta (protegido contra fórmulas) |
| `hallazgos.py` | Textos de «Hallazgos» con la IA local (mismo modelo y `num_ctx` que Nico AI); reglas locales si falla o tarda más de 60 s; caché de 10 min |
| `envios.py` | Correo del tablero con las páginas en PNG, plantilla de Núcleo y registro en `EnvioTablero` |
| `management/commands/medir_analitica.py` | Mide el tiempo de las páginas de las plantillas sin caché |

Las cuatro plantillas del sistema (`organizacion` nula) son EJECUTIVO, AMBIENTAL, ALERTAS y
OPERACION. No se editan; se copian con `POST /tableros-analitica/` y `desde`.

Cada `PATCH` con `conf` crea una versión nueva; «restaurar» copia una versión anterior como la más
nueva. Archivar pone `activo=false` y quita el predeterminado.

### Tipos de tarjeta

`kpi`, `tendencia`, `medidor`, `barras`, `barras_apiladas`, `ranking`, `matriz`, `mapa_calor`,
`dispersion`, `histograma`, `alertas_dona`, `tiempo_atencion`, `disponibilidad`, `texto` y
`hallazgos`. El formato de cada respuesta y del CSV está en el
[contrato de la API](../api/contrato-api.md#formato-de-las-tarjetas-calculadas).

### Configuración de un tablero (`conf`, esquema 2)

- `filtros {periodo}` por omisión del tablero.
- `paginas [{id, nombre, tarjetas}]`, hasta 12 tarjetas por página.
- Cada tarjeta: `id`, `tipo`, `x`, `y`, `w`, `h`, `titulo`, `opciones` (la variable va aquí),
  `meta?`, `colores?` y `apariencia?`.
- La rejilla es de 24 × 12 celdas. `x`, `y`, `w` y `h` pueden ir en celdas enteras o medias (2.5)
  para la cuadrícula «fina»; el backend revisa en medias celdas que no se encimen y que respeten el
  mínimo de cada tipo.
- `colores {borde, fondo, texto}` con la paleta `verde, azul, turquesa, naranja, ambar, rojo, rosa,
  morado, grafito`; sin color, la tarjeta toma el de su variable.
- `apariencia` por tarjeta (borde, esquinas, sombra, título, tamaño del título, alineación) y
  `lienzo` por tablero (formato auto/16:9/4:3/A4/cuadrado, fondo blanco/cuadrícula/puntos/renglones,
  cuadro normal/fina/amplia, separación y color). El valor por omisión no se guarda.

## Web (`FrontEnd/src/features/analitica/`)

- `CuadriculaTableros.jsx`: inicio del módulo (sin `?tablero`). Tarjetas con miniatura en dos grupos,
  «Propios» y «De Núcleo» (plantillas «Sistema»), con buscador, «Ver archivados» y las acciones de
  cada tablero en su «⋯». `MiniaturaTablero.jsx` dibuja la primera página con su configuración real.
- `AnaliticaPage.jsx`: cuadrícula o tablero abierto. El abierto lleva «Tableros» para volver, barra
  (selector, áreas, dispositivos, periodo deslizable Hoy/7/30 en el encabezado, PNG, PDF y «⋯»),
  páginas, filtro cruzado y actualización en vivo. Una plantilla se ve en solo lectura con «Duplicar
  para editar». Abrir y volver agregan una entrada al historial («Atrás» funciona) y un enlace a un
  tablero que ya no está avisa y deja la cuadrícula.
  Filtros y tablero viven en la URL enmascarada (`busquedaReal()`).
- `Lienzo.jsx` y `Tarjeta.jsx`: rejilla CSS de 48 × 24 pistas (una celda = dos pistas, para las
  medias celdas). El zoom (50–200 %, Ctrl + rueda) cambia el tamaño del lienzo y deja la letra igual.
- `EditorTablero.jsx`, `PaginasEditor.jsx`, `editorRejilla.js`: editor con panel de tarjetas por
  secciones plegables, arrastrar desde cualquier parte, redimensionar por los 4 lados y esquinas,
  empuje de las tarjetas que estorban, ancho y alto editables, páginas, versiones y confirmación al
  salir. Al mover o redimensionar se avanza al ritmo del cuadro del fondo (fina = media celda,
  normal = una, amplia = dos; `AJUSTE_CUADRO` en `apariencia.js`).
- `Impresion.jsx` y `exportar.js`: PNG y PDF. Se renderiza cada página fuera de pantalla con su
  encabezado (logo, tablero, organización, página, periodo) y se convierte en PNG copiando solo los
  estilos que hacen falta a un SVG con `foreignObject`. El encabezado sigue el tema de la app y la
  hoja (lienzo y tarjetas) sale siempre en claro (`.ui-analitica__lienzo--impreso`); en pantalla el lienzo y las
  tarjetas siguen el tema (en oscuro son oscuros; los colores elegidos se atenúan con `light-dark()` en `colores.js`). El PDF imprime esas mismas imágenes desde un iframe oculto, una por
  hoja horizontal, así que se ve igual que el PNG.
- `Envios.jsx`: envío por correo (destinatarios de la organización, asunto) e historial de los
  últimos 10 envíos.
- `colores.js`, `apariencia.js`, `catalogo.js`: las mismas claves que el backend.

## App (`Mobile/src/modules/reportes/tableros/`)

Solo consulta: lista de tableros, páginas, filtros, filtro cruzado, hallazgos y actualización en vivo
con los mismos íconos, colores y textos que la web; sin periodo personalizado. Detalle en
[estructura de la app](../mobile/estructura-mobile.md).

## Pruebas

`apps/analitica/tests*.py` (≈180 pruebas): validación de la `conf` (incluidas medias celdas y
encimadas), filtros, cada tipo de tarjeta, caché, CSV, hallazgos, envío por correo con sus imágenes,
migraciones e integración con TimescaleDB.

```bash
cd BackEnd && .venv/bin/python manage.py test --noinput apps.analitica
cd BackEnd && .venv/bin/python manage.py medir_analitica
```
