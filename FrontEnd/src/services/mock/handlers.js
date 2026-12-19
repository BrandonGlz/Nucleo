// Imitan cada endpoint con un retraso de 300–600 ms y devuelven la forma del contrato.
// Los errores llevan `status` como ApiError de services/api/client.js.
import { ApiError } from '../api/client'
import { busquedaReal } from '../../navegacion/busqueda'
import { cifrasHoja } from '../cifrasReporte'
import { periodo } from '../../utils/formato'
import { PLATAFORMA } from './consola'
import * as db from './datos'
import { formatos as formatosDatos, formatoPredeterminado } from './formatos'

const esperar = () => new Promise((r) => setTimeout(r, 300 + Math.random() * 300))
const pagina = (results) => ({ count: results.length, next: null, previous: null, results })
const copia = (x) => structuredClone(x)
const noEncontrado = () => {
  throw new ApiError('La API respondió con el estado 404.', 404)
}

// «En vivo»: cada 30 s las lecturas de los dispositivos en línea varían ±0.1.
let vivo = null
function iniciarVivo() {
  if (vivo) return
  vivo = setInterval(() => {
    const ahora = new Date().toISOString()
    for (const d of db.dispositivos) {
      if (d.estado_dispositivo !== 'LINEA') continue
      d.ultima_conexion = ahora
      for (const l of db.ultimas[d.num]) {
        l.valor = (Number(l.valor) + (Math.random() < 0.5 ? -0.1 : 0.1)).toFixed(2)
        l.fecha_hora = ahora
        l.recibida_en = ahora
      }
    }
  }, 30000)
}

const rolMock = () => import.meta.env.VITE_MOCK_ROL || 'SUPER'
const USUARIO_POR_ROL = { ADMIN: 1, SUPER: 2, ANALISTA: 5, OPER: 7 }
const PUEDEN_REPORTES = ['ADMIN', 'SUPER', 'ANALISTA']

// Acceso: se entra con el correo de cualquier cuenta de datos.js (cualquier contraseña).
// Un correo desconocido entra con la cuenta del rol de VITE_MOCK_ROL; error@nucleo.mx
// devuelve el error de credenciales y una cuenta inactiva, el 403.
export async function login({ correo }) {
  await esperar()
  const buscado = correo?.trim().toLowerCase()
  if (buscado === 'error@nucleo.mx') {
    throw new ApiError('La API respondió con el estado 400.', 400)
  }
  // plataforma@nucleo.local (o VITE_MOCK_ROL=ADMINPLAT) entra como superusuario: consolas admin. y nicoai.
  if (buscado === PLATAFORMA.correo || (!buscado && rolMock() === 'ADMINPLAT')) return { token: 'mock', usuario: copia(PLATAFORMA) }
  const usuario =
    db.usuarios.find((u) => u.correo === buscado) ??
    db.usuarios.find((u) => u.num === (USUARIO_POR_ROL[rolMock()] ?? 2))
  if (usuario.estado_usuario !== 'ACT') throw new ApiError('La API respondió con el estado 403.', 403)
  usuario.ultimo_acceso = new Date().toISOString()
  return { token: 'mock', usuario: copia(usuario) }
}
// Cuentas de prueba que ofrece la pantalla de acceso: una por rol y la inactiva.
export function cuentasDemo() {
  return copia(db.usuarios)
}
export async function logout() {
  await esperar()
  return null
}
// Foto de perfil: valida tipo y tamaño como la API, recorta al centro a 256×256 en WebP (data URL)
// y la guarda en la cuenta de la sesión (la que SesionContext tiene en localStorage).
const FOTO_TIPOS = ['image/jpeg', 'image/png', 'image/webp']
const FOTO_MAXIMO = 5 * 1024 * 1024
function cuentaDeSesion() {
  let num = null
  try {
    num = JSON.parse(localStorage.getItem('nucleo.usuario'))?.num ?? null
  } catch {
    // Sin almacenamiento: la cuenta del rol de VITE_MOCK_ROL.
  }
  num ??= USUARIO_POR_ROL[rolMock()] ?? 2
  if (num === PLATAFORMA.num) return PLATAFORMA
  return db.usuarios.find((u) => u.num === num) ?? noEncontrado()
}
const errorFoto = (mensaje) => {
  throw new ApiError('La API respondió con el estado 400.', 400, { foto: [mensaje] })
}
async function recortarFoto(archivo) {
  let imagen
  try {
    imagen = await createImageBitmap(archivo)
  } catch {
    errorFoto('El archivo no es una imagen válida (JPEG, PNG o WebP).')
  }
  const lado = Math.min(imagen.width, imagen.height)
  const lienzo = document.createElement('canvas')
  lienzo.width = lienzo.height = 256
  lienzo
    .getContext('2d')
    .drawImage(imagen, (imagen.width - lado) / 2, (imagen.height - lado) / 2, lado, lado, 0, 0, 256, 256)
  imagen.close?.()
  return lienzo.toDataURL('image/webp', 0.85)
}
export async function subirFoto(archivo) {
  await esperar()
  if (!archivo) errorFoto('Adjunta la foto en el campo «foto».')
  if (archivo.size > FOTO_MAXIMO) errorFoto('La foto no puede pasar de 5 MB.')
  if (!FOTO_TIPOS.includes(archivo.type)) errorFoto('Sube una imagen JPEG, PNG o WebP.')
  const cuenta = cuentaDeSesion()
  cuenta.foto_url = await recortarFoto(archivo)
  return copia(cuenta)
}
export async function quitarFoto() {
  await esperar()
  const cuenta = cuentaDeSesion()
  cuenta.foto_url = null
  return copia(cuenta)
}

// Logo de la organización en modo simulado: hasta 2 MB y 600×200, sin recortar (data URL PNG).
const LOGO_TIPOS = ['image/jpeg', 'image/png', 'image/webp']
const LOGO_MAXIMO = 2 * 1024 * 1024
const errorLogo = (mensaje) => {
  throw new ApiError('La API respondió con el estado 400.', 400, { logo: [mensaje] })
}
async function ajustarLogo(archivo) {
  let imagen
  try {
    imagen = await createImageBitmap(archivo)
  } catch {
    errorLogo('El archivo no es una imagen válida (PNG, JPEG o WebP).')
  }
  const escala = Math.min(1, 600 / imagen.width, 200 / imagen.height)
  const lienzo = document.createElement('canvas')
  lienzo.width = Math.max(1, Math.round(imagen.width * escala))
  lienzo.height = Math.max(1, Math.round(imagen.height * escala))
  lienzo.getContext('2d').drawImage(imagen, 0, 0, lienzo.width, lienzo.height)
  imagen.close?.()
  return lienzo.toDataURL('image/png')
}
export async function subirLogo(num, archivo) {
  await esperar()
  const o = db.organizaciones.find((x) => x.num === Number(num)) ?? noEncontrado()
  if (!archivo) errorLogo('Adjunta el logo en el campo «logo».')
  if (archivo.size > LOGO_MAXIMO) errorLogo('El logo no puede pasar de 2 MB.')
  if (!LOGO_TIPOS.includes(archivo.type)) errorLogo('Sube una imagen PNG, JPEG o WebP.')
  o.logo_url = await ajustarLogo(archivo)
  return copia(o)
}
export async function quitarLogo(num) {
  await esperar()
  const o = db.organizaciones.find((x) => x.num === Number(num)) ?? noEncontrado()
  o.logo_url = null
  return copia(o)
}
export async function cambiarPassword({ password_actual, password_nueva }) {
  await esperar()
  if (!password_actual) throw new ApiError('La API respondió con el estado 400.', 400)
  if (!password_nueva || password_nueva.length < 8) throw new ApiError('La API respondió con el estado 400.', 400)
  return null
}

// Organizaciones y usuarios
const contrasteConBlanco = (color) => {
  const canales = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
  const lineales = canales.map((canal) =>
    canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4,
  )
  const luminancia = 0.2126 * lineales[0] + 0.7152 * lineales[1] + 0.0722 * lineales[2]
  return 1.05 / (luminancia + 0.05)
}
const validarColorMock = (color) => {
  if (color == null || color === '') return null
  if (!/^#[0-9a-f]{6}$/i.test(color)) {
    throw new ApiError('La API respondió con el estado 400.', 400, {
      color_reporte: ['Usa un color en formato #RRGGBB.'],
    })
  }
  const normalizado = color.toUpperCase()
  if (contrasteConBlanco(normalizado) < 3) {
    throw new ApiError('La API respondió con el estado 400.', 400, {
      color_reporte: ['El color no tiene contraste suficiente con el blanco: el texto no se leería.'],
    })
  }
  return normalizado
}
export async function organizaciones() {
  await esperar()
  return pagina(copia(db.organizaciones))
}
export async function actualizarOrganizacion(num, cambios) {
  await esperar()
  const o = db.organizaciones.find((x) => x.num === Number(num)) ?? noEncontrado()
  if (cambios.nombre != null && !String(cambios.nombre).trim()) throw new ApiError('La API respondió con el estado 400.', 400)
  if ('color_reporte' in cambios) cambios.color_reporte = validarColorMock(cambios.color_reporte)
  Object.assign(o, cambios)
  return copia(o)
}
export async function crearOrganizacion(datos) {
  await esperar()
  if (!String(datos.nombre ?? '').trim()) throw new ApiError('La API respondió con el estado 400.', 400)
  if ('color_reporte' in datos) datos.color_reporte = validarColorMock(datos.color_reporte)
  const o = { num: Math.max(0, ...db.organizaciones.map((x) => x.num)) + 1, estado: 'ACTIVA', fecha_registro: new Date().toISOString(), ...datos }
  db.organizaciones.push(o)
  return copia(o)
}
export async function primerAdministrador(num, datos) {
  await esperar()
  if (!db.organizaciones.some((x) => x.num === Number(num))) noEncontrado()
  const { password: _p, ...resto } = datos
  return { num: 1000 + Number(num), rol: 'ADMIN', organizacion: Number(num), ...resto }
}
// Resumen que la API entrega con cada área para las tarjetas de Organización.
function areaConResumen(area) {
  const dispositivos = db.dispositivos.filter((d) => d.area === Number(area.num))
  const usuarios = db.usuarios.filter((u) => u.area === Number(area.num))
  const supervisor = usuarios.find((u) => u.rol === 'SUPER')
  const puente = db.dispositivos.find((d) => d.num === Number(area.puente_nico))
  const tipo = db.tiposArea.find((t) => t.num === Number(area.tipo))
  return {
    ...area,
    tipo_area_nombre: tipo?.nombre ?? '',
    tipo_area_global: Boolean(tipo?.global),
    puente_nico_nombre: puente?.nombre ?? '',
    puente_nico_estado: puente?.estado_dispositivo ?? null,
    supervisor_nombre: supervisor ? `${supervisor.nombre} ${supervisor.primer_apellido}` : '',
    dispositivos_count: dispositivos.length,
    usuarios_count: usuarios.length,
  }
}

