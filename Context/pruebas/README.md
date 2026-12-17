# Pruebas

## Cobertura actual

- Backend: pruebas de `SimpleTestCase` para el endpoint de salud y pruebas con
  bases de datos (`test_nucleo_db` y `test_nucleo_iot`, temporales) para las
  restricciones de ambos modelos y la hypertable, el aislamiento por organización, los
  permisos por rol, el administrador de plataforma, los teléfonos push, la ingesta de
  lecturas con alertas de advertencia y peligro y calentamiento del CCS811, la caducidad
  del token, el canal en vivo (conexión, rechazo, filtro por rol y eventos), el push con
  Expo (con la API simulada), los reportes con PDF, series y programaciones, los avisos, las
  consolas, la auditoría, las integraciones, la foto de perfil y Analítica (validación de
  tableros con medias celdas, cada tipo de tarjeta, caché, CSV, hallazgos y correo) (el total
  lo informa `manage.py test --noinput`; no se anota aquí para que no quede desactualizado).
  Las del agente fijan el reloj con `fijar_reloj` (`apps/reportes/tests.py`) para no depender
  de la hora a la que se corren y revisan el borde de medianoche.
- Web y app: pruebas unitarias con `node --test` (`npm test`): en la web, la caché de `useDatos`
  (clave explícita, precarga, invalidación); en la app, la clave de datos, los estilos nativos, las
  gráficas, el aviso de mantenimiento y el motivo de la burbuja de Nico.
- Análisis estático: Ruff en backend y Oxlint en web y móvil.
- CI (`.github/workflows/ci.yml`, en cada push): Ruff, `check`, migraciones pendientes y pruebas del
  backend con PostgreSQL 17 y TimescaleDB; lint y build de la web; lint de la app; pruebas del
  firmware. Si pasa en `dev`, adelanta `main` y se despliega solo. `npm test` se corre a mano.
- Compilación: `npm run build` para la web y `expo export` para móvil.
- IoT: MicroPython no se compila; `mpremote devs` confirma que la placa está
  conectada. La lógica del firmware (umbrales, calentamiento, baseline del CCS811, cola
  de lecturas sin conexión y forma del mensaje) tiene pruebas en `IoT/tests/` que se
  ejecutan en una computadora con módulos simulados; el resto se prueba en el ESP32 real.
- Integración con el broker real: se comprobó a mano que un dispositivo publica por TLS
  con su usuario, que la ACL le impide publicar en otro tópico, y que la lectura llega al
  consumidor, genera la alerta y se emite el evento por Redis hasta un WebSocket abierto.
- Uso sin capacitación (SRS 3.4): prueba con personas de otros equipos que no conocían el sistema,
  en [`uso-sin-capacitacion.md`](uso-sin-capacitacion.md).
- Navegadores (SRS 3.3.6): Edge, Safari (WebKit), Chrome y Firefox en computadora y teléfono contra
  producción, en [`navegadores.md`](navegadores.md).
- Infraestructura: validación de Compose, healthcheck de PostgreSQL y
  TimescaleDB, bases y extensiones, y persistencia de los volúmenes.

## Comandos

```bash
cd BackEnd
.venv/bin/python manage.py check
.venv/bin/python manage.py test --noinput   # nunca --parallel; un solo proceso a la vez
.venv/bin/ruff check .
cd ../FrontEnd
npm run lint
npm test
npm run build
cd ../Mobile
npm run lint
npm test
npm run export:android
cd ..
IoT/.venv/bin/mpremote devs
IoT/.venv/bin/python -m unittest discover -s IoT/tests -t IoT
docker compose config --quiet
```

## Pendiente

- **Para el SRS al 100 %:** confirmar en la placa el LED RGB, el zumbador, la microSD y la
  actualización remota; la prueba de 100 horas (con menos de 1 falla) y la medición de alertas en
  2 minutos sobre el ESP32, y la carcasa (la prueba de restauración ya se cumplió el 6 de diciembre). Detalle,
  criterio de aceptación y orden en [`pendientes-srs.md`](pendientes-srs.md).
- Pruebas de componentes y de integración de la web y la app móvil (hoy solo hay pruebas unitarias
  de utilidades con `node --test`, sin framework de componentes).
- Pruebas de la conexión real con el broker en un entorno automatizado; hoy se
  comprueba a mano con `Mosquitto/preparar.sh` y `escuchar_mqtt`.
- La web y la app se revisan con capturas automáticas (Playwright en modo mock, `VITE_USE_MOCKS=true`)
  en claro y oscuro, pero esos guiones no forman parte del repo. Para la web, la matriz es 390, 561,
  901, 1024, 1280 × 720, 1440 × 900 y 1920 × 1080 px (la app, 320–430), midiendo el desborde del
  documento y de `.app__main`: en escritorio ninguno se desplaza (salvo las excepciones de
  [estructura del frontend](../frontend/estructura-frontend.md#sistema-fluido-de-estilos)).

Los reportes formales de ejecuciones reales se reservarán para
`Docs/reportes/`. La verificación inicial actual está en
[`reportes/verificacion-inicial.md`](../reportes/verificacion-inicial.md).
