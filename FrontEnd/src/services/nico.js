import {
  NICO_ARBOL,
  NICO_BANCO,
  NICO_DOCUMENTO,
  NICO_DOCUMENTO_GENERAR,
  NICO_SUGERENCIAS,
  NICO_DOCUMENTOS,
  NICO_HERRAMIENTA,
  NICO_HERRAMIENTAS,
  NICO_INCLUIDAS,
  NICO_NOTIFICACIONES,
  NICO_NOTIFICACIONES_LEER,
  NICO_NOTIFICACIONES_PREFERENCIAS,
  NICO_REGISTRO,
  NICO_RESPUESTA,
  NICO_RESUMEN,
} from '../api'
import { pedir } from './config'
import * as mock from './mock/nico'

// Constante local (no importada de config): así el build la resuelve al podar y no incluye
// services/mock cuando VITE_USE_MOCKS no es true.
const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

// Consola de Nico AI: solo con sesión de superusuario. Con VITE_USE_MOCKS=true responde mock/nico.js.
const limpio = (params) => Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null))

export const arbol = () => (USAR_MOCKS ? mock.arbol() : pedir(NICO_ARBOL))
export const resumen = () => (USAR_MOCKS ? mock.resumen() : pedir(NICO_RESUMEN))
export const incluidas = () => (USAR_MOCKS ? mock.incluidas() : pedir(NICO_INCLUIDAS))

export const banco = (params = {}) => (USAR_MOCKS ? mock.banco(params) : pedir(NICO_BANCO, { params: { page_size: 200, ...limpio(params) } }))
export const crearRespuesta = (datos) => (USAR_MOCKS ? mock.crearRespuesta(datos) : pedir(NICO_BANCO, { metodo: 'POST', cuerpo: datos }))
export const editarRespuesta = (num, datos) => (USAR_MOCKS ? mock.editarRespuesta(num, datos) : pedir(NICO_RESPUESTA(num), { metodo: 'PATCH', cuerpo: datos }))
export const borrarRespuesta = (num) => (USAR_MOCKS ? mock.borrarRespuesta(num) : pedir(NICO_RESPUESTA(num), { metodo: 'DELETE' }))

export const registro = (params = {}) => (USAR_MOCKS ? mock.registro(params) : pedir(NICO_REGISTRO, { params: limpio(params) }))

export const herramientas = () => (USAR_MOCKS ? mock.herramientas() : pedir(NICO_HERRAMIENTAS))
export const ajustarHerramienta = (nombre, datos) => (USAR_MOCKS ? mock.ajustarHerramienta(nombre, datos) : pedir(NICO_HERRAMIENTA(nombre), { metodo: 'PATCH', cuerpo: datos }))

export const documentos = () => (USAR_MOCKS ? mock.documentos() : pedir(NICO_DOCUMENTOS))
export const editarDocumento = (num, datos) => (USAR_MOCKS ? mock.editarDocumento(num, datos) : pedir(NICO_DOCUMENTO(num), { metodo: 'PATCH', cuerpo: datos }))
export const generarRespuestas = (num, seccion) => (USAR_MOCKS ? mock.generarRespuestas(num, seccion) : pedir(NICO_DOCUMENTO_GENERAR(num), { metodo: 'POST', cuerpo: { seccion } }))
export const estadoGenerar = (num, seccion) => (USAR_MOCKS ? mock.estadoGenerar(num, seccion) : pedir(`${NICO_DOCUMENTO_GENERAR(num)}?seccion=${encodeURIComponent(seccion)}`))
export const ajusteSugerencias = (dispositivo) => (USAR_MOCKS ? mock.ajusteSugerencias(dispositivo) : pedir(NICO_SUGERENCIAS, { params: dispositivo ? { dispositivo } : {} }))
export const guardarSugerencias = (datos) => (USAR_MOCKS ? mock.guardarSugerencias(datos) : pedir(NICO_SUGERENCIAS, { metodo: 'PATCH', cuerpo: datos }))

export const notificaciones = (params = {}) => (USAR_MOCKS ? mock.notificaciones(params) : pedir(NICO_NOTIFICACIONES, { params: limpio(params) }))
export const leerNotificaciones = (nums) => (USAR_MOCKS ? mock.leerNotificaciones(nums) : pedir(NICO_NOTIFICACIONES_LEER, { metodo: 'POST', cuerpo: nums ? { nums } : {} }))
export const preferenciasAvisos = () => (USAR_MOCKS ? mock.preferenciasAvisos() : pedir(NICO_NOTIFICACIONES_PREFERENCIAS))
export const guardarPreferenciasAvisos = (tipos) => (USAR_MOCKS ? mock.guardarPreferenciasAvisos(tipos) : pedir(NICO_NOTIFICACIONES_PREFERENCIAS, { metodo: 'PATCH', cuerpo: { tipos } }))
