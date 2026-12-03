import { ALERTA, ALERTAS_MARCAR_LEIDAS, ALERTA_ATENDER, ALERTA_DESCARTAR, ALERTAS, NOTIFICACIONES } from '../api'
import { USAR_MOCKS, pedir } from './config'
import * as mock from './mock/handlers'

export async function lista(params) {
  if (USAR_MOCKS) return mock.alertas(params)
  return pedir(ALERTAS, { params })
}
export async function detalle(num) {
  if (USAR_MOCKS) return mock.alerta(num)
  return pedir(ALERTA(num))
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

// Atender o descartar (ADMIN y SUPER). accion: 'atender' | 'descartar'. La API exige
// `observaciones` (5–500 caracteres sin los espacios de los lados); si falta responde 400.
export async function resolver(num, accion, observaciones) {
  if (USAR_MOCKS) return mock.resolverAlerta(num, accion, observaciones)
  return pedir(accion === 'atender' ? ALERTA_ATENDER(num) : ALERTA_DESCARTAR(num), { metodo: 'POST', cuerpo: { observaciones } })
}