function tipoConResumen(tipo) {
  const areas = db.areas.filter((a) => a.tipo === Number(tipo.num))
  return {
    ...tipo,
    areas_count: areas.length,
    dispositivos_count: db.dispositivos.filter((d) => areas.some((a) => a.num === d.area)).length,
  }
}

const LIMITES_RANGO = ['peligro_min', 'advertencia_min', 'advertencia_max', 'peligro_max']
const limitesIguales = (umbral, rango) =>
  LIMITES_RANGO.every((k) => Number(umbral[k]) === Number(rango[k]))

// Lo que cambiaría el tipo en un área, sin escribir: misma idea que apps/umbrales/herencia.py.
function planDeTipo(area, rangos, forzar = false) {
  const dispositivos = db.dispositivos.filter((d) => d.area === Number(area.num))
  const cambios = []
  const personalizados = new Set()
  const tocados = new Set()
  for (const dispositivo of dispositivos) {
    for (const rango of rangos) {
      const umbral = db.umbrales.find(
        (u) => u.dispositivo === dispositivo.num && u.variable === rango.variable,
      )
      if (umbral?.personalizado && !forzar) {
        personalizados.add(umbral.num)
        continue
      }
      if (umbral && !umbral.personalizado && limitesIguales(umbral, rango)) continue
      cambios.push({ dispositivo, rango })
      tocados.add(dispositivo.num)
    }
  }
  return { cambios, dispositivos: [...tocados], personalizados: personalizados.size }
}

function aplicarTipo(area, rangos, forzar = false) {
  const tipo = db.tiposArea.find((t) => t.num === Number(area.tipo))
  const plan = planDeTipo(area, rangos ?? tipo?.rangos ?? [], forzar)
  for (const { dispositivo, rango } of plan.cambios) {
    let umbral = db.umbrales.find(
      (u) => u.dispositivo === dispositivo.num && u.variable === rango.variable,
    )
    if (!umbral) {
      umbral = {
        num: Math.max(0, ...db.umbrales.map((u) => u.num)) + 1,
        dispositivo: dispositivo.num,
        variable: rango.variable,
        configurado_por: 1,
        activo: true,
        personalizado: false,
      }
      db.umbrales.push(umbral)
    }
    Object.assign(umbral, {
      peligro_min: rango.peligro_min,
      advertencia_min: rango.advertencia_min,
      advertencia_max: rango.advertencia_max,
      peligro_max: rango.peligro_max,
      personalizado: false,
      fecha_actualizacion: new Date().toISOString(),
    })
  }
  return plan
}

export async function areas() {
  await esperar()
  return pagina(copia(db.areas.map(areaConResumen)))
}
export async function crearArea(datos) {
  await esperar()
  const nombre = datos.nombre?.trim()
  if (!nombre || db.areas.some((a) => a.nombre.toLowerCase() === nombre.toLowerCase())) {
    throw new ApiError('La API respondió con el estado 400.', 400)
  }
  const nueva = { num: Math.max(0, ...db.areas.map((a) => a.num)) + 1, organizacion: 1, nombre, descripcion: datos.descripcion ?? '', puente_nico: null }
  db.areas.push(nueva)
  return copia(areaConResumen(nueva))
}
export async function actualizarArea(num, cambios) {
  await esperar()
  const a = db.areas.find((x) => x.num === Number(num)) ?? noEncontrado()
  const nombre = cambios.nombre?.trim()
  if (cambios.nombre != null && (!nombre || db.areas.some((x) => x.num !== a.num && x.nombre.toLowerCase() === nombre.toLowerCase()))) {
    throw new ApiError('La API respondió con el estado 400.', 400)
  }
  if (cambios.puente_nico != null) {
    const dispositivo = db.dispositivos.find((d) => d.num === Number(cambios.puente_nico))
    if (!dispositivo) {
      throw new ApiError('La API respondió con el estado 400.', 400, {
        puente_nico: ['El dispositivo no existe.'],
      })
    }
    if (!dispositivo.puente_ia) {
      throw new ApiError('La API respondió con el estado 400.', 400, {
        puente_nico: ['El dispositivo no está marcado como puente de Nico.'],
      })
    }
  }
  const { aplicar_personalizados: forzar, ...campos } = cambios
  Object.assign(a, campos, nombre ? { nombre } : {})
  if (!('tipo' in campos)) return copia(areaConResumen(a))
  // Como el PATCH real: `herencia` dice cuántos núcleos y umbrales cambió y cuántos personalizados conservó.
  const plan = aplicarTipo(a, undefined, Boolean(forzar))
  return copia({
    ...areaConResumen(a),
    herencia: { dispositivos: plan.dispositivos.length, umbrales: plan.cambios.length, personalizados: plan.personalizados },
  })
}
// Tipos de área: catálogo global (solo lectura) y tipos propios.
function revisarRangos(rangos) {
  const vistas = new Set()
  for (const rango of rangos) {
    if (vistas.has(rango.variable)) {
      throw new ApiError('La API respondió con el estado 400.', 400, {
        rangos: ['Cada variable puede aparecer una sola vez.'],
      })
    }
    vistas.add(rango.variable)
    const variable = db.catalogos.variables.find((v) => v.codigo === rango.variable)
    const [pmin, amin, amax, pmax] = LIMITES_RANGO.map((k) => Number(rango[k]))
    if (!variable || [pmin, amin, amax, pmax].some((v) => Number.isNaN(v))) {
      throw new ApiError('La API respondió con el estado 400.', 400)
    }
    if (!(pmin <= amin && amin < amax && amax <= pmax)) {
      throw new ApiError('La API respondió con el estado 400.', 400, {
        advertencia_min: ['Los límites deben cumplir: peligro mínimo ≤ advertencia mínima < advertencia máxima ≤ peligro máximo.'],
      })
    }
    if (pmin < Number(variable.rango_min) || pmax > Number(variable.rango_max)) {
      throw new ApiError('La API respondió con el estado 400.', 400, {
        peligro_min: [`Los límites deben quedar dentro de ${variable.rango_min} a ${variable.rango_max} ${variable.unidad}.`],
      })
    }
  }
}

const normalizarRangos = (rangos, base = 0) =>
  rangos.map((rango, i) => ({
    num: base * 100 + i + 1,
    variable: rango.variable,
    peligro_min: Number(rango.peligro_min).toFixed(2),
    advertencia_min: Number(rango.advertencia_min).toFixed(2),
    advertencia_max: Number(rango.advertencia_max).toFixed(2),
    peligro_max: Number(rango.peligro_max).toFixed(2),
  }))

export async function tiposArea({ activos } = {}) {
  await esperar()
  let lista = db.tiposArea
  if (String(activos) === '1') lista = lista.filter((t) => t.activo)
  const orden = [...lista].sort(
    (a, b) =>
      Number(a.organizacion == null) - Number(b.organizacion == null) ||
      a.nombre.localeCompare(b.nombre, 'es'),
  )
  return pagina(copia(orden.map(tipoConResumen)))
}

export async function crearTipoArea(datos) {
  await esperar()
  const nombre = datos.nombre?.trim()
  if (!nombre) throw new ApiError('La API respondió con el estado 400.', 400, { nombre: ['Escribe el nombre del tipo.'] })
  if (db.tiposArea.some((t) => t.organizacion === 1 && t.nombre.toLowerCase() === nombre.toLowerCase())) {
    throw new ApiError('La API respondió con el estado 400.', 400, { nombre: ['Ya existe un tipo de área con ese nombre.'] })
  }
  revisarRangos(datos.rangos ?? [])
  const num = Math.max(0, ...db.tiposArea.map((t) => t.num)) + 1
  const tipo = {
    num, organizacion: 1, organizacion_nombre: 'Grupo Altamira', global: false,
    activo: datos.activo ?? true, nombre, descripcion: datos.descripcion ?? '',
    rangos: normalizarRangos(datos.rangos ?? [], num),
  }
  db.tiposArea.push(tipo)
  return copia(tipoConResumen(tipo))
}

export async function actualizarTipoArea(num, cambios) {
  await esperar()
  const tipo = db.tiposArea.find((t) => t.num === Number(num)) ?? noEncontrado()
  if (tipo.global) throw new ApiError('La API respondió con el estado 403.', 403)
  if (cambios.nombre != null) {
    const nombre = cambios.nombre.trim()
    if (!nombre) throw new ApiError('La API respondió con el estado 400.', 400, { nombre: ['Escribe el nombre del tipo.'] })
    if (db.tiposArea.some((t) => t.num !== tipo.num && t.organizacion === 1 && t.nombre.toLowerCase() === nombre.toLowerCase())) {
      throw new ApiError('La API respondió con el estado 400.', 400, { nombre: ['Ya existe un tipo de área con ese nombre.'] })
    }
    tipo.nombre = nombre
  }
  if ('descripcion' in cambios) tipo.descripcion = cambios.descripcion ?? ''
  if ('activo' in cambios) tipo.activo = Boolean(cambios.activo)
  if (cambios.rangos) {
    revisarRangos(cambios.rangos)
    tipo.rangos = normalizarRangos(cambios.rangos, tipo.num)
    for (const area of db.areas.filter((a) => a.tipo === tipo.num)) aplicarTipo(area, tipo.rangos)
  }
  return copia(tipoConResumen(tipo))
}

