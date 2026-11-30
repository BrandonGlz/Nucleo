# Prueba en navegadores (SRS 3.3.6)

El SRS pide que la web funcione en Chrome, Edge, Firefox y Safari. Esta prueba recorre la web de
producción en los cuatro, en computadora y en teléfono.

## Cómo se hizo

- **Fecha:** 29 de noviembre de 2026, contra https://bynucleo.com (versión desplegada `e1568a1`).
- **Herramienta:** Playwright 1.65.1 dentro del contenedor oficial `mcr.microsoft.com/playwright:v1.65.1-noble`
  (Fedora no trae las librerías que pide WebKit), con Microsoft Edge instalado en el contenedor.
- **Cuenta:** administrador de la organización de demostración. Solo lectura: se abren páginas, se cambia el
  periodo del Panel y se entra al detalle de un dispositivo; no se guarda nada.
- **Qué se revisa en cada página:** que cargue con contenido, errores de JavaScript, errores de la consola,
  respuestas HTTP 4xx/5xx del propio sitio, desborde horizontal (`scrollWidth` mayor que la ventana) y una
  captura. También que se abra el canal en vivo (WebSocket).
- **Páginas:** acceso, Panel, Dispositivos, Detalle de dispositivo, Histórico, Alertas, Reportes, Analítica,
  Nico AI, Umbrales, Usuarios, Organización, Notificaciones y Mi perfil.

| Perfil | Navegador | Pantalla |
| --- | --- | --- |
| Edge, computadora | Microsoft Edge 158 | 1440 × 900 |
| Edge, teléfono | Microsoft Edge 158 | Pixel 7 (412 × 915, táctil) |
| Safari, computadora | WebKit 27.2 (motor de Safari) | 1440 × 900 |
| Safari, iPhone | WebKit 27.2 | iPhone 13 (390 × 844, táctil) |
| Chrome, computadora | Chromium 159 (motor de Chrome) | 1440 × 900 |
| Firefox, computadora | Firefox 159 | 1440 × 900 |

## Resultados

| Perfil | Inicio de sesión | Páginas sin errores | Desborde horizontal | Canal en vivo | Carga por página |
| --- | --- | --- | --- | --- | --- |
| Edge, computadora | Sí | 14 de 14 | Ninguno | Sí | 2.5–3.3 s |
| Edge, teléfono | Sí | 13 de 13 | Ninguno | Sí | 2.5–3.5 s |
| Safari, computadora | Sí | 14 de 14 | Ninguno | Sí | 2.6–3.7 s |
| Safari, iPhone | Sí | 14 de 14 | Ninguno | Sí | 2.7–3.6 s |
| Chrome, computadora | Sí | 13 de 13 | Ninguno | Sí | 2.5–3.7 s |
| Firefox, computadora | Sí | 13 de 13 | Ninguno | Sí | 2.7–3.6 s |

El Detalle de dispositivo se revisó en Edge (computadora) y en los dos perfiles de Safari; en los
demás se recorrieron las otras 13 páginas. La carga incluye esperar a que la red quede quieta y 1.5 s más para la captura.

**Resultado:** la web funciona igual en los cuatro navegadores que pide el SRS, en computadora y en
teléfono. El requisito 3.3.6 (navegadores) se da por cumplido.

### Observaciones

- En WebKit apareció una vez «Importing a module script failed» al cambiar de página mientras el Panel aún
  cargaba justo después de entrar. Se repitió esperando a que el Panel terminara y no volvió a aparecer: lo
  causó la prueba al interrumpir la carga, no la web.
- WebKit de Playwright es el mismo motor de Safari, pero no es un iPhone real; conviene una revisión a
  mano en un iPhone antes de la entrega.

## Evidencias

Hojas con una captura por página de cada perfil (de izquierda a derecha: acceso, Panel, Dispositivos,
Histórico, Alertas, Reportes, Analítica, Nico AI, Umbrales, Usuarios, Organización, Notificaciones, Mi perfil
y, donde se revisó, Detalle de dispositivo):

- [Edge, computadora](navegadores/edge-escritorio.jpg) · [Edge, teléfono](navegadores/edge-telefono.jpg)
- [Safari, computadora](navegadores/safari-escritorio.jpg) · [Safari, iPhone](navegadores/safari-iphone.jpg)

En teléfono cada captura muestra la parte de arriba de la página.
