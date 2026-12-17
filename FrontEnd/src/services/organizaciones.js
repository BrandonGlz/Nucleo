import {
  AREA,
  AREA_ALCANCE_TIPO,
  AREA_ASIGNAR_DISPOSITIVOS,
  AREAS,
  ORGANIZACION,
  ORGANIZACION_LOGO,
  ORGANIZACION_PRIMER_ADMINISTRADOR,
  ORGANIZACIONES,
  TIPO_AREA,
  TIPO_AREA_ALCANCE,
  TIPO_AREA_DUPLICAR,
  TIPOS_AREA,
} from '../api'
import { apiRequest } from './api/client'
import { pedir } from './config'
import * as mock from './mock/handlers'

// Constante local (no importada de config): así el build la resuelve al podar y no incluye
// services/mock cuando VITE_USE_MOCKS no es true.
const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

export async function propia() {
  if (USAR_MOCKS) return mock.organizaciones()
  return pedir(ORGANIZACIONES)
}
// Administrador de plataforma: alta de organizaciones y de su primer administrador.
export async function lista() {
  if (USAR_MOCKS) return mock.organizaciones()
  return pedir(ORGANIZACIONES)
}
export async function crear(datos) {
  if (USAR_MOCKS) return mock.crearOrganizacion(datos)
  return pedir(ORGANIZACIONES, { metodo: 'POST', cuerpo: datos })
}
export async function primerAdministrador(num, datos) {
  if (USAR_MOCKS) return mock.primerAdministrador(num, datos)
  return pedir(ORGANIZACION_PRIMER_ADMINISTRADOR(num), { metodo: 'POST', cuerpo: datos })
}
export async function actualizar(num, cambios) {
  if (USAR_MOCKS) return mock.actualizarOrganizacion(num, cambios)
  return pedir(ORGANIZACION(num), { metodo: 'PATCH', cuerpo: cambios })
}
// Logo de la organización; ambas devuelven la organización actualizada (con `logo_url`).
export async function subirLogo(num, archivo) {
  if (USAR_MOCKS) return mock.subirLogo(num, archivo)
  const cuerpo = new FormData()
  cuerpo.append('logo', archivo)
  // Sin Content-Type: el navegador pone multipart con su boundary.
  return apiRequest(ORGANIZACION_LOGO(num), { method: 'POST', body: cuerpo })
}
export async function quitarLogo(num) {
  if (USAR_MOCKS) return mock.quitarLogo(num)
  return pedir(ORGANIZACION_LOGO(num), { metodo: 'DELETE' })
}
export async function areas() {
  if (USAR_MOCKS) return mock.areas()
  return pedir(AREAS)
}
export async function crearArea(datos) {
  if (USAR_MOCKS) return mock.crearArea(datos)
  return pedir(AREAS, { metodo: 'POST', cuerpo: datos })
}
export async function actualizarArea(num, cambios) {
  if (USAR_MOCKS) return mock.actualizarArea(num, cambios)
  return pedir(AREA(num), { metodo: 'PATCH', cuerpo: cambios })
}
export async function eliminarArea(num) {
  if (USAR_MOCKS) return mock.eliminarArea(num)
  return pedir(AREA(num), { metodo: 'DELETE' })
}
// Cuántos núcleos y umbrales cambiarían si el área toma ese tipo (solo lectura).
export async function alcanceAreaTipo(num, tipo) {
  if (USAR_MOCKS) return mock.alcanceAreaTipo(num, tipo)
  return pedir(AREA_ALCANCE_TIPO(num), { params: { tipo } })
}
// Mueve varios dispositivos a un área de una vez (solo ADMIN).
export async function asignarDispositivosArea(num, dispositivos) {
  if (USAR_MOCKS) return mock.asignarDispositivosArea(num, dispositivos)
  return pedir(AREA_ASIGNAR_DISPOSITIVOS(num), { metodo: 'POST', cuerpo: { dispositivos } })
}
// Tipos de área: el catálogo global de Núcleo y los propios de la organización.
export async function tiposArea(params) {
  if (USAR_MOCKS) return mock.tiposArea(params)
  return pedir(TIPOS_AREA, { params })
}
export async function crearTipoArea(datos) {
  if (USAR_MOCKS) return mock.crearTipoArea(datos)
  return pedir(TIPOS_AREA, { metodo: 'POST', cuerpo: datos })
}
export async function actualizarTipoArea(num, cambios) {
  if (USAR_MOCKS) return mock.actualizarTipoArea(num, cambios)
  return pedir(TIPO_AREA(num), { metodo: 'PATCH', cuerpo: cambios })
}
export async function archivarTipoArea(num) {
  if (USAR_MOCKS) return mock.archivarTipoArea(num)
  return pedir(TIPO_AREA(num), { metodo: 'DELETE' })
}
export async function duplicarTipoArea(num, datos = {}) {
  if (USAR_MOCKS) return mock.duplicarTipoArea(num, datos)
  return pedir(TIPO_AREA_DUPLICAR(num), { metodo: 'POST', cuerpo: datos })
}
// Con `rangos` avisa con el borrador (POST); sin ellos, con los rangos guardados (GET).
export async function alcanceTipoArea(num, rangos) {
  if (USAR_MOCKS) return mock.alcanceTipoArea(num, rangos)
  if (rangos) return pedir(TIPO_AREA_ALCANCE(num), { metodo: 'POST', cuerpo: { rangos } })
  return pedir(TIPO_AREA_ALCANCE(num))
}
