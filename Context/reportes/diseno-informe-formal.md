# Informe formal de Reportes

El PDF, la vista web y la app comparten la misma composición por plantilla y las mismas
gráficas. Las cuatro plantillas del sistema (Ejecutivo, Cumplimiento, Operativo detallado e
Incidentes) usan el informe formal; los formatos propios y los duplicados conservan la
composición de tarjetas configurable. Qué plantilla tiene un reporte lo decide
`formatos.plantilla_de` (el campo `plantilla` del formato, nunca su nombre) y la API lo
devuelve como `formato_plantilla` (`""` = formato propio).

## Hojas por plantilla

- **Ejecutivo**: exactamente 2 hojas (carta o A4, según el formato).
  - Hoja 1: portada con resumen ejecutivo, medidor de cumplimiento (% del tiempo en rango),
    cifras clave (lecturas, dispositivos, alertas, días, disponibilidad) y cumplimiento por
    variable.
  - Hoja 2: tendencias de temperatura, humedad y calidad del aire con la banda del rango
    permitido y los tramos fuera de rango en rojo; barras de cumplimiento por día u hora con la
    meta 95 %; mapa de calor de fallas (hora × día); hallazgos y observaciones.
- **Cumplimiento**: 1 hoja esencial (medidor global, variables, tendencia, barras con meta,
  mapa de calor, disponibilidad, gestión de alertas y hallazgos) y, si la tabla de lecturas por
  dispositivo no cabe completa (más de 4 filas o sin espacio), hojas de **Anexo · detalle de
  lecturas** con encabezado propio y tabla paginada.
- **Operativo detallado**: 1 hoja esencial (cifras clave, temperatura/humedad/aire con mínimo,
  promedio, máximo y cumplimiento, tendencia, barras, mapa de calor, disponibilidad y
  análisis) y, si hace falta, **Anexo · detalle de lecturas**.
- **Incidentes**: 1 hoja esencial (alertas, incidentes, pendientes, disponibilidad, resumen de
  alertas, incidentes principales, tendencia, barras de alertas por día/hora con meta 10,
  mapa de calor, observaciones y análisis) y, si la tabla de incidentes no cabe completa,
  hojas de **Anexo · detalle de incidentes**. `cifras.incidentes` guarda hasta 50 filas (el
  total real sigue en `incidentes_total` y el anexo indica «Se muestran N de M»).

Ningún bloque se corta a la mitad de la hoja 1: si la tabla de detalle no cabe completa (más
de 4 filas, `MAX_FILAS_PORTADA`, o sin espacio), pasa entera al anexo y el último renglón de
bloques toma el espacio libre. Cada hoja de anexo repite el encabezado de la tabla. Si el
análisis de la IA no cabe en la hoja 1, sigue completo en una hoja **Anexo · análisis
completo** (nunca se corta con «…»); las firmas, si las hay, van al final. En hoja horizontal
queda menos espacio libre y la tabla de 4 equipos también pasa al anexo; las cifras clave se
acomodan en dos renglones si no caben completas. La lista de disponibilidad dibuja los
equipos que caben y cierra con «y N dispositivos más». `cifras.dispositivos` conserva el tope de 8 con peor disponibilidad para las
tarjetas; el detalle completo por dispositivo viaja en `cumplimiento.graficas.detalle_lecturas`.

## Gráficas (paleta y componentes de Analítica)

- **Tendencia**: línea del promedio por día (o por hora hasta 3 días) con la banda verde del
  rango de advertencia y los tramos/valores fuera de rango en rojo (`--chart-danger`). En web:
  `TrendChart` con `bandas` y `fueraDeRango`; en PDF se dibuja la misma banda y tramos; en app
  `TendenciaInforme`.
- **Barras con meta**: cumplimiento por día (7/30 días) u hora (Hoy) con meta 95 % y sentido
  «mayor»; en Incidentes, alertas por día u hora con meta 10 y sentido «menor». Colores por
  estado: `--chart-ok` (cumple), `--chart-warn` (cerca) y `--chart-danger` (no cumple).
  El eje de un porcentaje va de 0 a 100 % y el de un conteo usa marcas enteras.
  La peor barra queda resaltada con su valor para leerla sin interactuar.