export async function archivarTipoArea(num) {
  await esperar()
  const tipo = db.tiposArea.find((t) => t.num === Number(num)) ?? noEncontrado()
  if (tipo.global) throw new ApiError('La API respondió con el estado 403.', 403)
  tipo.activo = false
  return null
}

export async function duplicarTipoArea(num, datos = {}) {
  await esperar()
  const origen = db.tiposArea.find((t) => t.num === Number(num)) ?? noEncontrado()
  const nombre = (datos.nombre || origen.nombre).trim()
  if (db.tiposArea.some((t) => t.organizacion === 1 && t.nombre.toLowerCase() === nombre.toLowerCase())) {
    throw new ApiError('La API respondió con el estado 400.', 400, { nombre: ['Ya existe un tipo de área con ese nombre.'] })
  }
  const nuevo = Math.max(0, ...db.tiposArea.map((t) => t.num)) + 1
  const copiaTipo = {
    num: nuevo, organizacion: 1, organizacion_nombre: 'Grupo Altamira', global: false,
    activo: true, nombre, descripcion: origen.descripcion,
    rangos: normalizarRangos(origen.rangos, nuevo),
  }
  db.tiposArea.push(copiaTipo)
  return copia(tipoConResumen(copiaTipo))
}

export async function alcanceTipoArea(num, rangos) {
  await esperar()
  const tipo = db.tiposArea.find((t) => t.num === Number(num)) ?? noEncontrado()
  const elegidos = rangos ?? tipo.rangos
  let areas = 0
  let dispositivos = 0
  let umbrales = 0
  let personalizados = 0
  const vistos = new Set()
  for (const area of db.areas.filter((a) => a.tipo === tipo.num)) {
    const plan = planDeTipo(area, elegidos)
    if (plan.cambios.length) areas += 1
    umbrales += plan.cambios.length
    personalizados += plan.personalizados
    for (const pk of plan.dispositivos) {
      if (vistos.has(pk)) continue
      vistos.add(pk)
      dispositivos += 1
    }
  }
  return { tipo: tipo.num, tipo_area_nombre: tipo.nombre, areas, dispositivos, umbrales, personalizados }
}

export async function alcanceAreaTipo(num, tipoNum) {
  await esperar()
  const area = db.areas.find((a) => a.num === Number(num)) ?? noEncontrado()
  const tipo = db.tiposArea.find((t) => t.num === Number(tipoNum)) ?? noEncontrado()
  const plan = planDeTipo(area, tipo.rangos)
  return {
    tipo: tipo.num, tipo_area_nombre: tipo.nombre,
    areas: plan.cambios.length ? 1 : 0,
    dispositivos: plan.dispositivos.length,
    umbrales: plan.cambios.length,
    personalizados: plan.personalizados,
  }
}

// Un área con dispositivos o usuarios no se puede borrar (409), como en la API.
export async function eliminarArea(num) {
  await esperar()
  const i = db.areas.findIndex((x) => x.num === Number(num))
  if (i < 0) noEncontrado()
  const n = Number(num)
  if (db.dispositivos.some((d) => d.area === n) || db.usuarios.some((u) => u.area === n)) {
    throw new ApiError('La API respondió con el estado 409.', 409)
  }
  db.areas.splice(i, 1)
  return null
}
// Los encargados deben ser del área: al mover se quitan los de otras áreas. Devuelve si hubo cambio.
function moverDispositivo(d, destino) {
  if (d.area === destino.num) return false
  const anterior = db.areas.find((a) => a.num === d.area)
  if (anterior?.puente_nico === d.num) anterior.puente_nico = null
  d.area = destino.num
  d.encargados = (d.encargados ?? []).filter(
    (uid) => db.usuarios.find((u) => u.num === uid)?.area === destino.num,
  )
  d.operador = d.encargados[0] ?? null
  aplicarTipo(destino)
  return true
}
// Mueve varios dispositivos a un área de una vez (POST /areas/{num}/asignar-dispositivos/).
export async function asignarDispositivosArea(num, dispositivos) {
  await esperar()
  const area = db.areas.find((a) => a.num === Number(num)) ?? noEncontrado()
  if (!Array.isArray(dispositivos) || !dispositivos.length) {
    throw new ApiError('La API respondió con el estado 400.', 400, {
      dispositivos: ['Envía una lista con al menos un dispositivo.'],
    })
  }
  const nums = []
  for (const valor of dispositivos) {
    const n = Number(valor)
    if (!Number.isInteger(n) || typeof valor === 'boolean') {
      throw new ApiError('La API respondió con el estado 400.', 400, {
        dispositivos: ['Envía números de dispositivo válidos.'],
      })
    }
    if (!nums.includes(n)) nums.push(n)
  }
  const movidos = nums.map((n) => db.dispositivos.find((d) => d.num === n) ?? noEncontrado())
  for (const d of movidos) moverDispositivo(d, area)
  return copia({ area: area.num, dispositivos: movidos.map(conEncargados) })
}
export async function usuarios() {
  await esperar()
  return pagina(copia(db.usuarios))
}
export async function crearUsuario(datos) {
  await esperar()
  const nuevo = {
    num: Math.max(...db.usuarios.map((u) => u.num)) + 1, organizacion: 1, estado_usuario: 'ACT',
    segundo_apellido: '', telefono: '', ultimo_acceso: null, fecha_registro: new Date().toISOString(),
    ...datos,
  }
  delete nuevo.password
  db.usuarios.push(nuevo)
  return copia(nuevo)
}
export async function actualizarUsuario(num, cambios) {
  await esperar()
  const u = db.usuarios.find((x) => x.num === num) ?? noEncontrado()
  Object.assign(u, cambios)
  return copia(u)
}
// POST /usuarios/lote/: las cuentas que no se pueden cambiar se omiten con su motivo.
export async function loteUsuarios({ accion, usuarios: nums, area }) {
  await esperar()
  const yo = cuentaDeSesion()
  const destino = area == null ? null : (db.areas.find((a) => a.num === Number(area)) ?? noEncontrado())
  const motivo = (u) => {
    if (accion === 'activar') return u.estado_usuario === 'ACT' ? 'La cuenta ya está activa.' : null
    if (accion === 'desactivar') {
      if (u.num === yo.num) return 'No puedes desactivar tu propia cuenta.'
      return u.estado_usuario === 'INA' ? 'La cuenta ya está inactiva.' : null
    }
    if (u.area === (destino?.num ?? null)) return destino ? `Ya está en ${destino.nombre}.` : 'Ya tiene todas las áreas.'
    return !destino && ['SUPER', 'OPER'].includes(u.rol) ? 'Este rol requiere un área.' : null
  }
  const elegidos = nums.map((n) => db.usuarios.find((u) => u.num === n) ?? noEncontrado())
  const omitidos = elegidos
    .map((u) => ({ num: u.num, nombre: nombresUsuario(u), motivo: motivo(u) }))
    .filter((o) => o.motivo)
  const cambian = elegidos.filter((u) => !omitidos.some((o) => o.num === u.num))
  for (const u of cambian) {
    if (accion === 'cambiar_area') u.area = destino?.num ?? null
    else u.estado_usuario = accion === 'activar' ? 'ACT' : 'INA'
  }
  return copia({ accion, hechos: cambian.map((u) => u.num), omitidos, usuarios: cambian })
}

// Dispositivos
const nombresUsuario = (u) => `${u.nombre} ${u.primer_apellido}`.trim()
const conEncargados = (dispositivo) => {
  const encargados = (dispositivo.encargados ?? [])
    .map((num) => db.usuarios.find((u) => u.num === num))
    .filter(Boolean)
    .map((u) => ({
      num: u.num,
      nombre: nombresUsuario(u),
      foto_url: u.foto_url ?? null,
      rol: u.rol,
    }))
  const primero = encargados[0] ?? null
  return {
    ...dispositivo,
    encargados,
    operador: primero?.num ?? null,
    operador_nombre: primero?.nombre ?? '',
    operador_foto: primero?.foto_url ?? null,
  }
}
const errorEncargados = (clave, mensaje) => {
  throw new ApiError('La API respondió con el estado 400.', 400, { [clave]: [mensaje] })
}
const validarEncargados = (valores, area, clave) => {
  if (!Array.isArray(valores)) errorEncargados(clave, 'Envía una lista de números de usuario.')
  const nums = []
  for (const valor of valores) {
    const n = Number(valor)
    if (!Number.isInteger(n) || typeof valor === 'boolean') {
      errorEncargados(clave, 'Envía números de usuario válidos.')
    }
    if (!nums.includes(n)) nums.push(n)
  }
  for (const num of nums) {
    const usuario = db.usuarios.find((u) => u.num === num)
    if (!usuario) errorEncargados(clave, 'Algún usuario no existe.')
    if (!['OPER', 'SUPER'].includes(usuario.rol)) {
      errorEncargados(clave, 'El usuario debe ser operador o supervisor.')
    }
    if (usuario.estado_usuario !== 'ACT') errorEncargados(clave, 'El encargado no está activo.')
    if (usuario.organizacion !== 1) {
      errorEncargados(clave, 'El encargado no pertenece a la organización.')
    }
    if (usuario.area !== area) errorEncargados(clave, 'El encargado no pertenece al área del dispositivo.')
  }
  return nums
}

