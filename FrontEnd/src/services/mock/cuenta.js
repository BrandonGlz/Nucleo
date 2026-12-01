// Respuestas simuladas de la verificación en dos pasos (/auth/2fa/) y de las solicitudes de acceso
// (/solicitudes-acceso/), con la forma del contrato. Cualquier código de 6 dígitos vale salvo
// 000000, que simula un código incorrecto. La solicitud 1 está pendiente, la 2 aprobada y la 3
// rechazada; aprobar o rechazar cambia su estado en memoria.
import { ApiError } from '../api/client'
import * as db from './datos'

const esperar = () => new Promise((r) => setTimeout(r, 250 + Math.random() * 300))
const copia = (x) => structuredClone(x)
const invalido = (datos) => {
  throw new ApiError('La API respondió con el estado 400.', 400, datos)
}
const noEncontrado = () => {
  throw new ApiError('La API respondió con el estado 404.', 404, { detail: 'No encontrado.' })
}
const { hace } = db
const DIA = 86400

// Verificación en dos pasos
let segundo = { activo: false, obligatorio: false, codigos_restantes: 0 }
let configurada = false
const codigos = () => Array.from({ length: 10 }, () => Math.random().toString(36).slice(2, 7) + '-' + Math.random().toString(36).slice(2, 7))
const revisarCodigo = (codigo) => {
  if (!/^\d{6}$/.test(String(codigo ?? '').trim()) || String(codigo).trim() === '000000') {
    invalido({ codigo: ['El código no es válido o ya expiró.'] })
  }
}
const QR_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21" shape-rendering="crispEdges"><rect width="21" height="21" fill="#fff"/>' +
  '<path d="M0 0h7v7H0zM14 0h7v7h-7zM0 14h7v7H0z" fill="#000"/><path d="M1 1h5v5H1zM15 1h5v5h-5zM1 15h5v5H1z" fill="#fff"/>' +
  '<path d="M2 2h3v3H2zM16 2h3v3h-3zM2 16h3v3H2zM9 1h1v2H9zM11 3h2v1h-2zM8 8h2v2H8zM12 9h3v1h-3zM9 12h1v3H9zM14 14h3v2h-3zM11 17h2v2h-2zM17 18h3v1h-3z" fill="#000"/></svg>'

export async function segundoFactor() {
  await esperar()
  return copia(segundo)
}

export async function configurarSegundoFactor() {
  await esperar()
  configurada = true
  const secreto = 'JBSWY3DPEHPK3PXP'
  return { secreto, uri: `otpauth://totp/N%C3%BAcleo:demo?secret=${secreto}&issuer=N%C3%BAcleo`, qr_svg: QR_SVG }
}

export async function activarSegundoFactor(codigo) {
  await esperar()
  if (!configurada) invalido({ detail: 'Primero configura la verificación.' })
  revisarCodigo(codigo)
  const nuevos = codigos()
  segundo = { ...segundo, activo: true, codigos_restantes: nuevos.length }
  return { codigos_recuperacion: nuevos }
}

export async function desactivarSegundoFactor(password, codigo) {
  await esperar()
  if (segundo.obligatorio) throw new ApiError('La API respondió con el estado 403.', 403, { detail: 'Tu rol tiene la verificación obligatoria.' })
  if (!password) invalido({ password: ['Escribe tu contraseña.'] })
  revisarCodigo(codigo)
  segundo = { ...segundo, activo: false, codigos_restantes: 0 }
  configurada = false
  return null
}

export async function nuevosCodigos(codigo) {
  await esperar()
  revisarCodigo(codigo)
  const nuevos = codigos()
  segundo = { ...segundo, codigos_restantes: nuevos.length }
  return { codigos_recuperacion: nuevos }
}

// Solicitudes de acceso
const ROLES = [
  { codigo: 'OPER', nombre: 'Operador' },
  { codigo: 'ANALISTA', nombre: 'Analista' },
  { codigo: 'SUPER', nombre: 'Supervisor' },
  { codigo: 'ADMIN', nombre: 'Administrador' },
]
const base = (num, estado, nombre, primer, segundoAp, correo, area, dias) => ({
  num,
  estado,
  nombre,
  primer_apellido: primer,
  segundo_apellido: segundoAp,
  correo,
  fecha_solicitud: hace(dias * DIA),
  organizacion: { num: 1, nombre: 'Grupo Altamira' },
  area,
  areas: db.areas.map(({ num: n, nombre: a }) => ({ num: n, nombre: a })),
  roles: ROLES,
  correo_registrado: false,
  atendida_por: estado === 'PENDIENTE' ? null : 'Andrés Villalobos Rangel',
  fecha_atencion: estado === 'PENDIENTE' ? null : hace((dias - 1) * DIA),
})
const solicitudes_ = [
  base(1, 'PENDIENTE', 'Valeria', 'Montenegro', 'Ibáñez de la Fuente', 'valeria.montenegro@grupoaltamira.mx', 2, 1),
  base(2, 'APROBADA', 'Jorge', 'Salas', '', 'jorge.salas@grupoaltamira.mx', 1, 4),
  base(3, 'RECHAZADA', 'Paola', 'Ruiz', 'Torres', 'paola.ruiz@gmail.com', null, 6),
]
const solicitud = (num) => solicitudes_.find((s) => s.num === Number(num)) ?? noEncontrado()

export async function detalleSolicitud(num) {
  await esperar()
  return copia(solicitud(num))
}

export async function aprobarSolicitud(num, datos) {
  await esperar()
  const s = solicitud(num)
  if (s.estado !== 'PENDIENTE') invalido({ detail: 'Esta solicitud ya fue atendida.' })
  const errores = {}
  if (!datos.area) errores.area = ['Elige un área.']
  if (!ROLES.some((r) => r.codigo === datos.rol)) errores.rol = ['Elige un rol.']
  if (!String(datos.nombre ?? '').trim()) errores.nombre = ['Escribe el nombre.']
  if (!String(datos.primer_apellido ?? '').trim()) errores.primer_apellido = ['Escribe el primer apellido.']
  if (Object.keys(errores).length) invalido(errores)
  Object.assign(s, datos, { estado: 'APROBADA', atendida_por: 'Andrés Villalobos Rangel', fecha_atencion: new Date().toISOString() })
  return { ...copia(s), correo_enviado: true }
}

export async function rechazarSolicitud(num) {
  await esperar()
  const s = solicitud(num)
  if (s.estado !== 'PENDIENTE') invalido({ detail: 'Esta solicitud ya fue atendida.' })
  Object.assign(s, { estado: 'RECHAZADA', atendida_por: 'Andrés Villalobos Rangel', fecha_atencion: new Date().toISOString() })
  return copia(s)
}
