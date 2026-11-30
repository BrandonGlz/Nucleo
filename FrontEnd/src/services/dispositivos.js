import { DISPOSITIVO, DISPOSITIVO_ULTIMAS_LECTURAS, DISPOSITIVOS, SENSOR } from '../api'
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
export async function cambiarIntervalo(num, intervalo_muestreo_seg) {
  if (USAR_MOCKS) return mock.actualizarDispositivo(num, { intervalo_muestreo_seg })
  return pedir(DISPOSITIVO(num), { metodo: 'PATCH', cuerpo: { intervalo_muestreo_seg } })
}
export async function ultimasLecturas(num) {
  if (USAR_MOCKS) return mock.ultimasLecturas(num)
  return pedir(DISPOSITIVO_ULTIMAS_LECTURAS(num))
}
export async function cambiarArea(num, area) {
  if (USAR_MOCKS) return mock.actualizarDispositivo(num, { area })
  return pedir(DISPOSITIVO(num), { metodo: 'PATCH', cuerpo: { area } })
}
export async function cambiarOperador(num, operador) {
  if (USAR_MOCKS) return mock.actualizarDispositivo(num, { operador })
  return pedir(DISPOSITIVO(num), { metodo: 'PATCH', cuerpo: { operador } })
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
