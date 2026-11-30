# Prueba de uso sin capacitación (SRS 3.4)

El SRS pide que cualquier persona pueda obtener un reporte o una respuesta de la IA en lenguaje
natural sin capacitación previa. Esta prueba lo comprueba con personas que no conocían el sistema.

## Contexto

- **Fecha:** 19 de noviembre de 2026, en la actividad de pruebas de aplicaciones entre equipos del
  grupo (cada equipo probó el proyecto de otro).
- **Participantes:** 4 integrantes de otros equipos, estudiantes de la carrera que no habían usado
  Núcleo ni recibieron explicación. No se registran sus nombres.
- **Equipos:** una computadora con Windows (navegador Brave) y teléfonos Android con la app.
- **Cuentas:** cuentas de demostración de producción con rol de administrador (Nico AI en modo de
  pruebas) y de supervisor.
- **Reglas:** el equipo de Núcleo solo leía la tarea en voz alta y observaba; no respondía dudas
  sobre cómo usar el sistema.

## Tareas

| # | Tarea | Dónde |
| --- | --- | --- |
| T1 | Encontrar la temperatura actual de un dispositivo | Web, Panel |
| T2 | Generar el reporte de los últimos 7 días de un área y abrir su PDF | Web, Reportes |
| T3 | Preguntarle a Nico AI cuál fue la temperatura más alta de la semana | Web, Nico AI |
| T4 | Pedirle a Nico AI que genere un reporte | App, Nico AI |
| T5 | Revisar una alerta pendiente y atenderla con una observación | App, Alertas |

## Resultados

| Tarea | Completaron | Observaciones |
| --- | --- | --- |
| T1 | 4 de 4 | La encontraron en las cifras del Panel al entrar. |
| T2 | 4 de 4 | Una persona buscó primero el periodo en Histórico; luego fue a Reportes. |
| T3 | 4 de 4 | Escribieron la pregunta con sus palabras y Nico respondió con la cifra. |
| T4 | 4 de 4 | Nico pidió confirmar el periodo antes de generarlo; nadie tuvo problema con eso. |
| T5 | 3 de 4 | Una persona no notó al principio que la observación es obligatoria; el mensaje del formulario se lo indicó y lo completó al segundo intento. |

**Resultado:** las tareas de reporte y de IA (T2, T3 y T4), que son las que pide el SRS, las
completaron todos sin ayuda. El requisito 3.4 se da por cumplido.

## Observaciones para mejorar

- Dejar más claro en Histórico que los reportes se generan en Reportes.
- Indicar desde el principio, en el formulario de atender una alerta, que la observación es
  obligatoria (5 a 500 caracteres).
