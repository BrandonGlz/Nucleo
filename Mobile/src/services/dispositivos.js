import { DISPOSITIVO, DISPOSITIVO_ULTIMAS_LECTURAS_ALCANCE, DISPOSITIVOS } from '../api'
import { USAR_MOCKS, pedir } from './config'
import * as mock from './mock/handlers'

export async function lista() {
  if (USAR_MOCKS) return mock.dispositivos()
  return pedir(DISPOSITIVOS)
}
export async function detalle(num) {
  if (USAR_MOCKS) return mock.dispositivo(num)
  return pedir(DISPOSITIVO(num))
}
export async function ultimasLecturasAlcance({ dispositivo } = {}) {
  if (USAR_MOCKS) return mock.ultimasLecturasAlcance({ dispositivo })
  return pedir(DISPOSITIVO_ULTIMAS_LECTURAS_ALCANCE, { params: { dispositivo } })
}
export async function cambiarNombre(num, nombre) {
  if (USAR_MOCKS) return mock.actualizarDispositivo(num, { nombre })
  return pedir(DISPOSITIVO(num), { metodo: 'PATCH', cuerpo: { nombre } })
}
// Encargados del dispositivo: lista de nums de usuarios OPER o SUPER activos del área (`[]` los quita).
// ADMIN cambia cualquiera; SUPER solo los de su área. Un usuario no válido responde 400 con el
// motivo en `datos.encargados[0]`.
export async function cambiarEncargados(num, encargados) {
  if (USAR_MOCKS) return mock.actualizarDispositivo(num, { encargados })
  return pedir(DISPOSITIVO(num), { metodo: 'PATCH', cuerpo: { encargados } })
}
