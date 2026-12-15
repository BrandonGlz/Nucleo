# Landing de Núcleo (info.bynucleo.com)

«Descubre Núcleo»: página pública que presenta la plataforma web, la app móvil, el dispositivo y
Nico AI, con los pasos para integrarse y los planes. Nico la narra: cada sección abre con su
explicación y un Nico guía flotante cambia de frase según la sección visible. En la portada, Nico es el
protagonista: aparece de cuerpo completo (imagen plana) en un escenario verde y saluda con su burbuja.

Diseño: modo oscuro y claro (sigue al sistema; el botón del menú lo cambia y lo recuerda) con los mismos
tokens de color de la plataforma (`FrontEnd/src/design-system/estilos/colors.css`). Bento grids de 12 columnas,
tipografía grande y las mismas superficies que la web y la app: tarjetas con borde fino, botones píldora planos con texto `#0B4128` sobre el verde, banda negra de cifras como la del Panel, sin relieves, brillos ni retículas. Las animaciones de
entrada usan `.anim` + `data-anim` y `.titulo-partido`; todo respeta «reducir movimiento».

Son archivos estáticos, sin build ni dependencias externas:

```text
Landing/
├── index.html      Contenido y secciones
├── estilos.css     Estilos (quiebres en 1100, 900 y 560 px)
├── landing.js      Tema, planes, contacto, navegación, animaciones, pestañas, dispositivo, visor y Nico guía
├── legal.js        Tema claro/oscuro y año del pie de las páginas legales (sin el resto de landing.js)
├── privacidad/     /privacidad: aviso de privacidad integral (index.html)
├── soporte/        /soporte: contacto, qué datos enviar, preguntas frecuentes y estado del servicio (index.html)
├── tema.js         Aplica el tema guardado o el del sistema antes de pintar (sin parpadeo)
├── favicon.png     Cara de Nico (también apple-touch-icon.png)
├── fuentes/        Plus Jakarta Sans (.woff2)
└── medios/
    ├── nico/        Nico sin fondo: conoce-saluda (portada), funciona-senala (Conoce a Nico), funciona-aparato (Cómo funciona),
    │                plataforma-salta, app-pulgar, dispositivo-nucleo, planes-celebra, comparar-asoma,
    │                preguntas-piensa, cierre-guino (llamado final), guia-cara, pie-sello y nivel-normal, nivel-advertencia y nivel-peligro (caras de cada alerta)
    ├── pasos/       paso-1-coloca, paso-2-recibe y paso-3-actua (de «Intégrate a Núcleo en tres pasos»)
    ├── capturas/    Capturas reales de la web y la app, en claro/ y oscuro/ (empresa demo de sembrar_demo)
    ├── video/       hero-presentacion: video de Nico y el cuadro que se muestra al compartir la página
    └── dispositivo/ Dibujo y cuatro vistas del dispositivo (de Docs/nucleo3d)
```

- **Planes y precios:** se cambian en `landing.js` (`PLANES`, `COMPARAR`, `DESCUENTO_ANUAL`,
  `PRECIO_EQUIPO`); las tarjetas y la tabla se generan solas. El correo de ventas es `CORREO_CONTACTO`: todos los botones con `data-contacto` abren un correo
  con ese asunto y copian la dirección (no hay alta de cuentas en la web; «Entrar» va a bynucleo.com).
- **Páginas legales (`/privacidad` y `/soporte`):** usan `estilos.css` (sección «Páginas legales», clases `.legal*`, `body.pagina-legal`),
  `tema.js` y `legal.js`, con rutas absolutas a los recursos y sin scripts ni eventos inline (la CSP solo permite scripts propios).
  Son carpetas con `index.html`: Caddy responde `/privacidad` con un 308 a `/privacidad/` y sirve el archivo, sin cambiar `deploy/nucleo.caddy`.
  El correo y el horario de mantenimiento (06:00 a 12:00, hora de Tijuana) están escritos en el HTML; al cambiar un dato de la plataforma
  (proveedores, plazos de conservación, datos que se guardan) revisa el aviso y actualiza su fecha de última actualización.
  Se enlazan desde el pie de la portada y desde el pie del acceso de la web (`/acceso`). No hay `robots.txt` ni `sitemap` en `Landing/`.
- **Probar en local:** `python3 -m http.server 8099 -d Landing` y abrir `http://localhost:8099`.
- **Producción:** Caddy la sirve para el host `info.bynucleo.com` (`deploy/nucleo.caddy`) por el túnel
  de Cloudflare (`deploy/cloudflared.yml`); se publica con el deploy normal. El DNS se crea una vez con
  `cloudflared tunnel route dns nucleo info.bynucleo.com`.
