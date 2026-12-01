import { AVISOS, AVISOS_CONTEO, AVISOS_MARCAR_LEIDOS } from '../api'
import { pedir } from './config'
import * as mock from './mock/handlers'

// Constante local (no importada de config): así el build la resuelve al podar y no incluye
// services/mock cuando VITE_USE_MOCKS no es true.
const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

// Avisos de la campana que no son alertas de medición (dispositivos, usuarios, reportes, Nico AI).
export async function lista(params) {
  if (USAR_MOCKS) return mock.avisos(params)
  return pedir(AVISOS, { params })
}
export async function conteo() {
  if (USAR_MOCKS) return mock.conteoAvisos()
  return pedir(AVISOS_CONTEO)
}
// Sin `nums` (o vacío) marca todos los del usuario.
export async function marcarLeidos(nums) {
  if (USAR_MOCKS) return mock.marcarAvisosLeidos({ nums })
  return pedir(AVISOS_MARCAR_LEIDOS, { metodo: 'POST', cuerpo: nums?.length ? { nums } : {} })
}
