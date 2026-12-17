# Pendientes para cumplir el SRS al 100 %

Estado al 16 de diciembre de 2026: **75 de 87 criterios cumplidos (86 %)**, 11 en progreso y 1
pendiente (conteo de `Docs/progreso/generar.py`, el mismo del README). Ya no falta código ni
documentación: lo que queda se resuelve con la placa física, con pruebas de duración y con la
carcasa.

## 1. Confirmar en la placa lo que ya está programado

El firmware y sus pruebas automáticas ya cubren estas funciones; falta verlas funcionar en el
ESP32 real (**NC-0501, Núcleo A-01**). Una sola sesión con la placa conectada cubre casi todo.

| Qué se prueba | Criterios del SRS | Cómo se da por cumplido |
| --- | --- | --- |
| LED RGB: verde normal, amarillo advertencia, rojo peligro | 3.1.1, 3.2.2, 3.2.8, 3.2.9 | Forzar una lectura fuera de umbral (o bajar el umbral) y ver el color en la placa |
| Zumbador a pulsos en peligro | 3.1.1, 3.2.2, 3.2.8, 3.2.9 | Misma prueba: suena en peligro y se calla al volver a normal |
| Respaldo en microSD sin conexión | 3.2.7 | Con una tarjeta real: cortar el Wi-Fi, esperar varios ciclos, reconectar y comprobar que las lecturas llegan a TimescaleDB sin huecos |
| Actualización remota del firmware (OTA) | 3.2.14 | Publicar una versión desde la consola de administración y ver que la placa la instala e informa la nueva versión |

## 2. Mediciones de duración

| Qué se mide | Criterio del SRS | Cómo se da por cumplido |
| --- | --- | --- |
| 100 horas continuas | 3.3.3 | El ESP32 encendido y enviando lecturas ~4.5 días seguidos; se mide sobre el dispositivo, no sobre el servidor de pruebas (que descansa de 06:00 a 12:00) |
| Menos de 1 falla por cada 100 horas | 3.3.3 | Sale de la misma prueba: reinicios, desconexiones y huecos de lecturas registrados en ese periodo. Es el único criterio sin avance |
| Alertas en 2 minutos o menos | 3.3.1 | Durante la prueba anterior, medir de punta a punta: lectura fuera de umbral en el ESP32 → alerta en la web, push y correo |

## 3. Hardware

| Qué falta | Criterio del SRS | Estado |
| --- | --- | --- |
| Carcasa impresa en 3D | 3.1.2 | Hay un diseño beta ([`Docs/nucleo3d/`](../../Docs/nucleo3d/README.md)); falta imprimir la pieza final |
| Equipo completamente portátil | 3.3.6 | La batería ya funciona; se cumple al tener la carcasa |

## Orden sugerido

1. Sesión con la placa conectada: LED RGB, zumbador, microSD y OTA (sección 1).
2. Dejar la placa encendida 100 horas y medir en ese tiempo las alertas de punta a punta.
3. Imprimir la carcasa.

Con los pasos 1 y 2 el avance llega a 85 de 87 criterios (98 %); solo quedaría la carcasa.

## Ya cumplido

- **Prueba periódica de restauración (SRS 3.2.14):** la primera ejecución automática, el domingo 6 de
  diciembre de 2026 a las 04:30, restauró el último respaldo de Núcleo en contenedores temporales,
  revisó el zip semanal local y el de Drive y salió **correcta** (bitácora en el equipo de respaldos,
  `~/respaldos/nucleo-pruebas/prueba_2026-12-06_0430.log`). Se repite el primer domingo de cada mes.

## Al cerrar cada punto

- Cambiar el criterio a `H` (con la versión) en `Docs/progreso/generar.py` y correr
  `python3 Docs/progreso/generar.py`: actualiza las gráficas y el bloque de avance del README.
- Dejar la evidencia en `Context/pruebas/` (como [navegadores](navegadores.md)) y quitar el punto
  de este documento y de «Para llegar a 1.0.0» en el CHANGELOG.