export async function dispositivos() {
  await esperar()
  iniciarVivo()
  return pagina(copia(db.dispositivos.map(conEncargados)))
}
export async function dispositivo(num) {
  await esperar()
  iniciarVivo()
  const dispositivo = db.dispositivos.find((d) => d.num === Number(num)) ?? noEncontrado()
  return copia(conEncargados(dispositivo))
}
// POST /dispositivos/lote/: mover de área o asignar encargados; los que ya estaban así se omiten.
export async function loteDispositivos({ accion, dispositivos: nums, area, encargados, modo = 'agregar' }) {
  await esperar()
  const elegidos = nums.map((n) => db.dispositivos.find((d) => d.num === n) ?? noEncontrado())
  const omitidos = []
  const omitir = (d, motivo) => omitidos.push({ num: d.num, nombre: d.nombre, motivo })
  if (accion === 'mover_area') {
    const destino = db.areas.find((a) => a.num === Number(area)) ?? noEncontrado()
    for (const d of elegidos) if (!moverDispositivo(d, destino)) omitir(d, `Ya está en ${destino.nombre}.`)
  } else {
    for (const d of elegidos) validarEncargados(encargados, d.area, 'encargados')
    for (const d of elegidos) {
      const antes = d.encargados ?? []
      const despues = modo === 'reemplazar' ? encargados : [...new Set([...antes, ...encargados])]
      if (despues.length === antes.length && despues.every((n) => antes.includes(n))) {
        omitir(d, 'Ya tenía esos encargados.')
        continue
      }
      d.encargados = [...despues]
      d.operador = d.encargados[0] ?? null
    }
  }
  const hechos = elegidos.filter((d) => !omitidos.some((o) => o.num === d.num))
  return copia({ accion, hechos: hechos.map((d) => d.num), omitidos, dispositivos: hechos.map(conEncargados) })
}
export async function actualizarSensor(num, cambios) {
  await esperar()
  const s = db.dispositivos.flatMap((d) => d.sensores).find((x) => x.num === Number(num)) ?? noEncontrado()
  Object.assign(s, cambios)
  return copia(s)
}
export async function actualizarDispositivo(num, cambios) {
  await esperar()
  const d = db.dispositivos.find((x) => x.num === Number(num)) ?? noEncontrado()
  if (cambios.area != null) {
    const destino = db.areas.find((a) => a.num === Number(cambios.area))
    if (!destino) throw new ApiError('La API respondió con el estado 400.', 400)
    moverDispositivo(d, destino)
  }
  const tieneEncargados = 'encargados' in cambios
  const tieneOperador = 'operador' in cambios
  if (tieneEncargados && tieneOperador) {
    errorEncargados('encargados', 'Envía encargados u operador, no ambos campos.')
  }
  if (tieneEncargados || tieneOperador) {
    const clave = tieneEncargados ? 'encargados' : 'operador'
    if (clave === 'operador') {
      d.encargados = cambios.operador == null || cambios.operador === ''
        ? []
        : validarEncargados([Number(cambios.operador)], d.area, clave)
    } else {
      d.encargados = validarEncargados(cambios.encargados, d.area, clave)
    }
  }
  d.operador = (d.encargados ?? [])[0] ?? null
  if (cambios.intervalo_muestreo_seg != null) {
    const s = Number(cambios.intervalo_muestreo_seg)
    if (!(s >= 5 && s <= 120)) {
      throw new ApiError('La API respondió con el estado 400.', 400)
    }
    d.intervalo_muestreo_seg = s
  }
  if (cambios.estado_dispositivo != null) d.estado_dispositivo = cambios.estado_dispositivo
  if (cambios.nombre != null) {
    const nombre = String(cambios.nombre).trim()
    if (!nombre) throw new ApiError('La API respondió con el estado 400.', 400, { nombre: ['Este campo no puede estar vacío.'] })
    d.nombre = nombre
  }
  return copia(conEncargados(d))
}
export async function ultimasLecturas(num) {
  await esperar()
  // Revisión de estados: ?nico=sin-lecturas deja el resumen sin datos.
  if (new URLSearchParams(busquedaReal()).get('nico') === 'sin-lecturas') return []
  iniciarVivo()
  return copia(db.ultimas[Number(num)] ?? noEncontrado())
}
export async function ultimasLecturasAlcance({ dispositivo } = {}) {
  await esperar()
  iniciarVivo()
  return copia(
    db.dispositivos
      .filter((d) => !dispositivo || d.num === Number(dispositivo))
      .flatMap((d) => (db.ultimas[d.num] ?? []).map((l) => ({ ...l, dispositivo: d.num }))),
  )
}

// Umbrales
function conOrigen(u) {
  const dispositivo = db.dispositivos.find((d) => d.num === u.dispositivo)
  const area = db.areas.find((a) => a.num === dispositivo?.area)
  const tipo = db.tiposArea.find((t) => t.num === area?.tipo)
  return {
    ...u,
    tipo_area: tipo?.num ?? null,
    tipo_area_nombre: tipo?.nombre ?? '',
    puede_volver: Boolean(tipo?.rangos.some((r) => r.variable === u.variable)),
  }
}
export async function umbrales({ dispositivo } = {}) {
  await esperar()
  return pagina(
    copia(
      db.umbrales
        .filter((u) => !dispositivo || u.dispositivo === Number(dispositivo))
        .map(conOrigen),
    ),
  )
}
export async function guardarUmbral(num, cambios) {
  await esperar()
  const u = db.umbrales.find((x) => x.num === num) ?? noEncontrado()
  const [a, b, c, d] = LIMITES_RANGO.map((k) => Number(cambios[k] ?? u[k]))
  if (!(a <= b && b < c && c <= d)) throw new ApiError('La API respondió con el estado 400.', 400)
  Object.assign(u, cambios, {
    configurado_por: 2,
    personalizado: true,
    fecha_actualizacion: new Date().toISOString(),
  })
  return copia(conOrigen(u))
}
// «Volver a los del tipo»: toma los rangos del tipo del área del dispositivo.
export async function volverUmbralAlTipo(num) {
  await esperar()
  const u = db.umbrales.find((x) => x.num === Number(num)) ?? noEncontrado()
  const dispositivo = db.dispositivos.find((d) => d.num === u.dispositivo)
  const area = db.areas.find((a) => a.num === dispositivo?.area)
  const tipo = db.tiposArea.find((t) => t.num === area?.tipo)
  const rango = tipo?.rangos.find((r) => r.variable === u.variable)
  if (!rango) throw new ApiError('La API respondió con el estado 400.', 400)
  // Solo los cuatro límites: el rango trae su propio `num` y no debe cambiar el del umbral.
  Object.assign(u, {
    peligro_min: rango.peligro_min,
    advertencia_min: rango.advertencia_min,
    advertencia_max: rango.advertencia_max,
    peligro_max: rango.peligro_max,
    configurado_por: 2,
    personalizado: false,
    fecha_actualizacion: new Date().toISOString(),
  })
  return copia(conOrigen(u))
}

// Mediciones
// Las curvas fijas tienen 14 puntos; se estiran a las 24 horas de la serie para no falsear el rango.
function estirar(valores, puntos) {
  return Array.from({ length: puntos }, (_, i) => {
    const t = (i / (puntos - 1)) * (valores.length - 1)
    const a = Math.floor(t)
    const b = Math.min(valores.length - 1, a + 1)
    return valores[a] + (valores[b] - valores[a]) * (t - a)
  })
}
function curva(disp, variable, puntos) {
  const fija = db.CURVAS[`${disp}:${variable}`]
  if (fija) return estirar(fija, puntos)
  const actual = Number(db.ultimas[disp].find((l) => l.variable === variable).valor)
  const amplitud = variable === 'AIRE' ? 95 : variable === 'HUM' ? 5.5 : 2.1
  const fase = disp * 0.7
  return Array.from({ length: puntos }, (_, i) => {
    // Onda amplia con dos picos suaves; el último punto es la lectura actual.
    if (i === puntos - 1) return actual
    const onda = Math.sin(i * 0.55 + fase) * amplitud + Math.sin(i * 0.19 + fase / 2) * amplitud * 0.45
    return Number((actual + onda).toFixed(2))
  })
}
export async function serie({ dispositivo, variable }) {
  await esperar()
  const d = db.dispositivos.find((x) => x.num === Number(dispositivo)) ?? noEncontrado()
  const fin = new Date(d.ultima_conexion).getTime()
  const valores = curva(d.num, variable, 24)
  return valores.map((v, i) => ({
    periodo: new Date(fin - (valores.length - 1 - i) * 3600000).toISOString(),
    promedio: v.toFixed(2), minimo: (v - 0.3).toFixed(2), maximo: (v + 0.3).toFixed(2), muestras: 60,
  }))
}
export async function lecturas({ dispositivo }) {
  await esperar()
  const d = db.dispositivos.find((x) => x.num === Number(dispositivo)) ?? noEncontrado()
  const fin = new Date(d.ultima_conexion).getTime()
  const filas = []
  for (let i = 0; i < 40; i++) {
    const t = fin - i * d.intervalo_muestreo_seg * 1000
    for (const l of db.ultimas[d.num]) {
      const delta = l.variable === 'AIRE' ? Math.round(Math.sin(i) * 4) : Number((i * 0.02).toFixed(2))
      filas.push({
        num: 700000 + d.num * 1000 + i * 3 + filas.length % 3, dispositivo: d.num,
        sensor_num: d.num * 10 + (l.variable === 'AIRE' ? 2 : 0), variable_codigo: l.variable,
        unidad: l.unidad, valor: (Number(l.valor) - delta).toFixed(2),
        fecha_hora: new Date(t).toISOString(), recibida_en: new Date(t + 1200).toISOString(), estabilizada: true,
      })
    }
  }
  return pagina(filas)
}

// Alertas y notificaciones
export async function alertas() {
  await esperar()
  return pagina(copia(db.alertas))
}
// Como la API: la nota (qué se hizo o por qué se descarta) es obligatoria, de 5 a 500 caracteres.
function resolver(num, estado, observaciones) {
  const a = db.alertas.find((x) => x.num === num) ?? noEncontrado()
  if (a.estado !== 'PENDIENTE') throw new ApiError('La API respondió con el estado 409.', 409)
  const nota = String(observaciones ?? '').trim()
  const falta = estado === 'DESCARTADA' ? 'Escribe por qué se descarta la alerta.' : 'Escribe qué se hizo para atender la alerta.'
  const problema = !nota ? falta : nota.length < 5 ? 'Describe con al menos 5 caracteres.' : nota.length > 500 ? 'La nota no puede pasar de 500 caracteres.' : null
  if (problema) throw new ApiError('La API respondió con el estado 400.', 400, { observaciones: [problema] })
  Object.assign(a, { estado, observaciones: nota, atendida_por: 2, fecha_atencion: new Date().toISOString() })
  return copia(a)
}
export async function atenderAlerta(num, { observaciones } = {}) {
  await esperar()
  return resolver(num, 'ATENDIDA', observaciones)
}
export async function descartarAlerta(num, { observaciones } = {}) {
  await esperar()
  return resolver(num, 'DESCARTADA', observaciones)
}
export async function notificaciones() {
  await esperar()
  return pagina(copia(db.notificaciones))
}

