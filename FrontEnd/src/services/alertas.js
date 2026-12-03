import { ALERTAS, ALERTAS_MARCAR_LEIDAS, ALERTA_ATENDER, ALERTA_DESCARTAR, NOTIFICACIONES } from '../api'
import { pedir } from './config'
import * as mock from './mock/handlers'

// Constante local (no importada de config): así el build la resuelve al podar y no incluye
// services/mock cuando VITE_USE_MOCKS no es true.
const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

export async function lista(params) {
  if (USAR_MOCKS) return mock.alertas(params)
  return pedir(ALERTAS, { params })
}
export async function atender(num, observaciones) {
  if (USAR_MOCKS) return mock.atenderAlerta(num, { observaciones })
  return pedir(ALERTA_ATENDER(num), { metodo: 'POST', cuerpo: { observaciones } })
}
export async function descartar(num, observaciones) {
  if (USAR_MOCKS) return mock.descartarAlerta(num, { observaciones })
  return pedir(ALERTA_DESCARTAR(num), { metodo: 'POST', cuerpo: { observaciones } })
}
export async function notificaciones() {
  if (USAR_MOCKS) return mock.notificaciones()
  return pedir(NOTIFICACIONES)
}
// Marca alertas como leídas para la persona. Sin nums (o con la lista vacía) marca todas las
// de su alcance; la API ignora las ajenas.
export async function marcarLeidas(nums) {
  if (USAR_MOCKS) return mock.marcarAlertasLeidas({ alertas: nums })
  return pedir(ALERTAS_MARCAR_LEIDAS, { metodo: 'POST', cuerpo: nums?.length ? { alertas: nums } : {} })
}
