// Imitan cada endpoint con un retraso de 300–600 ms y devuelven la forma del contrato.
// Los errores llevan `status` como ApiError de services/api/client.js.
import { ApiError } from '../api/client'
import * as db from './datos'

// EXPO_PUBLIC_MOCK_ESTADO fuerza un estado para revisar el diseño:
// cargando, vacio (sin alertas), error o sinConexion (el dispositivo deja de reportar).
export const ESTADO_FORZADO = process.env.EXPO_PUBLIC_MOCK_ESTADO || null
// Disparador aparte para revisar el error al cerrar una sesión: con EXPO_PUBLIC_MOCK_CERRAR_SESION=error
// la lista de sesiones carga normal y solo falla el cierre (así la hoja puede mostrar su error).
export const FALLA_CERRAR_SESION = process.env.EXPO_PUBLIC_MOCK_CERRAR_SESION === 'error'
if (ESTADO_FORZADO === 'sinConexion') {
  db.dispositivos[0].estado_dispositivo = 'SINCONEX'
  db.dispositivos[0].ultima_conexion = db.hace(6 * 60)
  db.dispositivos[0].nivel_bateria = 34
  for (const l of db.ultimas[1]) l.fecha_hora = db.hace(6 * 60)
}

const esperar = () => new Promise((r) => setTimeout(r, 300 + Math.random() * 300))
const pagina = (results) => ({ count: results.length, next: null, previous: null, results })
const copia = (x) => JSON.parse(JSON.stringify(x))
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

// Cuenta con la que se entró (la foto de perfil y quién resolvió una alerta).
let enSesion = db.USUARIO_SESION
const usuarioEnSesion = () => db.usuarios.find((u) => u.num === enSesion)

// Acceso: se entra con el correo de cualquier cuenta de datos.js (cualquier contraseña); un correo
// desconocido entra como el operador Luis Ortega. error@nucleo.mx devuelve el error de
// credenciales y una cuenta inactiva, el 403.
export async function login({ correo }) {
  await esperar()
  const buscado = correo?.trim().toLowerCase()
  if (buscado === 'error@nucleo.mx') {
    throw new ApiError('La API respondió con el estado 400.', 400)
  }
  const usuario = db.usuarios.find((u) => u.correo === buscado) ?? db.usuarios.find((u) => u.num === db.USUARIO_SESION)
  if (usuario.estado_usuario !== 'ACT') throw new ApiError('La API respondió con el estado 403.', 403)
  enSesion = usuario.num
  return { token: 'mock', usuario: copia(usuario) }
}
// Cuentas de prueba que ofrece la pantalla de acceso.
export function cuentasDemo() {
  return copia(db.usuarios)
}
export async function logout() {
  await esperar()
  return null
}

// Sesiones abiertas de la cuenta y cambio de contraseña.
let sesionesMock = null
export async function sesiones() {
  await esperar()
  sesionesMock ??= [
    { num: 1, cliente: 'app', agente: 'Núcleo para Android', ip: '187.190.12.4', creada: db.hace(3 * 3600), ultimo_uso: new Date().toISOString(), actual: true },
    { num: 2, cliente: 'web', agente: 'Chrome · Windows', ip: '187.190.12.4', creada: db.hace(2 * 86400), ultimo_uso: db.hace(40 * 60), actual: false },
  ]
  return copia(sesionesMock)
}
export async function cerrarSesion(num) {
  await esperar()
  if (FALLA_CERRAR_SESION) throw new ApiError('La API respondió con el estado 500.', 500)
  sesionesMock = (sesionesMock ?? []).filter((x) => x.num !== Number(num))
  return null
}
export async function cambiarPassword(actual) {
  await esperar()
  if (actual === 'error') throw new ApiError('La API respondió con el estado 400.', 400, { password_actual: ['La contraseña actual no es correcta.'] })
  return null
}

