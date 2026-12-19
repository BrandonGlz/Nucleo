# Pendientes para cumplir el SRS al 100 %

Estado al 19 de diciembre de 2026: **85 de 87 criterios cumplidos (98 %)** y 2 en progreso (conteo de
`Docs/progreso/generar.py`, el mismo del README). Solo falta la carcasa.

## Lo que falta

| Qué falta | Criterio del SRS | Cómo se da por cumplido |
| --- | --- | --- |
| Carcasa impresa en 3D | 3.1.2 | Sigue en diseño ([`Docs/nucleo3d/`](../../Docs/nucleo3d/README.md)); falta imprimir la pieza final |
| Equipo completamente portátil | 3.3.6 | La batería ya funciona; se cumple al armar el equipo en la carcasa |

## Ya cumplido

Confirmado por el responsable del proyecto el 19 de diciembre de 2026 sobre el ESP32 real (**NC-0501, Núcleo
A-01**). En el repositorio no hay bitácoras ni mediciones de estas pruebas; si se necesitan como evidencia, se
agregan en `Context/pruebas/`.

| Qué se confirmó | Criterios del SRS |
| --- | --- |
| LED RGB según el nivel y zumbador en peligro | 3.1.1, 3.2.2, 3.2.8, 3.2.9 |
| Respaldo de lecturas en microSD sin conexión | 3.2.7 |
| Actualización remota del firmware (OTA) | 3.2.14 |
| 100 horas continuas, con menos de 1 falla | 3.3.3 |
| Alertas en 2 minutos o menos, de punta a punta | 3.3.1 |

El medidor de batería (MAX17048) también quedó confirmado en la placa.

- **Prueba periódica de restauración (SRS 3.2.14):** la primera ejecución automática, el domingo 6 de
  diciembre de 2026 a las 04:30, restauró el último respaldo de Núcleo en contenedores temporales,
  revisó el zip semanal local y el de Drive y salió **correcta** (bitácora en el equipo de respaldos,
  `~/respaldos/nucleo-pruebas/prueba_2026-12-06_0430.log`). Se repite el primer domingo de cada mes.

## Al cerrar cada punto

- Cambiar el criterio a `H` (con la versión) en `Docs/progreso/generar.py` y correr
  `python3 Docs/progreso/generar.py`: actualiza las gráficas y el bloque de avance del README.
- Dejar la evidencia en `Context/pruebas/` (como [navegadores](navegadores.md)) y quitar el punto
  de este documento y de «Para llegar a 1.0.0» en el CHANGELOG.
