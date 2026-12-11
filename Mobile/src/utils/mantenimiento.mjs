// Estado del mantenimiento de Núcleo: durante un deploy el dominio responde 503 con la cabecera
// `X-Mantenimiento: 1` a todo (menos /api/v1/health/). Aquí vive la única copia de ese estado; lo
// activan el cliente HTTP y la comprobación de /latido (services/mantenimiento) y lo pinta
// modules/mantenimiento/AvisoMantenimiento. Sin imports, para probarlo con `npm test`.

// fase: 'aviso' | 'comprobando' | 'sigue' | 'sin-respuesta' (lo que dice el aviso).
// versionObligatoria: está abierta la actualización obligatoria de la app, que va antes.
let estado = { activo: false, fase: 'aviso', versionObligatoria: false }
// Cuántos mantenimientos han terminado: una respuesta tardía del anterior no reabre el aviso.
let vuelta = 0
let ultimaRespuesta = 0
const oyentes = new Set()
const alFinal = new Set()

function cambiar(parcial) {
  estado = { ...estado, ...parcial }
  oyentes.forEach((f) => f())
}
const suscribir = (conjunto, f) => {
  conjunto.add(f)
  return () => conjunto.delete(f)
}

export const estadoMantenimiento = () => estado
export const mantenimientoActivo = () => estado.activo
export const vueltaMantenimiento = () => vuelta
export const escucharMantenimiento = (f) => suscribir(oyentes, f)
// Se llama cada vez que termina un mantenimiento (para refrescar datos y reabrir el canal en vivo).
export const alTerminarMantenimiento = (f) => suscribir(alFinal, f)

// `headers`: el Headers de fetch (no distingue mayúsculas) o el objeto que da downloadAsync.
export function esMantenimiento({ status, headers } = {}) {
  if (status !== 503 || !headers) return false
  if (typeof headers.get === 'function') return Boolean(headers.get('X-Mantenimiento'))
  return Object.entries(headers).some(([k, v]) => k.toLowerCase() === 'x-mantenimiento' && Boolean(v))
}

// `desde`: la vuelta en la que salió la petición. Varias respuestas abren un solo aviso.
export function iniciarMantenimiento(desde = vuelta) {
  if (estado.activo || desde !== vuelta) return
  cambiar({ activo: true, fase: 'aviso' })
}
export function cambiarFase(fase) {
  if (estado.activo) cambiar({ fase })
}
export function terminarMantenimiento() {
  if (!estado.activo) return
  vuelta++
  cambiar({ activo: false, fase: 'aviso' })
  alFinal.forEach((f) => f())
}

export function marcarVersionObligatoria(versionObligatoria) {
  if (estado.versionObligatoria !== versionObligatoria) cambiar({ versionObligatoria })
}

// Hora de la última respuesta normal de la API: si es reciente, no hace falta sondear.
export const registrarRespuesta = () => {
  ultimaRespuesta = Date.now()
}
export const huboRespuestaEn = (ms) => Date.now() - ultimaRespuesta < ms

function abortada() {
  const error = new Error('Aborted')
  error.name = 'AbortError'
  return error
}

// Se resuelve cuando no hay mantenimiento (de inmediato si no lo hay).
export function esperarFin(signal) {
  if (!estado.activo) return Promise.resolve()
  return new Promise((listo, rechazar) => {
    const quitar = () => {
      dejar()
      signal?.removeEventListener('abort', abortar)
    }
    const abortar = () => {
      quitar()
      rechazar(abortada())
    }
    const dejar = suscribir(alFinal, () => {
      quitar()
      listo()
    })
    if (signal?.aborted) abortar()
    else signal?.addEventListener('abort', abortar)
  })
}

// Manda una petición y, si la contesta el mantenimiento, la deja en espera y la repite al terminar:
// la pantalla sigue «cargando» en vez de mostrar un error. Repetir es seguro también con POST: ese
// 503 lo da Caddy sin pasarle la petición a la API. `enviar` devuelve algo con {status, headers}.
export async function conMantenimiento(enviar, signal) {
  for (;;) {
    await esperarFin(signal)
    const desde = vuelta
    const respuesta = await enviar()
    if (!esMantenimiento(respuesta)) return respuesta
    iniciarMantenimiento(desde)
  }
}