- **Mapa de calor**: día de la semana (Lun–Dom) × hora (0–23) con el número de lecturas fuera
  del rango de advertencia en todo el periodo (en 30 días, cada celda suma las cuatro o cinco
  semanas; cuándo suelen pasar las fallas), en `--chart-danger` con opacidad según el máximo.
- **Medidor de cumplimiento**: medio aro con el % global ponderado por lecturas, la marca de la
  meta 95 % y el tiempo fuera de rango; es el bloque principal de la portada del Ejecutivo y
  también aparece en Cumplimiento.

Los datos se calculan en `apps/reportes/calculos.py` (`graficas_reporte`) y se guardan dentro
de `cifras.cumplimiento.graficas` para que viajen con el serializador actual sin romper la
forma previa de `cifras`:

- `metas`: `{cumplimiento: 95, disponibilidad: 98, alertas: 10, tiempo_atencion: 30}`.
- `principal`: la variable (TEMP/HUM/AIRE) con más alertas, la de la tendencia de una sola variable.
- `rangos`: por variable, `min`/`max` (advertencia), `peligro_min`/`peligro_max` y `mixto`.
- `series`: por variable, `unidad`, `rango` y `puntos` (`t`, `etiqueta` local, `promedio`,
  `minimo`, `maximo`, `fuera`); por hora si el periodo dura hasta 3 días, si no por día.
- `intervalo_barras` (`hora` si el periodo dura hasta 1 día, si no `dia`; máximo 32 barras),
  `barras_cumplimiento` y `barras_alertas` (`meta`, `sentido`, `unidad`, `filas` con `t`,
  `etiqueta`, `valor` y, en cumplimiento, `lecturas`; `valor` nulo si no hubo lecturas).
- `mapa_calor`: `dias`, `horas`, `valores` (7 × 24), `max` y `unidad`.
- `cumplimiento_global` (`dentro_pct` ponderado por lecturas, `fuera_min`, `lecturas`),
  `detalle_lecturas` (todos los dispositivos, sin el tope de 8), `hallazgos`,
  `incidentes_total`, `observaciones_total` y `dispositivos_total`.

Solo cuentan lecturas estabilizadas de sensores con umbral activo, con las mismas reglas que
`calculos.cumplimiento`. El rango de cada variable es el de sus umbrales activos; si en el
alcance hay varios equipos con umbrales distintos, se usa la envolvente y se marca `mixto`.
Los reportes generados antes de este cambio no traen `graficas`: se muestran sin banda del
rango y con barras, mapa de calor y hallazgos vacíos (la web, solo la tendencia principal; la
app, las tendencias de `cifras.series`) hasta que se generen de nuevo.
`hallazgos` son frases cortas en español generadas con las mismas cifras para que PDF, web y
app muestren el mismo texto.

## Web y app

- **Web** (`FrontEnd/src/features/reportes/InformeFormal.jsx`, `formal.js`, `reportes.css`):
  la hoja formal usa los componentes `Gauge`, `TrendChart`, `BarChart` (con `colorBarra` y
  `meta.etiqueta`) y `Heatmap` del sistema de diseño, la paleta de Analítica y tokens de papel
  claro fijos también en tema oscuro. El formato Ejecutivo muestra dos hojas; los demás, la hoja
  esencial y las hojas de anexo con la misma tabla del PDF, el pie «Página N de M» y la nota
  «Se muestran N de M registros». La vista previa del asistente usa la plantilla del formato
  elegido. El esqueleto de la columna izquierda de Reportes tiene más contraste, y la fila
  seleccionada usa solo fondo suave (sin línea verde lateral). La web todavía elige la
  plantilla con el formato del catálogo y, si no, con `formato_nombre` (no lee
  `formato_plantilla`).
