// Detección del modo mantenimiento, una sola vez para toda la web. Mientras dura (p. ej. en un
// despliegue) el servidor contesta 503 con la cabecera X-Mantenimiento en todo el sitio, menos en
// /api/v1/health/. Un 503 sin esa cabecera, un 502 o un fallo de red NO son mantenimiento.
// Una vez detectado ya no se apaga: la alerta (AvisoMantenimiento) sigue hasta recargar la página.
let activo = false
const oyentes = new Set()

export const enMantenimiento = () => activo

export function alEntrarEnMantenimiento(oyente) {
  oyentes.add(oyente)
  return () => oyentes.delete(oyente)
}

// Al recargar desde la alerta no se pregunta «¿Salir del sitio?» por un editor con cambios: detrás de
// ella ya no se pueden guardar. Se registra al arrancar para ir antes que el aviso del editor.
window.addEventListener('beforeunload', (e) => activo && e.stopImmediatePropagation())

// Devuelve true (y enciende la alerta) si la respuesta es la de mantenimiento.
function esMantenimiento(respuesta) {
  if (respuesta.status !== 503 || !respuesta.headers.has('X-Mantenimiento')) return false
  if (!activo) {
    activo = true
    oyentes.forEach((oyente) => oyente())
  }
  return true
}

// `fetch` para la API. En mantenimiento la petición queda en espera a propósito: lo único que sigue
// es recargar, y así ninguna pantalla muestra errores debajo de la alerta.
const enEspera = () => new Promise(() => {})
export async function fetchApi(url, opciones) {
  if (activo) return enEspera()
  const respuesta = await fetch(url, opciones)
  return esMantenimiento(respuesta) ? enEspera() : respuesta
}

// /latido solo lo contesta Caddy: en desarrollo y con datos simulados no se pide.
const HAY_LATIDO = import.meta.env.PROD && import.meta.env.VITE_USE_MOCKS !== 'true'
let ultimo = 0
let enCurso = false

// Pide /latido, que además le dice al servidor que la página sigue abierta (ver useLatido).
export async function latir() {
  if (!HAY_LATIDO || activo || enCurso) return
  enCurso = true
  ultimo = Date.now()
  try {
    esMantenimiento(await fetch('/latido', { cache: 'no-store', keepalive: true, signal: AbortSignal.timeout(10_000) }))
  } catch {
    // Sin red o sin respuesta: no es mantenimiento.
  } finally {
    enCurso = false
  }
}

export const desdeUltimoLatido = () => Date.now() - ultimo