// Avisos de la campana (dispositivos, usuarios, reportes, Nico AI) con su marca de leído.
// Paginado como DRF (?page, ?page_size; 50 por página).
export async function avisos({ tipo, no_leidos, page = 1, page_size = 50 } = {}) {
  await esperar()
  const filas = db.avisos
    .filter((a) => (!tipo || a.tipo === tipo) && (!no_leidos || !a.leido))
    .sort((x, y) => (x.fecha_hora < y.fecha_hora ? 1 : -1))
  const [num, tam] = [Number(page), Number(page_size)]
  const desde = (num - 1) * tam
  if (desde > 0 && desde >= filas.length) noEncontrado()
  return {
    count: filas.length,
    next: desde + tam < filas.length ? `/avisos/?page=${num + 1}` : null,
    previous: num > 1 ? `/avisos/?page=${num - 1}` : null,
    results: copia(filas.slice(desde, desde + tam)),
  }
}
export async function conteoAvisos() {
  await esperar()
  return { no_leidos: db.avisos.filter((a) => !a.leido).length }
}
// Alertas leídas por la persona (la API real las guarda en alerta_leida). Sin lista, todas.
export async function marcarAlertasLeidas({ alertas } = {}) {
  await esperar()
  const todos = !alertas?.length
  let marcadas = 0
  for (const a of db.alertas) {
    if (!a.leida && (todos || alertas.includes(a.num))) {
      a.leida = true
      marcadas++
    }
  }
  return { marcadas }
}

export async function marcarAvisosLeidos({ nums } = {}) {
  await esperar()
  const todos = !nums?.length
  let marcados = 0
  for (const a of db.avisos) {
    if (!a.leido && (todos || nums.includes(a.num))) {
      a.leido = true
      marcados++
    }
  }
  return { marcados }
}

// Reportes
const formatoDe = (num) =>
  formatosDatos.find((f) => f.num === Number(num) && f.activo) ?? formatoPredeterminado()

const prepararReporte = (r) => {
  // La primera vez que se consulta se fija la versión del formato, como en la base real.
  if (r.formato == null) {
    const inicial = formatoPredeterminado()
    Object.assign(r, {
      formato: inicial.num,
      formato_nombre: inicial.nombre,
      formato_version: inicial.version,
      formato_conf: copia(inicial.conf),
    })
  }
  const org = db.organizaciones.find((o) => o.num === r.organizacion) ?? db.organizaciones[0]
  const area = db.areas.find((a) => a.num === r.area)
  const formato = r.formato_nombre || formatoDe(r.formato)?.nombre || 'Reporte'
  const lugar = area?.nombre || 'Toda la organización'
  return copia({
    ...r,
    titulo: r.titulo || `${formato} · ${lugar} · ${periodo(r.periodo_inicio, r.periodo_fin)}`,
    estado: r.estado ?? 'LISTO',
    error: r.error ?? null,
    archivado: r.archivado ?? false,
    organizacion_nombre: org?.nombre ?? '',
    organizacion_logo_url: org?.logo_url ?? null,
    organizacion_color: org?.color_reporte ?? null,
    envios: r.envios ?? [],
  })
}

export async function reportes(params = {}) {
  await esperar()
  let lista = db.reportes.map(prepararReporte)
  if (!['1', 'true'].includes(String(params.archivados ?? '').toLowerCase())) {
    lista = lista.filter((r) => !r.archivado)
  }
  if (params.q) {
    // Como la API: sin acentos ni mayúsculas, por formato, área, «Toda la organización»
    // y folio; no por el periodo que muestra la tarjeta.
    const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const q = normalizar(params.q).trim()
    const folio = /^\s*r?[- ]?0*(\d+)\s*$/i.exec(params.q)
    lista = lista.filter((r) => {
      const area = db.areas.find((a) => a.num === r.area)
      const texto = normalizar(
        `${r.cifras?.titulo ?? ''} ${r.formato_nombre ?? ''} ${area?.nombre ?? ''} ${r.area == null ? 'Toda la organización' : ''}`,
      )
      return texto.includes(q) || (folio && r.num === Number(folio[1]))
    })
  }
  if (params.area) {
    const area = Number(params.area)
    lista = lista.filter((r) => r.area === area || (r.areas ?? []).includes(area))
  }
  if (params.formato) lista = lista.filter((r) => r.formato === Number(params.formato))
  if (params.origen) lista = lista.filter((r) => r.origen === params.origen)
  if (params.estado) lista = lista.filter((r) => r.estado === params.estado)
  // Solapamiento con el periodo del reporte; `hasta` es exclusivo, como en el backend.
  if (params.desde) lista = lista.filter((r) => r.periodo_fin > params.desde)
  if (params.hasta) lista = lista.filter((r) => r.periodo_inicio < params.hasta)
  return pagina(lista)
}

export async function archivarReporte(num) {
  await esperar()
  const r = db.reportes.find((x) => x.num === Number(num)) ?? noEncontrado()
  r.archivado = true
  return prepararReporte(r)
}

export async function desarchivarReporte(num) {
  await esperar()
  const r = db.reportes.find((x) => x.num === Number(num)) ?? noEncontrado()
  r.archivado = false
  return prepararReporte(r)
}

// Como el procesador del servidor: el reporte nace GENERANDO, avanza el paso cada 1.5 s y
// queda LISTO a los 6 s.
const procesarEnCola = (reporte) => {
  const actual = () => db.reportes.find((x) => x.num === reporte.num)
  const r = actual()
  if (r) r.paso = 1
  ;[2, 3, 4].forEach((paso, i) => {
    setTimeout(() => {
      const enCurso = actual()
      if (enCurso && enCurso.estado === 'GENERANDO') enCurso.paso = paso
    }, (i + 1) * 1500)
  })
  setTimeout(() => {
    const enCurso = actual()
    if (enCurso && enCurso.estado === 'GENERANDO') {
      enCurso.estado = 'LISTO'
      enCurso.paso = null
    }
  }, 6000)
}

export async function repetirReporte(num, datos) {
  await esperar()
  const original = db.reportes.find((x) => x.num === Number(num)) ?? noEncontrado()
  const nuevo = {
    ...copia(original),
    num: Math.max(...db.reportes.map((r) => r.num)) + 1,
    periodo_inicio: datos.periodo_inicio,
    periodo_fin: datos.periodo_fin,
    estado: 'GENERANDO',
    paso: 1,
    error: null,
    archivado: false,
    fecha_generacion: new Date().toISOString(),
  }
  db.reportes.unshift(nuevo)
  procesarEnCola(nuevo)
  return prepararReporte(nuevo)
}
const prepararProgramacion = (p) => {
  const formato = p.formato ? formatoDe(p.formato) : null
  return copia({
    ...p,
    formato: formato?.num ?? p.formato ?? null,
    formato_nombre: formato?.nombre ?? p.formato_nombre ?? '',
  })
}

export async function programaciones() {
  await esperar()
  return pagina(db.programaciones.map(prepararProgramacion))
}

export async function crearProgramacion(datos) {
  await esperar()
  if (!PUEDEN_EDITAR.includes(rolMock())) throw new ApiError('La API respondió con el estado 403.', 403)
  const formato = datos.formato ? formatoDe(datos.formato) : null
  const nueva = {
    num: Math.max(...db.programaciones.map((p) => p.num)) + 1,
    organizacion: 1,
    area: datos.area ? Number(datos.area) : null,
    areas: [],
    creada_por: USUARIO_POR_ROL[rolMock()] ?? 2,
    formato: formato?.num ?? null,
    formato_nombre: formato?.nombre ?? '',
    frecuencia: datos.frecuencia,
    hora: datos.hora || '08:00:00',
    dia_semana: datos.frecuencia === 'SEMANAL' ? Number(datos.dia_semana) : null,
    dia_mes: datos.frecuencia === 'MENSUAL' ? Number(datos.dia_mes) : null,
    destinatarios: [...datos.destinatarios],
    activa: true,
    proxima_ejecucion: new Date(Date.now() + 86400000).toISOString(),
    ultima_ejecucion: null,
    fecha_creacion: new Date().toISOString(),
  }
  db.programaciones.push(nueva)
  return prepararProgramacion(nueva)
}

export async function actualizarProgramacion(num, cambios) {
  await esperar()
  if (!PUEDEN_EDITAR.includes(rolMock())) throw new ApiError('La API respondió con el estado 403.', 403)
  const p = db.programaciones.find((x) => x.num === Number(num)) ?? noEncontrado()
  if (cambios.formato !== undefined) {
    const formato = cambios.formato ? formatoDe(cambios.formato) : null
    p.formato = formato?.num ?? null
    p.formato_nombre = formato?.nombre ?? ''
  }
  for (const campo of ['frecuencia', 'hora', 'dia_semana', 'dia_mes', 'destinatarios', 'activa']) {
    if (cambios[campo] !== undefined) p[campo] = cambios[campo]
  }
  if (p.frecuencia !== 'SEMANAL') p.dia_semana = null
  if (p.frecuencia !== 'MENSUAL') p.dia_mes = null
  if (cambios.activa === true) p.proxima_ejecucion = new Date(Date.now() + 86400000).toISOString()
  return prepararProgramacion(p)
}

export async function probarProgramacion(num) {
  await esperar()
  if (!PUEDEN_EDITAR.includes(rolMock())) throw new ApiError('La API respondió con el estado 403.', 403)
  const p = db.programaciones.find((x) => x.num === Number(num)) ?? noEncontrado()
  const base = db.reportes.find((r) => r.area === p.area) ?? db.reportes[0]
  const formato = p.formato ? formatoDe(p.formato) : formatoPredeterminado()
  return copia({
    ...base,
    num: Math.max(...db.reportes.map((r) => r.num)) + 1,
    area: p.area,
    areas: [],
    origen: 'PROGRAMADO',
    formato: formato.num,
    formato_nombre: formato.nombre,
    formato_version: formato.version,
    formato_conf: formato.conf,
    periodo_inicio: new Date(Date.now() - 86400000).toISOString(),
    periodo_fin: new Date().toISOString(),
    fecha_generacion: new Date().toISOString(),
  })
}