- **App** (`Mobile/src/modules/reportes/InformeVista.jsx`, `GraficasInforme.js`, `informe.js`):
  al tocar un reporte se abre el informe en la app con la misma composición (hojas 1/2 del
  Ejecutivo, mismas secciones y gráficas en SVG con la paleta de tokens), elegida con
  `formato_plantilla`; un formato propio (`""`) se muestra con la composición de Operativo
  detallado. No usa tablas densas: el detalle de lecturas/incidentes es una lista de tarjetas
  compactas (un renglón por variable con su unidad) y se aclara que la tabla completa va en el
  PDF. «Abrir PDF» (botón neutro) está en la cabecera del informe y en el menú «⋯» de cada
  tarjeta, junto al historial de envíos; el botón atrás de Android cierra el informe y vuelve
  a la lista. Los reportes viejos sin `graficas` muestran sus tendencias desde `cifras.series`.

## Mediciones con `sembrar_demo`

Grupo Altamira, base de desarrollo con los datos de `sembrar_demo` (30 días de lecturas), los 4
formatos del sistema en carta vertical, antes (HEAD `d395d8b`) y después (informe formal),
medidos uno tras otro en la misma PC el 2026-12-17. Hojas = páginas del PDF (los anexos cuentan);
tiempos = mediana de 3 de `servicios.generar_reporte` completo (cifras + PDF guardado, con la IA
sustituida por un texto fijo) y de `pdf.construir` solo.

| Formato | Periodo · alcance | Hojas | Tamaño PDF (KB) | Generación completa (ms) | Solo PDF (ms) |
|---|---|---:|---:|---:|---:|
| Ejecutivo | 7 d · Moldeo | 1 → **2** | 4.5 → 9.9 | 547 → 677 | 11 → 18 |
| Ejecutivo | 7 d · organización | 1 → **2** | 4.6 → 10.0 | 1132 → 1476 | 11 → 18 |
| Ejecutivo | 30 d · Moldeo | 1 → **2** | 6.8 → 12.2 | 1881 → 2194 | 15 → 40 |
| Ejecutivo | 30 d · organización | 1 → **2** | 7.1 → 12.5 | 4597 → 5676 | 15 → 31 |
| Cumplimiento | 7 d · Moldeo | 1 → **1** | 4.4 → 8.5 | 545 → 665 | 12 → 17 |
| Cumplimiento | 7 d · organización | 2 → **2** | 5.8 → 10.2 | 1137 → 1475 | 15 → 21 |
| Cumplimiento | 30 d · Moldeo | 1 → **1** | 5.2 → 9.7 | 1892 → 2178 | 18 → 19 |
| Cumplimiento | 30 d · organización | 2 → **2** | 6.4 → 12.0 | 4597 → 5629 | 21 → 24 |
| Operativo detallado | 7 d · Moldeo | 2 → **1** | 6.7 → 7.2 | 548 → 675 | 14 → 17 |
| Operativo detallado | 7 d · organización | 2 → **2** | 7.8 → 9.3 | 1135 → 1485 | 17 → 21 |
| Operativo detallado | 30 d · Moldeo | 1 → **1** | 9.2 → 8.4 | 1884 → 2267 | 19 → 18 |
| Operativo detallado | 30 d · organización | 2 → **2** | 10.7 → 10.7 | 4552 → 5687 | 22 → 23 |
| Incidentes | 7 d · Moldeo | 1 → **2** | 3.4 → 8.1 | 530 → 681 | 9 → 18 |
| Incidentes | 7 d · organización | 1 → **2** | 3.8 → 8.9 | 1123 → 1491 | 10 → 21 |
| Incidentes | 30 d · Moldeo | 1 → **3** | 4.1 → 14.5 | 1901 → 2243 | 16 → 46 |
| Incidentes | 30 d · organización | 1 → **3** | 4.3 → 15.0 | 4545 → 5617 | 15 → 46 |

Suma de generación completa: 32546 → 40116 ms (+23 %).

La generación completa tarda ~23 % más por las consultas nuevas de `graficas_reporte` y los 50
incidentes (antes 5); dibujar el PDF sigue por debajo de 50 ms. Incidentes pasa de 1 a 2–3 hojas
porque antes mostraba solo los 5 incidentes más largos y ahora el anexo trae hasta 50. Con los 4
formatos × 7/30 días × Moldeo/organización × carta/A4 vertical y horizontal más casos de estrés
(60 equipos, 400 incidentes, análisis de 2 400 caracteres) se revisaron 80 PDF con `pdfplumber`:
0 palabras fuera de margen y 0 encimadas.