// Organizaciones y usuarios
export async function organizacion(num) {
  await esperar()
  return copia(db.organizaciones.find((o) => o.num === Number(num)) ?? noEncontrado())
}
export async function areas() {
  await esperar()
  return pagina(copia(db.areas))
}
export async function area(num) {
  await esperar()
  return copia(db.areas.find((a) => a.num === Number(num)) ?? noEncontrado())
}
export async function usuarios(params = {}) {
  await esperar()
  return pagina(copia(db.usuarios.filter((u) => (!params.rol || u.rol === params.rol) && (!params.area || u.area === Number(params.area)))))
}

// Dispositivos: como la API, el operador solo ve los que tiene a cargo (`encargados`).
export async function dispositivos() {
  await esperar()
  iniciarVivo()
  const yo = usuarioEnSesion()
  const visibles = yo?.rol === 'OPER' ? db.dispositivos.filter((d) => d.encargados.some((e) => e.num === yo.num)) : db.dispositivos
  return pagina(copia(visibles))
}
export async function dispositivo(num) {
  await esperar()
  iniciarVivo()
  return copia(db.dispositivos.find((d) => d.num === Number(num)) ?? noEncontrado())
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
// Última lectura guardada de una variable (con la forma de `/lecturas/`), como `lecturas.ultima`.
export async function ultimaLectura(dispositivo, variable) {
  await esperar()
  const l = (db.ultimas[Number(dispositivo)] ?? []).find((x) => x.variable === variable)
  return l ? { variable_codigo: l.variable, unidad: l.unidad, valor: l.valor, fecha_hora: l.fecha_hora, recibida_en: l.recibida_en } : null
}
export async function actualizarDispositivo(num, cambios) {
  await esperar()
  const d = db.dispositivos.find((x) => x.num === Number(num)) ?? noEncontrado()
  if (cambios.nombre != null) {
    const nombre = String(cambios.nombre).trim()
    if (!nombre) throw new ApiError('La API respondió con el estado 400.', 400, { nombre: ['Este campo no puede estar vacío.'] })
    d.nombre = nombre
  }
  if (cambios.encargados != null) {
    if (!Array.isArray(cambios.encargados)) {
      throw new ApiError('La API respondió con el estado 400.', 400, { encargados: ['Envía una lista de números de usuario.'] })
    }
    const vistos = []
    for (const valor of cambios.encargados) {
      if (typeof valor === 'boolean' || !Number.isInteger(Number(valor))) {
        throw new ApiError('La API respondió con el estado 400.', 400, { encargados: ['Envía números de usuario válidos.'] })
      }
      const n = Number(valor)
      if (!vistos.includes(n)) vistos.push(n)
    }
    const area = db.areas.find((a) => a.num === d.area)
    const lista = []
    for (const n of vistos) {
      const u = db.usuarios.find((x) => x.num === n)
      if (!u) throw new ApiError('La API respondió con el estado 400.', 400, { encargados: ['Algún usuario no existe.'] })
      if (!['OPER', 'SUPER'].includes(u.rol)) {
        throw new ApiError('La API respondió con el estado 400.', 400, { encargados: ['El usuario debe ser operador o supervisor.'] })
      }
      if (u.estado_usuario !== 'ACT') {
        throw new ApiError('La API respondió con el estado 400.', 400, { encargados: ['El encargado no está activo.'] })
      }
      if (u.organizacion !== area?.organizacion) {
        throw new ApiError('La API respondió con el estado 400.', 400, { encargados: ['El encargado no pertenece a la organización.'] })
      }
      if (u.area !== d.area) {
        throw new ApiError('La API respondió con el estado 400.', 400, { encargados: ['El encargado no pertenece al área del dispositivo.'] })
      }
      lista.push({ num: u.num, nombre: `${u.nombre} ${u.primer_apellido}`, foto_url: u.foto_url ?? null, rol: u.rol })
    }
    d.encargados = lista
    d.operador = lista[0]?.num ?? null
    d.operador_nombre = lista[0]?.nombre ?? ''
    d.operador_foto = lista[0]?.foto_url ?? null
  }
  return copia(d)
}
export async function umbrales({ dispositivo } = {}) {
  await esperar()
  return pagina(copia(db.umbrales.filter((u) => !dispositivo || u.dispositivo === Number(dispositivo))))
}

// Serie de las últimas horas: un punto por hora (24) o cada 5 min alrededor de una alerta.
const ONDA = {
  TEMP: [24.8, 24.6, 24.2, 23.6, 23.1, 22.5, 22.0, 21.6, 21.2, 20.9, 20.6, 20.4, 20.3, 20.1, 20.2, 20.9, 21.8, 22.4, 23.2, 24.1, 24.7, 25.3, 24.9, 24.3],
  HUM: [46.1, 46.4, 46.9, 47.2, 47.5, 47.9, 48.4, 48.6, 48.0, 47.7, 47.4, 47.1, 46.8, 46.9, 47.2, 47.6, 48.1, 48.5, 48.4, 48.0, 47.9, 48.1, 48.3, 48.2],
  AIRE: [700, 720, 740, 760, 780, 800, 820, 840, 830, 800, 760, 740, 720, 700, 690, 700, 720, 760, 800, 840, 820, 800, 790, 780],
}
export async function serie({ dispositivo, variable, intervalo, desde, hasta }) {
  await esperar()
  const d = db.dispositivos.find((x) => x.num === Number(dispositivo)) ?? noEncontrado()
  const actual = Number(db.ultimas[d.num].find((l) => l.variable === variable).valor)
  if (intervalo === 'minuto') {
    // Alrededor de una alerta: sube hasta la lectura que la disparó y vuelve a bajar.
    const pico = Number(desde && hasta ? db.alertas.find((a) => a.dispositivo === d.num && a.variable === variable && a.fecha_hora <= hasta && a.fecha_hora >= desde)?.lectura_valor : actual) || actual
    const forma = [0.66, 0.72, 0.79, 0.89, 1, 0.95, 0.77, 0.64]
    const inicio = new Date(desde).getTime()
    return forma.map((f, i) => {
      const v = pico * f
      return { periodo: new Date(inicio + i * 5 * 60000).toISOString(), promedio: v.toFixed(2), minimo: v.toFixed(2), maximo: v.toFixed(2), muestras: 10 }
    })
  }
  const base = ONDA[variable]
  const ajuste = actual - base[base.length - 1]
  const fin = new Date(d.ultima_conexion).getTime()
  return base.map((v, i) => {
    const valor = v + ajuste
    return {
      periodo: new Date(fin - (base.length - 1 - i) * HORA_MS).toISOString(),
      promedio: valor.toFixed(2), minimo: (valor - 0.3).toFixed(2), maximo: (valor + 0.3).toFixed(2), muestras: 120,
    }
  })
}
const HORA_MS = 3600000

// Alertas y notificaciones (el operador solo consulta).
export async function alertas() {
  await esperar()
  return pagina(ESTADO_FORZADO === 'vacio' ? [] : copia(db.alertas))
}
export async function alerta(num) {
  await esperar()
  return copia(db.alertas.find((a) => a.num === Number(num)) ?? noEncontrado())
}
// Igual que la API: la nota es obligatoria (5–500 caracteres sin los espacios de los lados) y una
// alerta ya resuelta responde 409.
export async function resolverAlerta(num, accion, observaciones) {
  await esperar()
  const a = db.alertas.find((x) => x.num === Number(num)) ?? noEncontrado()
  if (a.estado !== 'PENDIENTE') throw new ApiError('La API respondió con el estado 409.', 409, { detail: 'La alerta ya fue resuelta.' })
  const nota = String(observaciones ?? '').trim()
  const falta = accion === 'descartar' ? 'Escribe por qué se descarta la alerta.' : 'Escribe qué se hizo para atender la alerta.'
  const problema = !nota ? falta : nota.length < 5 ? 'Describe con al menos 5 caracteres.' : nota.length > 500 ? 'La nota no puede pasar de 500 caracteres.' : null
  if (problema) throw new ApiError('La API respondió con el estado 400.', 400, { observaciones: [problema] })
  const quien = usuarioEnSesion()
  Object.assign(a, {
    estado: accion === 'atender' ? 'ATENDIDA' : 'DESCARTADA',
    fecha_atencion: new Date().toISOString(),
    atendida_por: enSesion,
    atendida_por_nombre: quien ? `${quien.nombre} ${quien.primer_apellido}` : null,
    observaciones: nota,
  })
  return copia(a)
}
export async function notificaciones() {
  await esperar()
  return pagina(copia(db.notificaciones))
}

// Avisos de la campana (dispositivos, usuarios, reportes, Nico AI) con su marca de leído.
export async function avisos({ tipo, no_leidos } = {}) {
  await esperar()
  const filas = db.avisos
    .filter((a) => (!tipo || a.tipo === tipo) && (!no_leidos || !a.leido))
    .sort((x, y) => (x.fecha_hora < y.fecha_hora ? 1 : -1))
  return pagina(copia(filas))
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

// Foto de perfil: en modo simulado `foto_url` es la imagen elegida en el teléfono.
export async function subirFoto(uri) {
  await esperar()
  const u = usuarioEnSesion()
  u.foto_url = uri
  return copia(u)
}
export async function quitarFoto() {
  await esperar()
  const u = usuarioEnSesion()
  u.foto_url = null
  return copia(u)
}

// Estado del alcance de Nico en la app: el ESP del área y su conexión.
export async function estadoAgente({ alcance = 'DISPOSITIVO', area = null } = {}) {
  await esperar()
  const base = { puente: false, activos: [], disponibles: [], exige_puente: false }
  if (alcance === 'DISPOSITIVO') return base
  if (usuarioEnSesion()?.rol === 'ADMIN') return { ...base, disponible: true, motivo: '' }
  const areas = alcance === 'ORGANIZACION' ? db.areas : db.areas.filter((a) => a.num === Number(area))
  const candidatas = areas.map((a) => ({ area: a, dispositivo: db.dispositivos.find((d) => d.num === a.puente_nico) }))
  const activa = candidatas.find((c) => c.dispositivo?.puente_ia && c.dispositivo.estado_dispositivo === 'LINEA')
  if (activa) return { ...base, disponible: true, motivo: '' }
  const primera = candidatas[0]
  const motivo = primera?.dispositivo?.puente_ia
    ? `El ESP de Nico de ${primera.area.nombre} está sin conexión.`
    : 'Esta área no tiene un ESP de Nico asignado. Pídele a un administrador que lo elija en Organización.'
  return { ...base, disponible: false, motivo }
}

// Sugerencias del inicio con los datos del dispositivo y su área (misma forma que la web).
export async function sugerenciasAgente(dispositivo) {
  await esperar()
  const d = db.dispositivos.find((x) => x.num === Number(dispositivo)) ?? db.dispositivos[0]
  const area = db.areas.find((a) => a.num === d.area)
  const nombreArea = area?.nombre ?? 'tu área'
  const equipos = db.dispositivos.filter((x) => x.area === d.area)
  const alertas = ESTADO_FORZADO === 'vacio' ? [] : db.alertas.filter((a) => equipos.some((e) => e.num === a.dispositivo))
  const pendientes = alertas.filter((a) => a.estado === 'PENDIENTE').length
  const inicio = []
  inicio.push(pendientes
    ? { icono: 'bell', titulo: 'Alertas pendientes', texto: `${pendientes === 1 ? 'Queda' : 'Quedan'} ${pendientes} alerta${pendientes === 1 ? '' : 's'} sin atender en ${nombreArea}` }
    : { icono: 'bell', titulo: 'Alertas del área', texto: `¿Hubo alertas este mes en ${nombreArea}?` })
  const sinConexion = equipos.find((e) => e.estado_dispositivo !== 'LINEA')
  inicio.push(sinConexion
    ? { icono: 'wifi-off', titulo: 'Equipo sin conexión', texto: `¿Desde cuándo ${sinConexion.nombre} está sin conexión?` }
    : { icono: 'signal', titulo: 'Conexión del área', texto: `¿Qué dispositivos están en línea en ${nombreArea}?` })
  const porVariable = alertas.reduce((total, a) => ({ ...total, [a.variable]: (total[a.variable] ?? 0) + 1 }), {})
  const variable = Object.entries(porVariable).sort((a, b) => b[1] - a[1])[0]?.[0]
  const nombreVariable = { TEMP: 'temperatura', HUM: 'humedad', AIRE: 'calidad del aire' }[variable]
  inicio.push(variable
    ? { icono: 'activity', titulo: 'Variable con más alertas', texto: `¿Cuántas alertas de ${nombreVariable} hubo este mes en ${nombreArea}?` }
    : { icono: 'activity', titulo: 'Lecturas del área', texto: `¿Cómo estuvo la temperatura este mes en ${nombreArea}?` })
  const mes = new Date().getMonth()
  const reporte = db.reportes.find((r) => r.area === d.area && new Date(r.periodo_inicio).getMonth() === mes)
  inicio.push({
    icono: 'file-text',
    titulo: 'Reporte del mes',
    texto: reporte ? `¿Cómo salió el reporte de este mes de ${nombreArea}?` : `Genera el reporte de este mes de ${nombreArea}`,
  })
  return { activas: false, maximo: 6, sugerencias: [], inicio }
}

// Reportes: filtra por texto, origen y solapamiento de periodo como la API.
export async function reportes(params = {}) {
  await esperar()
  const nombres = Object.fromEntries(db.areas.map((a) => [a.num, a.nombre]))
  let lista = (ESTADO_FORZADO === 'vacio' ? [] : copia(db.reportes)).map((r) => ({
    ...r,
    area_nombre: r.area ? nombres[r.area] ?? `Área ${r.area}` : 'Todas las áreas',
    titulo: r.titulo || r.cifras?.titulo || `Reporte R-${String(r.num).padStart(4, '0')}`,
  }))
  if (params.q) {
    // Como la API: sin acentos ni mayúsculas, por formato, área, «Toda la organización»
    // y folio; no por el periodo que muestra la tarjeta.
    const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const q = normalizar(params.q).trim()
    const folio = /^\s*r?[- ]?0*(\d+)\s*$/i.exec(params.q)
    lista = lista.filter((r) => {
      const texto = normalizar(
        `${r.cifras?.titulo ?? ''} ${r.formato_nombre ?? ''} ${r.area_nombre ?? ''} ${r.area == null ? 'Toda la organización' : ''}`,
      )
      return texto.includes(q) || (folio && r.num === Number(folio[1]))
    })
  }
  if (params.origen) lista = lista.filter((r) => r.origen === params.origen)
  if (params.desde) lista = lista.filter((r) => r.periodo_fin > params.desde)
  if (params.hasta) lista = lista.filter((r) => r.periodo_inicio < params.hasta)
  return pagina(lista)
}

// Agente IA: uno por dispositivo; responde con los datos del dispositivo elegido.
export async function preguntarAgente(pregunta, dispositivo, { alcance = 'DISPOSITIVO', area = null } = {}) {
  await esperar()
  const d = db.dispositivos.find((x) => x.num === Number(dispositivo)) ?? db.dispositivos[0]
  const t = pregunta.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (/(alertas?|avisos?) pendientes|que alertas|alertas tengo|hay alertas/.test(t)) {
    const equipos = alcance === 'ORGANIZACION' ? db.dispositivos : alcance === 'AREA' ? db.dispositivos.filter((x) => x.area === Number(area)) : [d]
    const pendientes = db.alertas.filter((a) => a.estado === 'PENDIENTE' && equipos.some((e) => e.num === a.dispositivo))
    return {
      texto: pendientes.length
        ? `Hay ${pendientes.length} alerta${pendientes.length === 1 ? '' : 's'} pendiente${pendientes.length === 1 ? '' : 's'}.`
        : 'No hay alertas pendientes.',
      alertas: pendientes.map((a) => ({
        num: a.num,
        nivel: a.nivel,
        variable: a.variable,
        variable_nombre: { TEMP: 'Temperatura', HUM: 'Humedad relativa', AIRE: 'Calidad del aire' }[a.variable],
        dispositivo: a.dispositivo_nombre,
        dispositivo_nombre: a.dispositivo_nombre,
        area: db.areas.find((x) => x.num === db.dispositivos.find((e) => e.num === a.dispositivo)?.area)?.nombre ?? '',
        fecha: a.fecha_hora,
        fecha_hora: a.fecha_hora,
        valor: Number(a.lectura_valor),
        lectura_valor: a.lectura_valor,
        unidad: a.unidad,
        estado: a.estado,
      })),
    }
  }
  if (alcance === 'AREA' || alcance === 'ORGANIZACION') {
    const equipos = alcance === 'AREA' ? db.dispositivos.filter((x) => x.area === Number(area)) : db.dispositivos
    const areaAlcance = db.areas.find((a) => a.num === Number(area))
    const nombreAlcance = alcance === 'AREA' ? areaAlcance?.nombre ?? 'tu área' : 'Toda la organización'
    const variable = /temperatura/i.test(pregunta) ? 'TEMP' : /aire/i.test(pregunta) ? 'AIRE' : 'HUM'
    const lecturas = equipos.flatMap((e) => db.ultimas[e.num] ?? []).filter((l) => l.variable === variable)
    const promedio = lecturas.reduce((total, l) => total + Number(l.valor), 0) / (lecturas.length || 1)
    return {
      texto: `Esta semana, la ${variable === 'TEMP' ? 'temperatura' : variable === 'AIRE' ? 'calidad del aire' : 'humedad'} de ${nombreAlcance} promedió ${promedio.toFixed(variable === 'AIRE' ? 0 : 1)} ${db.UNIDAD[variable]}.`,
      fuente: { lecturas: lecturas.length * 120, desde: db.hace(7 * 86400), hasta: new Date().toISOString(), dispositivo: null, area: alcance === 'AREA' ? Number(area) : null, alcance: nombreAlcance },
    }
  }
  if (!/humedad|temperatura|aire|sensor|alerta|dispositivo|pico|bater|conex|lectura/i.test(pregunta)) {
    return { texto: `Solo puedo responder sobre ${d.nombre} y sus sensores.` }
  }
  const variable = /temperatura/i.test(pregunta) ? 'TEMP' : /aire/i.test(pregunta) ? 'AIRE' : 'HUM'
  const l = db.ultimas[d.num].find((x) => x.variable === variable)
  const u = db.umbrales.find((x) => x.dispositivo === d.num && x.variable === variable)
  const valor = Number(l.valor)
  const nombre = { TEMP: 'La temperatura', HUM: 'La humedad', AIRE: 'La calidad del aire' }[variable]
  const fuera = valor > Number(u.advertencia_max) || valor < Number(u.advertencia_min)
  return {
    texto: `${nombre} de ${d.nombre} está en ${valor.toFixed(variable === 'AIRE' ? 0 : 1)} ${l.unidad}. ${
      fuera
        ? `Está fuera del rango recomendado (${Number(u.advertencia_min)}–${Number(u.advertencia_max)} ${l.unidad}); avisa a tu supervisor si sigue subiendo.`
        : `Se mantiene dentro del rango (${Number(u.advertencia_min)}–${Number(u.advertencia_max)} ${l.unidad}) y no hubo picos en la última hora.`
    } La batería está al ${d.nivel_bateria} %.`,
    fuente: { lecturas: 1420, desde: db.hace(7 * 86400), hasta: new Date().toISOString(), dispositivo: d.num, dispositivo_nombre: d.nombre, area: db.areas.find((a) => a.num === d.area)?.nombre ?? '' },
  }
}

// Solicitud de acceso (sin sesión): organizaciones activas con sus áreas y envío (204 → null).
// Con un correo que termina en @existe.mx responde 400 como la API, para revisar los errores.
export async function opcionesSolicitud() {
  await esperar()
  return db.organizaciones
    .filter((o) => o.estado === 'ACTIVA')
    .map((o) => ({ num: o.num, nombre: o.nombre, areas: db.areas.filter((a) => a.organizacion === o.num).map(({ num, nombre }) => ({ num, nombre })) }))
}
export async function solicitarAcceso(datos) {
  await esperar()
  if (/@existe\.mx$/i.test(datos.correo)) throw new ApiError('La API respondió con el estado 400.', 400, { correo: ['Introduzca una dirección de correo electrónico válida.'] })
  return null
}