// Título del alcance con las mismas reglas que servicios.texto_alcance.
function nombreAlcance(numeros) {
  const lista = [...new Set(numeros.map(Number))]
  if (!lista.length) return 'Toda la organización'
  const nombres = db.areas
    .filter((a) => lista.includes(a.num))
    .map((a) => a.nombre)
    .sort((a, b) => a.localeCompare(b, 'es'))
  if (nombres.length > 3) return `${nombres.length} áreas`
  if (nombres.length === 3) return `${nombres[0]}, ${nombres[1]} y ${nombres[2]}`
  if (nombres.length === 2) return `${nombres[0]} y ${nombres[1]}`
  return nombres[0]
}

const NOMBRES_VARIABLE = { TEMP: 'Temperatura', HUM: 'Humedad relativa', AIRE: 'Calidad del aire' }

function completarCifrasNuevas(cifras, dispositivos) {
  const variables = Object.entries(cifras.variables ?? {})
  const alertas = cifras.alertas?.total ?? 0
  const porDispositivo = Object.entries(cifras.dispositivos ?? {}).map(([codigo], i) => {
    const equipo = dispositivos.find((d) => d.codigo_mqtt === codigo)
    const fila = { codigo, nombre: equipo?.nombre ?? codigo, area: equipo?.area_nombre ?? '' }
    for (const [variable, info] of variables) {
      const dec = variable === 'AIRE' ? 0 : 1
      fila[variable] = {
        minimo: +(info.promedio - (i + 1) * 0.3).toFixed(dec),
        promedio: info.promedio,
        maximo: +(info.promedio + (i + 1) * 0.4).toFixed(dec),
      }
    }
    return fila
  })
  return {
    cumplimiento: Object.fromEntries(
      variables.map(([variable, info]) => [
        variable,
        {
          dentro_pct: +(100 - (cifras.alertas?.por_variable?.[variable] ?? 0) * 1.5).toFixed(1),
          fuera_min: +((cifras.alertas?.por_variable?.[variable] ?? 0) * 3.5).toFixed(1),
          lecturas: info.muestras,
        },
      ]),
    ),
    comparativo: {
      periodo: cifras.periodo,
      variables: variables.map(([variable, info], i) => {
        const anterior = +(info.promedio - 0.4 * (i + 1)).toFixed(variable === 'AIRE' ? 0 : 1)
        const cambio = +(info.promedio - anterior).toFixed(variable === 'AIRE' ? 0 : 1)
        return {
          variable,
          nombre: info.nombre,
          unidad: info.unidad,
          promedio: info.promedio,
          minimo: info.minimo,
          maximo: info.maximo,
          promedio_previo: anterior,
          minimo_previo: info.minimo,
          maximo_previo: info.maximo,
          dif_promedio: cambio,
          dif_promedio_pct: anterior ? +((cambio / anterior) * 100).toFixed(1) : null,
          mejora: cambio <= 0,
        }
      }),
      alertas: {
        total: alertas,
        total_previo: alertas + 2,
        diferencia: -2,
        diferencia_pct: alertas ? +((-2 / (alertas + 2)) * 100).toFixed(1) : null,
        mejora: true,
      },
    },
    por_dispositivo: porDispositivo,
    gestion_alertas: {
      estados: {
        ATENDIDA: Math.max(0, alertas - 1),
        DESCARTADA: 1,
        PENDIENTE: 1,
      },
      total: alertas + 1,
      tiempo_medio_min: 24.5,
      responsables: [{ usuario: 'Ana López', total: Math.max(1, alertas - 1) }],
    },
    disponibilidad: Object.fromEntries(
      porDispositivo.map((fila) => [
        fila.codigo,
        {
          nombre: fila.nombre,
          area: fila.area,
          pct: 98.4,
          recibidas: 850,
          esperadas: 864,
          huecos: [{ inicio: cifras.periodo?.inicio, minutos: 12 }],
        },
      ]),
    ),
    incidentes: porDispositivo.length
      ? [
          {
            dispositivo: porDispositivo[0].nombre,
            dispositivo_codigo: porDispositivo[0].codigo,
            area: porDispositivo[0].area,
            variable: variables[0]?.[0] ?? 'TEMP',
            variable_nombre: NOMBRES_VARIABLE[variables[0]?.[0]] ?? 'Temperatura',
            inicio: cifras.periodo?.inicio,
            duracion_min: 42,
            valor_pico: variables[0]?.[1]?.maximo ?? 0,
            nivel: 'ADVERTENCIA',
          },
        ]
      : [],
    observaciones: porDispositivo.length
      ? [
          {
            fecha: cifras.periodo?.inicio,
            dispositivo: porDispositivo[0].nombre,
            dispositivo_codigo: porDispositivo[0].codigo,
            area: porDispositivo[0].area,
            variable: variables[0]?.[1]?.nombre ?? 'Temperatura',
            variable_codigo: variables[0]?.[0] ?? 'TEMP',
            variable_nombre: NOMBRES_VARIABLE[variables[0]?.[0]] ?? 'Temperatura',
            usuario: 'Ana López',
            texto: 'Se revisó el área y se cerró la puerta del andén.',
          },
        ]
      : [],
  }
}

function cifrasDeVista(numeros, desde, hasta) {
  const dias = Math.max(1, Math.round((new Date(hasta) - new Date(desde)) / 86400000))
  const fin = new Date(hasta)
  fin.setDate(fin.getDate() - 1)
  const cifras = cifrasSimuladas(dias, 0, fin)
  const dispositivos = db.dispositivos.filter((d) => !numeros.length || numeros.includes(d.area))
  cifras.alcance = nombreAlcance(numeros)
  cifras.periodo = { inicio: desde, fin: hasta }
  cifras.dispositivos = Object.fromEntries(
    dispositivos.map((d) => [
      d.codigo_mqtt,
      { nombre: d.nombre, area: db.areas.find((a) => a.num === d.area)?.nombre ?? '' },
    ]),
  )
  const equipos = dispositivos.map((d) => ({ ...d, area_nombre: db.areas.find((a) => a.num === d.area)?.nombre ?? '' }))
  Object.assign(cifras, completarCifrasNuevas(cifras, equipos))
  return cifras
}

export async function vistaPreviaReporte({ areas = [], desde, hasta }) {
  await esperar()
  if (!PUEDEN_REPORTES.includes(rolMock())) throw new ApiError('La API respondió con el estado 403.', 403)
  const inicio = new Date(desde)
  const final = new Date(hasta)
  const dias = (final - inicio) / 86400000
  if (!(dias > 0)) {
    throw new ApiError('La API respondió con el estado 400.', 400, {
      desde: ['Debe ser anterior al fin del periodo.'],
    })
  }
  if (dias > 31) {
    throw new ApiError('La API respondió con el estado 400.', 400, {
      hasta: ['El periodo no puede durar más de 31 días.'],
    })
  }
  const numeros = [...new Set(areas.map(Number))]
  if (numeros.some((num) => !db.areas.some((a) => a.num === num))) {
    throw new ApiError('La API respondió con el estado 400.', 400, {
      areas: ['Hay áreas que no existen o no están a su alcance.'],
    })
  }
  const alcance = numeros.length
    ? numeros
    : rolMock() !== 'ADMIN' && cuentaDeSesion().area
      ? [cuentaDeSesion().area]
      : []
  return { cifras: cifrasDeVista(alcance, desde, hasta), areas: alcance }
}

export async function crearReporte({ area, areas = [], formato, periodo_inicio, periodo_fin }) {
  await esperar()
  if (!PUEDEN_REPORTES.includes(rolMock())) throw new ApiError('La API respondió con el estado 403.', 403)
  const pedidas = areas.length ? areas.map(Number) : area ? [Number(area)] : []
  // Como la API: sin alcance explícito, un usuario con área reporta solo su área.
  const numeros = pedidas.length
    ? pedidas
    : rolMock() !== 'ADMIN' && cuentaDeSesion().area
      ? [cuentaDeSesion().area]
      : []
  const base = db.reportes.find((r) => r.area === numeros[0]) ?? db.reportes[0]
  const elegido = formatoDe(formato ?? formatoPredeterminado().num)
  // Las mismas cifras que muestra la vista previa para este alcance y periodo.
  const cifras = cifrasDeVista(numeros, periodo_inicio, periodo_fin)
  const nombres = Object.fromEntries(db.dispositivos.map((d) => [d.codigo_mqtt, d.nombre]))
  const nuevo = {
    ...copia(base), num: Math.max(...db.reportes.map((r) => r.num)) + 1,
    area: numeros.length === 1 ? numeros[0] : null,
    areas: numeros.length > 1 ? numeros : [],
    generado_por: 2, origen: 'MANUAL', periodo_inicio, periodo_fin, fecha_generacion: new Date().toISOString(),
    cifras: cifrasHoja(cifras, { area: cifras.alcance, nombres }),
    contenido: base.contenido,
    formato: elegido.num, formato_nombre: elegido.nombre, formato_version: elegido.version, formato_conf: elegido.conf,
    estado: 'GENERANDO', paso: 1, error: null, archivado: false,
  }
  db.reportes.unshift(nuevo)
  procesarEnCola(nuevo)
  return prepararReporte(nuevo)
}
export async function cambiarFormatoReporte(num, formato) {
  await esperar()
  const r = db.reportes.find((x) => x.num === Number(num)) ?? noEncontrado()
  const elegido = formatoDe(formato)
  Object.assign(r, {
    formato: elegido.num,
    formato_nombre: elegido.nombre,
    formato_version: elegido.version,
    formato_conf: elegido.conf,
  })
  return prepararReporte(r)
}
export async function descargarReporte() {
  await esperar()
  return new Blob(['%PDF-1.4\n% Reporte simulado de Núcleo\n'], { type: 'application/pdf' })
}

