import {
  AUTH_2FA,
  AUTH_2FA_ACTIVAR,
  AUTH_2FA_CODIGOS,
  AUTH_2FA_CONFIGURAR,
  AUTH_2FA_DESACTIVAR,
  AUTH_CAMBIAR_PASSWORD,
  AUTH_FOTO,
  AUTH_LOGIN,
  AUTH_LOGOUT,
  AUTH_RECUPERAR,
  AUTH_RESTABLECER,
  AUTH_YO,
} from '../api'
import { apiRequest } from './api/client'
import { pedir } from './config'
import * as mockCuenta from './mock/cuenta'
import * as mock from './mock/handlers'

// Constante local (no importada de config): así el build la resuelve al podar y no incluye
// services/mock cuando VITE_USE_MOCKS no es true.
const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

// `codigo`: segundo paso (app de autenticación o código de recuperación) si la cuenta lo tiene.
export async function login(correo, password, codigo) {
  if (USAR_MOCKS) return mock.login({ correo, password })
  return pedir(AUTH_LOGIN, { metodo: 'POST', cuerpo: { correo, password, ...(codigo ? { codigo } : {}) } })
}
export async function logout() {
  if (USAR_MOCKS) return mock.logout()
  return pedir(AUTH_LOGOUT, { metodo: 'POST', cuerpo: {} })
}
export async function yo() {
  if (USAR_MOCKS) return (await mock.login({ correo: '' })).usuario
  return pedir(AUTH_YO)
}
// Foto de perfil propia; ambas devuelven el usuario actualizado (con `foto_url`).
export async function subirFoto(archivo) {
  if (USAR_MOCKS) return mock.subirFoto(archivo)
  const cuerpo = new FormData()
  cuerpo.append('foto', archivo)
  // Sin Content-Type: el navegador pone multipart con su boundary.
  return apiRequest(AUTH_FOTO, { method: 'POST', body: cuerpo })
}
export async function quitarFoto() {
  if (USAR_MOCKS) return mock.quitarFoto()
  return pedir(AUTH_FOTO, { metodo: 'DELETE' })
}
export async function cambiarPassword(password_actual, password_nueva) {
  if (USAR_MOCKS) return mock.cambiarPassword({ password_actual, password_nueva })
  return pedir(AUTH_CAMBIAR_PASSWORD, { metodo: 'POST', cuerpo: { password_actual, password_nueva } })
}
// Cuentas de prueba de la pantalla de acceso. En modo simulado entra cualquier contraseña; con la
// API real son las de `manage.py sembrar_demo` y solo se muestran si VITE_DEMO_PASSWORD tiene la
// contraseña con la que se sembraron.
export const PASSWORD_DEMO = USAR_MOCKS ? 'demo' : import.meta.env.VITE_DEMO_PASSWORD?.trim() || ''

const C = (num, rol, nombre, primer_apellido, estado_usuario = 'ACT') => ({
  num, rol, nombre, primer_apellido, estado_usuario,
  correo: `${nombre}.${primer_apellido}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') + '@grupoaltamira.mx',
})
const SEMILLA = [
  C(1, 'ADMIN', 'Andrés', 'Villalobos'),
  C(2, 'SUPER', 'Yadira', 'Salazar'),
  C(3, 'SUPER', 'Mariana', 'Cruz'),
  C(4, 'SUPER', 'Rubén', 'Castillo'),
  C(5, 'ANALISTA', 'Karla', 'Méndez'),
  C(6, 'OPER', 'Luis', 'Ortega'),
  C(7, 'OPER', 'Diana', 'Ríos'),
  C(8, 'OPER', 'Jorge', 'Ramírez', 'INA'),
]
export function cuentasDemo() {
  if (USAR_MOCKS) return mock.cuentasDemo()
  return PASSWORD_DEMO ? SEMILLA.map((c) => ({ ...c })) : []
}

// Recuperación de contraseña por correo
export async function recuperar(correo) {
  if (USAR_MOCKS) return null
  return pedir(AUTH_RECUPERAR, { metodo: 'POST', cuerpo: { correo } })
}
export async function restablecer(uid, token, password_nueva) {
  if (USAR_MOCKS) return null
  return pedir(AUTH_RESTABLECER, { metodo: 'POST', cuerpo: { uid, token, password_nueva } })
}

// Verificación en dos pasos
export async function segundoFactor() {
  if (USAR_MOCKS) return mockCuenta.segundoFactor()
  return pedir(AUTH_2FA)
}
export async function configurarSegundoFactor() {
  if (USAR_MOCKS) return mockCuenta.configurarSegundoFactor()
  return pedir(AUTH_2FA_CONFIGURAR, { metodo: 'POST', cuerpo: {} })
}
export async function activarSegundoFactor(codigo) {
  if (USAR_MOCKS) return mockCuenta.activarSegundoFactor(codigo)
  return pedir(AUTH_2FA_ACTIVAR, { metodo: 'POST', cuerpo: { codigo } })
}
export async function desactivarSegundoFactor(password, codigo) {
  if (USAR_MOCKS) return mockCuenta.desactivarSegundoFactor(password, codigo)
  return pedir(AUTH_2FA_DESACTIVAR, { metodo: 'POST', cuerpo: { password, codigo } })
}
export async function nuevosCodigos(codigo) {
  if (USAR_MOCKS) return mockCuenta.nuevosCodigos(codigo)
  return pedir(AUTH_2FA_CODIGOS, { metodo: 'POST', cuerpo: { codigo } })
}
