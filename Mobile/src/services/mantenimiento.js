import { API_BASE_URL } from './api/client'
import { USAR_MOCKS } from './config'
import {
  cambiarFase,
  esMantenimiento,
  iniciarMantenimiento,
  terminarMantenimiento,
  vueltaMantenimiento,
} from '../utils/mantenimiento.mjs'

// /latido del mismo servidor que la API: lo contesta Caddy (204) y sí cae en mantenimiento, a
// diferencia de /api/v1/health/, que pasa siempre.
const LATIDO = `${API_BASE_URL.replace(/^(https?:\/\/[^/]+).*$/, '$1')}/latido`
const ESPERA_MS = 8000

// Una sola comprobación a la vez → 'mantenimiento' | 'libre' | 'sin-respuesta' (sin red o sin
// contestar a tiempo). Si hay mantenimiento, abre el aviso.
let enCurso = null
export function comprobarMantenimiento() {
  if (USAR_MOCKS) return Promise.resolve('libre')
  enCurso ??= preguntar().finally(() => {
    enCurso = null
  })
  return enCurso
}

async function preguntar() {
  const desde = vueltaMantenimiento()
  const limite = new AbortController()
  const reloj = setTimeout(() => limite.abort(), ESPERA_MS)
  try {
    const r = await fetch(LATIDO, { cache: 'no-store', signal: limite.signal })
    if (!esMantenimiento(r)) return 'libre'
    iniciarMantenimiento(desde)
    return 'mantenimiento'
  } catch {
    return 'sin-respuesta'
  } finally {
    clearTimeout(reloj)
  }
}

// «Aceptar» del aviso: se cierra solo si el servidor ya contesta normal.
export async function aceptarMantenimiento() {
  cambiarFase('comprobando')
  const r = await comprobarMantenimiento()
  if (r === 'libre') terminarMantenimiento()
  else cambiarFase(r === 'mantenimiento' ? 'sigue' : 'sin-respuesta')
}
