import { AUTH_SOLICITAR_ACCESO, SOLICITUD_ACCESO, SOLICITUD_APROBAR, SOLICITUD_RECHAZAR } from '../api'
import { pedir } from './config'
import * as mock from './mock/cuenta'

// Constante local (no importada de config): así el build la resuelve al podar y no incluye
// services/mock cuando VITE_USE_MOCKS no es true.
const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

// Organizaciones activas con sus áreas, para el formulario público.
export async function opciones() {
  if (USAR_MOCKS) return [{ num: 1, nombre: 'Grupo Altamira', areas: [{ num: 1, nombre: 'Laboratorio' }, { num: 2, nombre: 'Almacén' }] }]
  return pedir(AUTH_SOLICITAR_ACCESO)
}
export async function solicitar(datos) {
  if (USAR_MOCKS) return null
  return pedir(AUTH_SOLICITAR_ACCESO, { metodo: 'POST', cuerpo: datos })
}
export async function detalle(num) {
  if (USAR_MOCKS) return mock.detalleSolicitud(num)
  return pedir(SOLICITUD_ACCESO(num))
}
export async function aprobar(num, datos) {
  if (USAR_MOCKS) return mock.aprobarSolicitud(num, datos)
  return pedir(SOLICITUD_APROBAR(num), { metodo: 'POST', cuerpo: datos })
}
export async function rechazar(num) {
  if (USAR_MOCKS) return mock.rechazarSolicitud(num)
  return pedir(SOLICITUD_RECHAZAR(num), { metodo: 'POST', cuerpo: {} })
}