export async function descargarReporteCsv() {
  await esperar()
  const filas = [
    'Fecha y hora local,Dispositivo,Área,Variable,Valor,Unidad,Estabilizada',
    '2026-11-20 10:00:00,Núcleo T-01,Moldeo,Temperatura,23.60,°C,Sí',
    '2026-11-20 10:00:00,Núcleo T-01,Moldeo,Humedad relativa,46.00,%HR,Sí',
  ]
  return new Blob([`\ufeff${filas.join('\n')}\n`], { type: 'text/csv;charset=utf-8' })
}

// Formatos de reporte
const PUEDEN_EDITAR = ['ADMIN', 'SUPER']
const formatoSalida = (f) => {
  const { versiones: _versiones, ...resto } = f
  return copia(resto)
}
const nombreLibre = (base) => {
  const usados = new Set(formatosDatos.map((f) => f.nombre))
  if (!usados.has(base)) return base
  let n = 2
  while (usados.has(`${base} (${n})`)) n++
  return `${base} (${n})`
}

export async function formatos({ archivados = false } = {}) {
  await esperar()
  const visibles = formatosDatos.filter(
    (f) => f.es_plantilla || archivados || f.activo,
  )
  return pagina(visibles.map(formatoSalida))
}
export async function crearFormato({ nombre, conf }) {
  await esperar()
  if (!PUEDEN_EDITAR.includes(rolMock())) throw new ApiError('La API respondió con el estado 403.', 403)
  const nuevo = {
    num: Math.max(...formatosDatos.map((f) => f.num)) + 1,
    nombre,
    plantilla: '',
    predeterminado: false,
    activo: true,
    es_plantilla: false,
    version: 1,
    conf,
    creado_por_nombre: 'Ana López',
    areas_predeterminado: [],
    versiones: [{ numero: 1, fecha: new Date().toISOString(), creada_por_nombre: 'Ana López' }],
  }
  formatosDatos.push(nuevo)
  return formatoSalida(nuevo)
}
export async function actualizarFormato(num, cambios) {
  await esperar()
  if (!PUEDEN_EDITAR.includes(rolMock())) throw new ApiError('La API respondió con el estado 403.', 403)
  const f = formatosDatos.find((x) => x.num === Number(num)) ?? noEncontrado()
  if (f.es_plantilla) throw new ApiError('La API respondió con el estado 403.', 403)
  if (cambios.nombre != null) f.nombre = cambios.nombre
  if (cambios.conf != null) {
    f.conf = cambios.conf
    f.version += 1
    f.versiones.push({ numero: f.version, fecha: new Date().toISOString(), creada_por_nombre: 'Ana López' })
  }
  return formatoSalida(f)
}
export async function archivarFormato(num) {
  await esperar()
  if (!PUEDEN_EDITAR.includes(rolMock())) throw new ApiError('La API respondió con el estado 403.', 403)
  const f = formatosDatos.find((x) => x.num === Number(num)) ?? noEncontrado()
  if (f.es_plantilla) throw new ApiError('La API respondió con el estado 403.', 403)
  f.activo = false
  f.predeterminado = false
  f.areas_predeterminado = []
  return null
}
export async function duplicarFormato(num, { nombre } = {}) {
  await esperar()
  if (!PUEDEN_EDITAR.includes(rolMock())) throw new ApiError('La API respondió con el estado 403.', 403)
  const original = formatosDatos.find((x) => x.num === Number(num)) ?? noEncontrado()
  const copiaFormato = {
    num: Math.max(...formatosDatos.map((f) => f.num)) + 1,
    nombre: nombreLibre(nombre || `Copia de ${original.nombre}`),
    plantilla: '',
    predeterminado: false,
    activo: true,
    es_plantilla: false,
    version: 1,
    conf: copia(original.conf),
    creado_por_nombre: 'Ana López',
    areas_predeterminado: [],
    versiones: [{ numero: 1, fecha: new Date().toISOString(), creada_por_nombre: 'Ana López' }],
  }
  formatosDatos.push(copiaFormato)
  return formatoSalida(copiaFormato)
}
export async function predeterminadoFormato(num) {
  await esperar()
  if (!PUEDEN_EDITAR.includes(rolMock())) throw new ApiError('La API respondió con el estado 403.', 403)
  const f = formatosDatos.find((x) => x.num === Number(num)) ?? noEncontrado()
  if (f.es_plantilla) throw new ApiError('La API respondió con el estado 403.', 403)
  for (const otro of formatosDatos) if (!otro.es_plantilla) otro.predeterminado = false
  f.predeterminado = true
  return formatoSalida(f)
}
export async function areasFormato(num, areas) {
  await esperar()
  if (!PUEDEN_EDITAR.includes(rolMock())) throw new ApiError('La API respondió con el estado 403.', 403)
  const f = formatosDatos.find((x) => x.num === Number(num)) ?? noEncontrado()
  if (f.es_plantilla) throw new ApiError('La API respondió con el estado 403.', 403)
  for (const otro of formatosDatos) {
    if (otro !== f) {
      otro.areas_predeterminado = otro.areas_predeterminado.filter(
        (area) => !areas.includes(area),
      )
    }
  }
  f.areas_predeterminado = areas
  return formatoSalida(f)
}
export async function versionesFormato(num) {
  await esperar()
  const f = formatosDatos.find((x) => x.num === Number(num)) ?? noEncontrado()
  return copia(f.versiones)
}

// Sugerencias del chat: las de escritura (vacías en el mock) y las 4 del inicio, con los
// datos reales del dispositivo y su área.
export async function sugerenciasAgente(dispositivo) {
  await esperar()
  const d = db.dispositivos.find((x) => x.num === Number(dispositivo)) ?? db.dispositivos[0]
  const area = db.areas.find((a) => a.num === d.area)
  const nombreArea = area?.nombre ?? 'tu área'
  const equipos = db.dispositivos.filter((x) => x.area === d.area)
  const alertas = db.alertas.filter((a) => equipos.some((e) => e.num === a.dispositivo))
  const pendientes = alertas.filter((a) => a.estado === 'PENDIENTE').length
  const inicio = []
  inicio.push(
    pendientes
      ? {
          icono: 'bell',
          titulo: 'Alertas pendientes',
          texto: `${pendientes === 1 ? 'Queda' : 'Quedan'} ${pendientes} alerta${pendientes === 1 ? '' : 's'} sin atender en ${nombreArea}`,
        }
      : { icono: 'bell', titulo: 'Alertas del área', texto: `¿Hubo alertas este mes en ${nombreArea}?` },
  )
  const sinConexion = equipos.find((e) => e.estado_dispositivo !== 'LINEA')
  inicio.push(
    sinConexion
      ? { icono: 'wifi-off', titulo: 'Equipo sin conexión', texto: `¿Desde cuándo ${sinConexion.nombre} está sin conexión?` }
      : { icono: 'signal', titulo: 'Conexión del área', texto: `¿Qué dispositivos están en línea en ${nombreArea}?` },
  )
  const porVariable = alertas.reduce((total, a) => ({ ...total, [a.variable]: (total[a.variable] ?? 0) + 1 }), {})
  const variable = Object.entries(porVariable).sort((a, b) => b[1] - a[1])[0]?.[0]
  inicio.push(
    variable
      ? {
          icono: 'activity',
          titulo: 'Variable con más alertas',
          texto: `¿Cuántas alertas de ${NOMBRES_VARIABLE[variable]?.toLowerCase() ?? variable} hubo este mes en ${nombreArea}?`,
        }
      : { icono: 'activity', titulo: 'Lecturas del área', texto: `¿Cómo estuvo la temperatura este mes en ${nombreArea}?` },
  )
  const mes = new Date().getMonth()
  const reporte = db.reportes.find(
    (r) => r.area === d.area && new Date(r.periodo_inicio).getMonth() === mes,
  )
  inicio.push({
    icono: 'file-text',
    titulo: 'Reporte del mes',
    texto: reporte ? `¿Cómo salió el reporte de este mes de ${nombreArea}?` : `Genera el reporte de este mes de ${nombreArea}`,
  })
  return { activas: false, maximo: 6, sugerencias: [], inicio }
}
// Estado del alcance de Nico en el mock: el ESP de Nico del área y su conexión.
export async function estadoAgente({ alcance = 'DISPOSITIVO', area = null } = {}) {
  await esperar()
  const base = { puente: false, activos: [], disponibles: [], exige_puente: false }
  if (alcance === 'DISPOSITIVO') {
    // Revisión de estados: ?nico=pruebas simula el modo de pruebas del administrador y
    // ?nico=sin-puente el ESP32 puente desconectado.
    const modo = new URLSearchParams(busquedaReal()).get('nico')
    if (modo === 'pruebas') {
      return {
        ...base,
        puente: true,
        disponibles: db.dispositivos.map((d) => d.num),
        exige_puente: true,
      }
    }
    if (modo === 'sin-puente') {
      return {
        ...base,
        puente: true,
        exige_puente: true,
        motivo: 'El equipo puente está desconectado. Como administrador puedes probar a Nico; los demás usuarios no podrán usarlo hasta que vuelva.',
      }
    }
    return base
  }
  if (['ADMIN', 'ADMINPLAT'].includes(rolMock())) return { ...base, disponible: true, motivo: '' }
  const areas = alcance === 'ORGANIZACION' ? db.areas : db.areas.filter((a) => a.num === Number(area))
  if (alcance === 'AREA' && !areas.length) return { ...base, disponible: false, motivo: 'El área no existe.' }
  const candidatas = areas.map((a) => ({ area: a, dispositivo: db.dispositivos.find((d) => d.num === a.puente_nico) }))
  const activa = candidatas.find((c) => c.dispositivo?.puente_ia && c.dispositivo.estado_dispositivo === 'LINEA')
  if (activa) return { ...base, disponible: true, motivo: '' }
  const primera = candidatas[0]
  const motivo = primera?.dispositivo?.puente_ia
    ? `El ESP de Nico de ${primera.area.nombre} está sin conexión.`
    : `Esta área no tiene un ESP de Nico asignado. Pídele a un administrador que lo elija en Organización.`
  return { ...base, disponible: false, motivo }
}

