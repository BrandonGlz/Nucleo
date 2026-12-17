# Flujo de trabajo con Git

Cómo se organizan las ramas y cómo se escriben los commits en Núcleo.

## Ramas

```text
main       Producción: lo que corre en el servidor; solo avanza con las pruebas en verde
dev        Donde se trabaja; cada push corre las pruebas en GitHub Actions y, si pasan, pasa a main
```

- Todo el trabajo se hace y se sube directo a `dev`, sin ramas temporales. Las ramas de área
  (`backend`, `frontend`, `mobile`, `iot`) siguen en GitHub, pero no se usan desde el 8 de noviembre
  de 2026.
- La documentación (`Context/`, `Docs/`, READMEs) y `Database/` viajan en el mismo commit que el
  cambio que describen, o en un commit `docs:` aparte.
- Un cambio de `Mobile/` que sube `version` y `android.versionCode` compila el APK al desplegarse:
  los cambios de la app se dejan sin commit (o sin subir la versión) hasta que se quiera una build.
- `dev` pasa a `main` sola: el workflow «CI» (`.github/workflows/ci.yml`) corre backend, web, app y
  firmware en cada push y, si todo pasa, adelanta `main` (avance rápido, sin commits propios en
  `main`). El equipo de compilación despliega ese commit y, si subió `android.versionCode`, compila
  el APK ([Despliegue automático](../../deploy/README.md#despliegue-automático)). Por eso un push a
  `dev` es un despliegue: se sube solo lo que ya funciona en local.
- Un error en producción se deshace con `git revert` en `dev` ([Volver a una versión
  anterior](../../deploy/README.md#volver-a-una-versión-anterior)). Hoy no se usan tags: las versiones del proyecto
  se registran en el [CHANGELOG](../../CHANGELOG.md) con su commit de referencia.
- Nadie trabaja directo sobre `main`.

## Commits

Un commit es un solo cambio lógico, con un mensaje de **una línea** con la forma
`tipo(alcance): resumen`:

- **Tipo:** `feat` (funcionalidad nueva), `fix` (corrección), `docs` (solo documentación),
  `test` (pruebas), `refactor` (reorganiza sin cambiar el comportamiento), `perf` (rendimiento),
  `style` (formato sin cambiar el código), `chore` (dependencias, configuración, tareas
  menores) y `revert` (deshace un commit).
- **Alcance** (opcional): `backend`, `web`, `mobile`, `iot`, `mosquitto`, `db` o el nombre de
  una app como `alertas`.
- **Resumen:** en español, con el verbo en presente (`agrega`, `corrige`, `elimina`), sin punto
  final y de máximo 72 caracteres.
- **Cuerpo:** solo si el porqué no es evidente; va separado por una línea en blanco y no
  repite lo que ya muestra el cambio.
- **Cambio que rompe compatibilidad:** se marca con `!` (por ejemplo `feat(backend)!:`) y
  se explica en el cuerpo.
- No se agregan coautores ni etiquetas automáticas de herramientas: el commit va a nombre de
  quien lo hizo.

Cuál usar según la situación:

- `feat(backend): agrega serie de lecturas por hora` — "agregaste una función."
- `fix(iot): reenvía las lecturas encoladas al reconectar` — "arreglaste un error."
- `docs: actualiza la guía de instalación` — "cambiaste solo documentación."
- `test(backend): cubre la caducidad del token` — "agregaste o ajustaste pruebas."
- `refactor(web): mueve el cliente HTTP a services/api` — "reorganizaste código sin cambiar su comportamiento."
- `chore(mobile): actualiza expo a 58.0.19` — "actualizaste dependencias."
- `chore(mosquitto): limita cada usuario a su tópico` — "cambiaste configuración."
- `revert: deshace "feat(backend): agrega serie por hora"` — "deshiciste un commit."

Se evita: `cambios`, `varios arreglos`, listas de archivos o párrafos que repiten el cambio.
Si un commit necesita muchas líneas para explicarse, probablemente son varios commits.
