import { USUARIO, USUARIOS, USUARIOS_LOTE } from '../api'
import { pedir } from './config'
import * as mock from './mock/handlers'

// Constante local (no importada de config): así el build la resuelve al podar y no incluye
// services/mock cuando VITE_USE_MOCKS no es true.
const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

export async function lista() {
  if (USAR_MOCKS) return mock.usuarios()
  return pedir(USUARIOS)
}
export async function crear(datos) {
  if (USAR_MOCKS) return mock.crearUsuario(datos)
  return pedir(USUARIOS, { metodo: 'POST', cuerpo: datos })
}
export async function actualizar(num, cambios) {
  if (USAR_MOCKS) return mock.actualizarUsuario(num, cambios)
  return pedir(USUARIO(num), { metodo: 'PATCH', cuerpo: cambios })
}
// Una acción sobre varias cuentas en una sola petición. Solo ADMIN. accion: activar, desactivar o cambiar_area
// (con `area`, null = todas). Devuelve { hechos, omitidos, usuarios }.
export async function lote(accion, usuarios, extra = {}) {
  const cuerpo = { accion, usuarios, ...extra }
  if (USAR_MOCKS) return mock.loteUsuarios(cuerpo)
  return pedir(USUARIOS_LOTE, { metodo: 'POST', cuerpo })
}