export async function preguntarAgente(pregunta, dispositivo, { alcance = 'DISPOSITIVO', area = null } = {}) {
  await esperar()
  if (new URLSearchParams(busquedaReal()).get('agente') === 'caido') {
    throw new ApiError('La API respondió con el estado 503.', 503)
  }
  const d = db.dispositivos.find((x) => x.num === Number(dispositivo)) ?? db.dispositivos[4]
  const t = pregunta.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (alcance === 'AREA' || alcance === 'ORGANIZACION') {
    const equipos = alcance === 'AREA'
      ? db.dispositivos.filter((x) => x.area === Number(area))
      : db.dispositivos
    const areaAlcance = db.areas.find((a) => a.num === Number(area))
    const nombreAlcance = alcance === 'AREA' ? areaAlcance?.nombre ?? 'tu área' : 'Toda la organización'
    const codigo = /temperatura/.test(t) ? 'TEMP' : /aire/.test(t) ? 'AIRE' : 'HUM'
    const lecturas = equipos.flatMap((e) => db.ultimas[e.num] ?? []).filter((l) => l.variable === codigo)
    const promedio = lecturas.reduce((total, l) => total + Number(l.valor), 0) / (lecturas.length || 1)
    const unidad = UNIDAD_VAR[codigo]
    return {
      texto: `Esta semana, la ${codigo === 'TEMP' ? 'temperatura' : codigo === 'AIRE' ? 'calidad del aire' : 'humedad'} de ${nombreAlcance} promedió ${promedio.toFixed(codigo === 'AIRE' ? 0 : 1)} ${unidad}.`,
      fuente: {
        lecturas: lecturas.length * 120,
        desde: db.hace(7 * 86400),
        hasta: new Date().toISOString(),
        dispositivo: null,
        area: alcance === 'AREA' ? Number(area) : null,
        alcance: nombreAlcance,
      },
    }
  }
  if (/(alertas?|avisos?) pendientes|que alertas|alertas tengo|hay alertas/.test(t)) {
    const pendientes = db.alertas.filter((a) => a.estado === 'PENDIENTE')
    return {
      texto: pendientes.length
        ? `Hay ${pendientes.length} alerta${pendientes.length === 1 ? '' : 's'} pendiente${pendientes.length === 1 ? '' : 's'}. Las más recientes: ${pendientes.map((a) => `${a.nivel.toLowerCase()} por ${NOMBRES_VARIABLE[a.variable]?.toLowerCase() ?? a.variable} en ${a.dispositivo_nombre}`).join('; ')}.`
        : 'No hay alertas pendientes.',
      alertas: pendientes.map((a) => ({
        num: a.num,
        nivel: a.nivel,
        variable: NOMBRES_VARIABLE[a.variable] ?? a.variable,
        dispositivo: a.dispositivo_nombre,
        area: db.areas.find((x) => x.num === db.dispositivos.find((e) => e.num === a.dispositivo)?.area)?.nombre ?? '',
        fecha: a.fecha_hora,
        valor: Number(a.lectura_valor),
        unidad: a.unidad,
      })),
    }
  }
  if (/(compara|comparativ|cooperativa|versus|contra)/.test(t)) return comparativaSimulada(d, t)
  if (/(grafica|grafico|diagrama|dashboard|tablero)/.test(t)) return graficaSimulada(d, t)
  const fuera = !/humedad|temperatura|aire|sensor|alerta|dispositivo|reporte|pico|área|area|bater|conex/i.test(pregunta)
  if (fuera) return { texto: `Solo puedo responder sobre ${d.nombre} y sus sensores.` }
  const variable = /temperatura/i.test(pregunta) ? 'TEMP' : /aire/i.test(pregunta) ? 'AIRE' : 'HUM'
  const umbral = db.umbrales.find((u) => u.dispositivo === d.num && u.variable === variable)
  const maximo = Number(umbral.advertencia_max)
  const actual = Number(db.ultimas[d.num].find((l) => l.variable === variable).valor)
  const paso = variable === 'AIRE' ? 60 : 1.6
  const picos = [
    { cuando: 'Jue 22 · 15:10', valor: Math.max(actual, maximo) + paso * 3 },
    { cuando: 'Mié 21 · 14:55', valor: maximo + paso * 1.5 },
    { cuando: 'Lun 19 · 15:20', valor: maximo + paso * 0.6 },
  ]
  const base = maximo - paso * 4
  const etiqueta = { TEMP: 'temperatura', HUM: 'humedad', AIRE: 'calidad del aire' }[variable]
  return {
    texto: `Hubo tres lecturas sobre el máximo de ${etiqueta} esta semana en ${d.nombre}. Todas fueron por la tarde, cerca del cambio de turno.`,
    picos,
    serie: [base, picos[2].valor, base - paso, base + paso, picos[1].valor, base, base + paso * 2, picos[0].valor, base + paso * 3, base + paso],
    unidad: UNIDAD_VAR[variable],
    maximo,
    fuente: {
      lecturas: 1234,
      desde: db.hace(7 * 86400),
      hasta: new Date().toISOString(),
      dispositivo: d.num,
      dispositivo_nombre: d.nombre,
    },
  }
}
const UNIDAD_VAR = { TEMP: '°C', HUM: '%HR', AIRE: 'ppm' }

// Cifras con la misma forma que las de la API (servicios.calcular_cifras) para las gráficas
// sueltas y comparativas de Nico AI.
function cifrasSimuladas(dias, desfase = 0, fin = new Date()) {
  const base = { TEMP: [24.5, '°C', 'Temperatura'], HUM: [55, '%HR', 'Humedad relativa'], AIRE: [540, 'ppm', 'Calidad del aire (eCO2)'] }
  const hoy = fin
  const variables = {}
  const series = {}
  for (const [v, [b, unidad, nombre]] of Object.entries(base)) {
    const paso = v === 'AIRE' ? 40 : 1.2
    series[v] = Array.from({ length: dias }, (_, i) => {
      const f = new Date(hoy)
      f.setDate(hoy.getDate() - (dias - 1 - i))
      const p = b + desfase * paso + Math.sin(i * 1.3) * paso * 2
      return { t: f.toISOString(), promedio: +p.toFixed(1), minimo: +(p - paso).toFixed(1), maximo: +(p + paso * 2).toFixed(1) }
    })
    const ps = series[v].map((x) => x.promedio)
    variables[v] = {
      nombre, unidad, muestras: dias * 2880,
      promedio: +(ps.reduce((a, x) => a + x, 0) / dias).toFixed(1),
      minimo: Math.min(...series[v].map((x) => x.minimo)),
      maximo: Math.max(...series[v].map((x) => x.maximo)),
    }
  }
  return {
    variables, series, intervalo_serie: 'dia',
    dispositivos: { 'NUC-A01': {}, 'NUC-A02': {} },
    alertas: { total: 3 + desfase, por_variable: { HUM: 2 + desfase, TEMP: 1, AIRE: 0 }, por_nivel: {}, por_estado: {} },
  }
}

function graficaSimulada(d, t) {
  const mes = /mes/.test(t)
  const dias = mes ? 30 : 7
  const descripcion = mes ? 'este mes' : 'los últimos 7 días'
  const cifras = cifrasSimuladas(dias)
  const elemento = /alerta/.test(t) ? 'alertas' : /cifras|indicadores/.test(t) ? 'cifras' : 'serie'
  const variable = /temperatura/.test(t) ? 'TEMP' : /aire/.test(t) ? 'AIRE' : 'HUM'
  const fin = new Date()
  const inicio = new Date(fin.getTime() - dias * 86400000)
  const info = cifras.variables[variable]
  return {
    texto: elemento === 'serie'
      ? `La ${info.nombre.toLowerCase()} de ${d.nombre}, ${descripcion}: promedió ${info.promedio} ${info.unidad}, con mínimo de ${info.minimo} y máximo de ${info.maximo} ${info.unidad}.`
      : `${elemento === 'alertas' ? 'Alertas por variable' : 'Cifras clave'} de ${d.nombre}, ${descripcion}.`,
    grafica: { elemento, variable, donde: d.nombre, descripcion, periodo_inicio: inicio.toISOString(), periodo_fin: fin.toISOString(), cifras },
  }
}

function comparativaSimulada(d, t) {
  if (/dispositivos|equipos/.test(t))
    return {
      texto: `Dispositivos del área, los últimos 7 días: ${d.nombre} tuvo la humedad más alta (57.2 %HR).`,
      comparativa: {
        tipo: 'dispositivos', donde: 'Almacén', descripcion: 'los últimos 7 días',
        filas: [
          { variable: 'TEMP', nombre: 'temperatura', unidad: '°C', puntos: [[d.nombre, 25.1], ['Núcleo A-02', 24.3], ['Núcleo A-03', 23.8]] },
          { variable: 'HUM', nombre: 'humedad relativa', unidad: '%HR', puntos: [[d.nombre, 57.2], ['Núcleo A-03', 54.9], ['Núcleo A-02', 52.4]] },
        ],
        alertas: [[d.nombre, 3], ['Núcleo A-02', 1], ['Núcleo A-03', 0]],
      },
    }
  const a = cifrasSimuladas(7, 1).variables
  const b = cifrasSimuladas(7, 0).variables
  const fila = (v, nombre) => ({ variable: v, nombre, unidad: a[v].unidad, a: { promedio: a[v].promedio }, b: { promedio: b[v].promedio } })
  return {
    texto: `${d.nombre}: esta semana contra el mismo tramo de la semana pasada. La humedad relativa promedió ${a.HUM.promedio} %HR, ${(a.HUM.promedio - b.HUM.promedio).toFixed(1)} %HR más que antes. Hubo 4 alertas contra 3.`,
    comparativa: {
      tipo: 'periodos', donde: d.nombre, columnas: ['esta semana', 'el mismo tramo de la semana pasada'],
      filas: [fila('TEMP', 'temperatura'), fila('HUM', 'humedad relativa'), fila('AIRE', 'calidad del aire')],
      alertas: [4, 3],
    },
  }
}
