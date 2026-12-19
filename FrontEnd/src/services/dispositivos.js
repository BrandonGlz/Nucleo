import { DISPOSITIVO, DISPOSITIVO_ULTIMAS_LECTURAS, DISPOSITIVO_ULTIMAS_LECTURAS_ALCANCE, DISPOSITIVOS, DISPOSITIVOS_LOTE, SENSOR } from '../api'
import { pedir } from './config'
import * as mock from './mock/handlers'

// Constante local (no importada de config): así el build la resuelve al podar y no incluye
// services/mock cuando VITE_USE_MOCKS no es true.
const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

export async function lista() {
  if (USAR_MOCKS) return mock.dispositivos()
  return pedir(DISPOSITIVOS)
}
export async function detalle(num) {
  if (USAR_MOCKS) return mock.dispositivo(num)
  return pedir(DISPOSITIVO(num))
}
export async function cambiarIntervalo(num, intervalo_muestreo_seg) {
  if (USAR_MOCKS) return mock.actualizarDispositivo(num, { intervalo_muestreo_seg })
  return pedir(DISPOSITIVO(num), { metodo: 'PATCH', cuerpo: { intervalo_muestreo_seg } })
}
export async function ultimasLecturas(num) {
  if (USAR_MOCKS) return mock.ultimasLecturas(num)
  return pedir(DISPOSITIVO_ULTIMAS_LECTURAS(num))
}
// Última lectura de cada variable de todos los equipos del alcance, en una consulta.
// `dispositivo` limita a uno (la app lo usa para el equipo a la vista).
export async function ultimasLecturasAlcance({ dispositivo } = {}) {
  if (USAR_MOCKS) return mock.ultimasLecturasAlcance({ dispositivo })
  return pedir(DISPOSITIVO_ULTIMAS_LECTURAS_ALCANCE, { params: { dispositivo } })
}
export async function cambiarNombre(num, nombre) {
  if (USAR_MOCKS) return mock.actualizarDispositivo(num, { nombre })
  return pedir(DISPOSITIVO(num), { metodo: 'PATCH', cuerpo: { nombre } })
}
// Mantenimiento (MANT) o de vuelta a la vigilancia (SINCONEX: queda sin conexión hasta su siguiente lectura). Solo ADMIN.
export async function cambiarEstado(num, estado_dispositivo) {
  if (USAR_MOCKS) return mock.actualizarDispositivo(num, { estado_dispositivo })
  return pedir(DISPOSITIVO(num), { metodo: 'PATCH', cuerpo: { estado_dispositivo } })
}
// La baja conserva el historial; se revierte con cambiarEstado(num, 'SINCONEX'). Solo ADMIN.
export async function darDeBaja(num) {
  if (USAR_MOCKS) return mock.actualizarDispositivo(num, { estado_dispositivo: 'BAJA' })
  return pedir(DISPOSITIVO(num), { metodo: 'DELETE' })
}
export async function cambiarArea(num, area) {
  if (USAR_MOCKS) return mock.actualizarDispositivo(num, { area })
  return pedir(DISPOSITIVO(num), { metodo: 'PATCH', cuerpo: { area } })
}
export async function cambiarEncargados(num, encargados) {
  if (USAR_MOCKS) return mock.actualizarDispositivo(num, { encargados })
  return pedir(DISPOSITIVO(num), { metodo: 'PATCH', cuerpo: { encargados } })
}
// Una acción sobre varios dispositivos en una sola petición. Solo ADMIN. Devuelve { hechos, omitidos, dispositivos }.
export async function moverVarios(dispositivos, area) {
  const cuerpo = { accion: 'mover_area', dispositivos, area }
  if (USAR_MOCKS) return mock.loteDispositivos(cuerpo)
  return pedir(DISPOSITIVOS_LOTE, { metodo: 'POST', cuerpo })
}
// modo: 'agregar' conserva a los que ya están; 'reemplazar' deja solo a los elegidos.
export async function asignarEncargadosVarios(dispositivos, encargados, modo) {
  const cuerpo = { accion: 'encargados', dispositivos, encargados, modo }
  if (USAR_MOCKS) return mock.loteDispositivos(cuerpo)
  return pedir(DISPOSITIVOS_LOTE, { metodo: 'POST', cuerpo })
}
// Acondicionamiento de 48 h del CCS811: fechas de inicio y fin (YYYY-MM-DD). ADMIN y SUPER.
export async function registrarAcondicionamiento(sensor, { inicio, fin }) {
  const cuerpo = { inicio_acondicionamiento: inicio, fecha_acondicionamiento: fin }
  if (USAR_MOCKS) return mock.actualizarSensor(sensor, cuerpo)
  return pedir(SENSOR(sensor), { metodo: 'PATCH', cuerpo })
}
// Cambio preventivo a las 20 000 h: fecha de la nueva puesta en servicio (YYYY-MM-DD). ADMIN y SUPER.
export async function registrarCambioSensor(sensor, fecha) {
  const cuerpo = { fecha_puesta_servicio: fecha }
  if (USAR_MOCKS) return mock.actualizarSensor(sensor, cuerpo)
  return pedir(SENSOR(sensor), { metodo: 'PATCH', cuerpo })
}
