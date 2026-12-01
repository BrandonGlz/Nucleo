// Respuestas simuladas de la consola de Nico AI (nicoai.<dominio>) con la forma del contrato de
// /nico/: árbol de empresas, banco de respuestas, registro, herramientas, documento base, sugerencias
// y notificaciones. Los cambios viven en memoria, como en mock/consola.js.
// Con ?nico=caido en la URL todas las llamadas fallan, para revisar el estado de error.
import { ApiError } from '../api/client'
import * as db from './datos'

const esperar = () => new Promise((r) => setTimeout(r, 250 + Math.random() * 300))
const copia = (x) => structuredClone(x)
const pagina = (results, count = results.length) => ({ count, next: null, previous: null, results })
const sinAcentos = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const { hace } = db
const HORA = 3600
const DIA = 86400

const caido = () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('nico') === 'caido'
async function listo() {
  await esperar()
  if (caido()) throw new ApiError('La API respondió con el estado 503.', 503, { detail: 'Nico AI no responde (simulado).' })
}
const noEncontrado = () => {
  throw new ApiError('La API respondió con el estado 404.', 404, { detail: 'No encontrado.' })
}

// Árbol: Grupo Altamira sale de los datos compartidos; Laboratorios Cedros es la segunda empresa de la consola.
const empresas = () => [
  {
    num: 1,
    nombre: 'Grupo Altamira',
    estado: 'ACTIVA',
    areas: db.areas.map((a) => ({
      num: a.num,
      nombre: a.nombre,
      dispositivos: db.dispositivos
        .filter((d) => d.area === a.num)
        .map((d) => ({ num: d.num, nombre: d.nombre, codigo_mqtt: d.codigo_mqtt, activo: d.puente_ia, fisico: d.num === 1 })),
    })),
  },
  {
    num: 2,
    nombre: 'Laboratorios Cedros',
    estado: 'ACTIVA',
    areas: [
      { num: 5, nombre: 'Farmacia', dispositivos: [{ num: 40, nombre: 'Cedros F-01', codigo_mqtt: 'NC-0601', activo: false, fisico: false }] },
      { num: 6, nombre: 'Almacén frío', dispositivos: [] },
    ],
  },
]
const nombreOrg = (num) => (Number(num) === 2 ? 'Laboratorios Cedros' : 'Grupo Altamira')

const PREGUNTAS_BANCO = [
  '¿Cómo está la temperatura?',
  '¿Qué alertas tengo pendientes?',
  '¿Cómo va la humedad esta semana?',
  '¿Cuándo se cambió el sensor de aire?',
  '¿Qué significa nivel de advertencia?',
]
let banco_ = Array.from({ length: 18 }, (_, i) => ({
  num: 100 + i,
  organizacion: i % 3 === 0 ? 2 : 1,
  organizacion_nombre: nombreOrg(i % 3 === 0 ? 2 : 1),
  pregunta: PREGUNTAS_BANCO[i % 5],
  tema: ['FIJA', 'RUTA', 'TEMP', 'HUM', 'AIRE'][i % 5],
  plantilla: 'Respuesta de ejemplo del banco que puede ser larga para probar cómo se recorta en la tarjeta y cómo se lee completa en el editor.',
  votos_si: i * 3,
  votos_no: i % 4,
  activa: i % 4 !== 0,
  fecha_creacion: hace((i + 1) * DIA),
  usos: i * 5,
  reemplaza: i % 5 === 0 ? '¿Qué puedes hacer?' : null,
}))

const INCLUIDAS = [
  ['explicacion', 'niveles', '¿Qué significa «advertencia»?', 'Es el nivel intermedio: la lectura se acerca al límite y conviene revisar el área.', ['¿Qué es peligro?', '¿Qué es normal?']],
  ['explicacion', 'calidad_aire', '¿Qué significa «eCO2»?', 'Es la calidad del aire medida como CO2 equivalente, en partes por millón.', ['¿Qué es ppm?']],
  ['charla', 'identidad', '¿Quién eres?', 'Soy Nico AI, el asistente de Núcleo.', []],
  ['charla', 'ayuda', '¿Qué puedes hacer?', 'Puedo consultar lecturas, alertas, umbrales y generar reportes.', []],
  ['capacidades', 'Administrador', '¿Qué puedes hacer?', 'Puedo consultar y generar reportes de tu organización.', []],
  ['consulta', 'variable', '¿Cómo está la temperatura?', 'Se responde con los datos del momento: la última lectura de temperatura del dispositivo.', []],
  ['consulta', 'alertas', '¿Qué alertas tengo pendientes?', 'Se responde con los datos del momento: las alertas pendientes del área.', []],
  ['consulta', 'reporte', 'Genera el reporte del mes', 'Se responde con los datos del momento: abre el asistente de reportes.', []],
].map(([tipo, tema, pregunta, respuesta, otras]) => ({
  id: `${tipo}:${tema}`, tipo, tema, pregunta, otras, respuesta, personalizada: tipo === 'explicacion' && tema === 'niveles',
}))

const REGISTRO = Array.from({ length: 64 }, (_, i) => ({
  num: 500 + i,
  pregunta: [
    '¿Cómo está la temperatura del área?',
    '¿Qué alertas tengo pendientes?',
    '¿Cuántas lecturas hubo ayer?',
    '¿Cómo va la humedad esta semana?',
    '¿Por qué está en peligro el aire?',
  ][i % 5],
  respuesta: 'La temperatura promedio fue de 23.6 °C, con un máximo de 27.8 °C a las 14:20. El área se mantuvo dentro del rango permitido.',
  via: ['BANCO', 'IA', 'PREDEFINIDA', 'NO_ENTENDIDA', 'ENRUTADA', 'REPETIDA'][i % 6],
  tema: 'TEMP',
  calificacion: i % 4 === 0 ? 1 : i % 7 === 0 ? -1 : null,
  milisegundos: 800 + i * 120,
  tokens_entrada: 320 + i * 10,
  tokens_salida: 120 + i * 5,
  fecha: hace(i * 3 * HORA + 600),
  dispositivo: i % 4 === 0 ? 40 : 1,
  dispositivo_nombre: i % 4 === 0 ? 'Cedros F-01' : 'Núcleo T-01',
  area_nombre: i % 4 === 0 ? 'Farmacia' : 'Moldeo',
  organizacion: i % 4 === 0 ? 2 : 1,
  organizacion_nombre: nombreOrg(i % 4 === 0 ? 2 : 1),
  usuario_nombre: ['Andrés Villalobos', 'Mariana Cruz', 'Luis Ortega'][i % 3],
  aprendida: false,
  ensenada: i % 9 === 0 ? hace(2 * DIA) : null,
  fecha_ensenada: i % 9 === 0 ? hace(2 * DIA) : null,
}))

const PROPOSITOS = [
  { clave: 'lecturas', nombre: 'Consultar lecturas' },
  { clave: 'alertas', nombre: 'Revisar alertas' },
  { clave: 'dispositivo', nombre: 'Estado del dispositivo' },
  { clave: 'configuracion', nombre: 'Consultar configuración' },
  { clave: 'reportes', nombre: 'Reportes' },
  { clave: 'acciones', nombre: 'Acciones con confirmación' },
  { clave: 'conocimiento', nombre: 'Explicar y orientar' },
]
const herramientas_ = [
  ['variable', 'Consulta la última lectura de una variable del dispositivo.', '¿Cómo está la temperatura?', 'lecturas', false],
  ['ultima', 'Muestra la última medición de cada variable.', '¿Cuál fue la última medición?', 'lecturas', false],
  ['resumen', 'Resume las lecturas del periodo con promedios y máximos.', '¿Cómo estuvo el día de hoy?', 'lecturas', false],
  ['alertas', 'Lista las alertas del área en un periodo.', '¿Qué alertas hubo esta semana?', 'alertas', false],
  ['detalle_alerta', 'Explica una alerta con sus lecturas.', 'Cuéntame la alerta de ayer', 'alertas', false],
  ['conexion', 'Dice si el dispositivo está en línea y cuándo se conectó.', '¿Está conectado el equipo?', 'dispositivo', false],
  ['sensores', 'Explica el acondicionamiento y la vida útil de los sensores.', '¿Cuándo cambio el sensor?', 'dispositivo', false],
  ['umbrales', 'Consulta los límites de advertencia y peligro.', '¿Cuáles son los umbrales?', 'configuracion', false],
  ['reporte', 'Genera un reporte con el asistente.', 'Genera el reporte del mes', 'reportes', true],
  ['programar', 'Programa un reporte periódico.', 'Programa el reporte cada lunes', 'acciones', true],
  ['enviar', 'Envía un reporte por correo.', 'Manda el reporte por correo', 'acciones', true],
  ['banco', 'Explica cómo funciona el banco de respuestas.', '¿Cómo aprendes?', 'conocimiento', false],
].map(([nombre, descripcion, ejemplo, proposito, accion], i) => ({
  nombre, descripcion, proposito, ejemplo, activa: i !== 4, accion, editada: i === 0 || i === 8,
  original: { descripcion, proposito, ejemplo }, actualizado: i === 0 ? hace(10 * DIA) : null,
}))

const SECCIONES = [
  { titulo: 'SOUL', descripcion: 'Personalidad' },
  { titulo: 'IDENTITY', descripcion: 'Identidad' },
  { titulo: 'AGENTS', descripcion: 'Reglas' },
  { titulo: 'USER', descripcion: 'Usuarios' },
  { titulo: 'TOOLS', descripcion: 'Herramientas' },
  { titulo: 'MEMORY', descripcion: 'Memoria' },
]
const LIMITE_DOCUMENTOS = 2400
const documentos_ = [
  {
    num: 1,
    clave: 'NICO',
    descripcion: 'Manual de Nico: cómo es, quién es, cómo trabaja y qué debe recordar.',
    contenido: [
      '## SOUL',
      '- Cuidas el ambiente de los espacios que monitoreas como si fueran tuyos.',
      '- Eres cálido y cercano, pero directo cuando algo está fuera de rango.',
      '',
      '## IDENTITY',
      '- Te llamas Nico AI y eres el asistente de Núcleo.',
      '- Hablas solo del dispositivo elegido y de su área.',
      '',
      '## AGENTS',
      '- Responde en español de México, de tú, en una o dos frases.',
      '- Usa solo las cifras que te dan; nunca inventes datos.',
      '',
      '## USER',
      '- Te escriben administradores, supervisores, analistas y operadores.',
      '',
      '## TOOLS',
      '- Las cifras ya vienen calculadas por las herramientas de Núcleo.',
      '',
      '## MEMORY',
      '- Las lecturas se guardan cada pocos minutos.',
    ].join('\n'),
    activo: true,
    orden: 1,
    actualizado: hace(3 * DIA),
    actualizado_por_nombre: 'Plataforma Núcleo',
    base: true,
  },
]
const PROPUESTAS = [
  { pregunta: '¿Qué es el nivel de advertencia?', respuesta: 'Es el nivel intermedio: la lectura se acerca al límite y conviene revisar el área.' },
  { pregunta: '¿Qué es el nivel de peligro?', respuesta: 'Es el nivel más alto: la lectura pasó el límite y hay que atender el área.' },
  { pregunta: '¿Cómo debo responder?', respuesta: 'En español de México, de tú, en una o dos frases y solo con las cifras que me dan.' },
]

const CANDIDATAS = [
  ['¿Cómo está la temperatura?', 'consulta', 'Consulta'],
  ['¿Qué alertas tengo pendientes?', 'consulta', 'Consulta'],
  ['Genera el reporte del mes', 'consulta', 'Consulta'],
  ['¿Qué significa advertencia?', 'respuesta', 'Respuesta'],
  ['¿Cuáles son los umbrales?', 'consulta', 'Consulta'],
  ['¿Cómo va la humedad esta semana?', 'frecuente', 'Frecuente'],
  ['¿Qué puedes hacer?', 'respuesta', 'Respuesta'],
  ['¿Está conectado el equipo?', 'consulta', 'Consulta'],
  ['Reporte de la semana pasada', 'fijada', 'Destacada'],
  ['¿Cómo está la calidad del aire?', 'consulta', 'Consulta'],
  ['Buenos días', 'respuesta', 'Respuesta'],
  ['¿Cuándo cambio el sensor de aire?', 'consulta', 'Consulta'],
].map(([texto, tipo, etiqueta]) => ({ texto, tipo, etiqueta, clave: texto.toLowerCase() }))
let ajuste_ = {
  activas: true,
  maximo: 5,
  usar_banco: true,
  usar_incluidas: true,
  usar_herramientas: true,
  usar_frecuentes: true,
  fijadas: ['Reporte de la semana pasada', '¿Cómo está la temperatura?'],
  ocultas: ['buenos días'],
  actualizado: hace(2 * DIA),
}

let notificaciones_ = Array.from({ length: 12 }, (_, i) => ({
  num: 900 + i,
  tipo: ['NO_ENTENDIDA', 'NEGATIVA', 'APRENDIDA', 'PUENTE', 'CARGA'][i % 5],
  nivel: ['INFO', 'ADVERTENCIA', 'OK', 'PELIGRO'][i % 4],
  titulo: [
    'Una pregunta no se entendió',
    'Una respuesta se marcó como no útil',
    'Se aprendió una respuesta nueva',
    'El ESP puente se desconectó',
    'La carga del servidor estuvo alta',
  ][i % 5],
  texto: 'Pasa en Grupo Altamira · Núcleo T-01. Ábrela para revisar el detalle.',
  enlace: '/registro',
  leida: i > 3,
  fecha: hace(i * 5 * HORA + 1200),
}))
let preferencias_ = {
  correo: 'plataforma@nucleo.local',
  tipos: [
    { tipo: 'NO_ENTENDIDA', etiqueta: 'No entendidas', descripcion: 'Cuando una pregunta no se pudo responder.', consola: true, correo: false },
    { tipo: 'NEGATIVA', etiqueta: 'No útiles', descripcion: 'Cuando marcan una respuesta como no útil.', consola: true, correo: true },
    { tipo: 'APRENDIDA', etiqueta: 'Aprendido', descripcion: 'Cuando se aprende una respuesta nueva.', consola: true, correo: false },
    { tipo: 'PUENTE', etiqueta: 'ESP puente', descripcion: 'Cuando el ESP de Nico se desconecta.', consola: true, correo: true },
    { tipo: 'CARGA', etiqueta: 'Carga del servidor', descripcion: 'Cuando la carga del servidor pasa el umbral.', consola: false, correo: false },
  ],
}

const POR_DIA = [12, 18, 9, 24, 31, 27, 15, 22, 35, 29, 41, 38, 26, 33]

export async function arbol() {
  await listo()
  return { puente: true, empresas: empresas() }
}

export async function resumen() {
  await listo()
  return {
    preguntas: 342,
    no_entendidas: 18,
    ensenadas: 12,
    negativas: 9,
    positivas: 88,
    banco: banco_.length,
    herramientas_inactivas: herramientas_.filter((h) => !h.activa).length,
    documentos_activos: documentos_.filter((d) => d.activo).length,
    por_dia: POR_DIA.map((total, i) => ({ fecha: hace((13 - i) * DIA).slice(0, 10), total })),
    por_hora: Array.from({ length: 24 }, (_, h) => ({ hora: h, total: h < 6 ? 0 : Math.max(0, Math.round(18 * Math.sin(((h - 6) / 18) * Math.PI))) })),
    por_via: ['PREDEFINIDA', 'BANCO', 'IA', 'ENRUTADA', 'REPETIDA', 'NO_ENTENDIDA'].map((via, i) => ({ via, total: [80, 120, 70, 35, 19, 18][i] })),
    tiempo_por_via: ['PREDEFINIDA', 'BANCO', 'IA', 'ENRUTADA'].map((via, i) => ({ via, segundos: [0.2, 0.4, 3.8, 5.1][i] })),
    por_empresa: [
      { empresa: 'Grupo Altamira', total: 240 },
      { empresa: 'Laboratorios Cedros', total: 102 },
    ],
    no_entendidas_frecuentes: [
      { pregunta: '¿Cómo está el clima afuera?', total: 6 },
      { pregunta: '¿Puedes apagar el aire?', total: 4 },
      { pregunta: '¿Cuánto cuesta el sensor?', total: 3 },
    ],
  }
}

export async function incluidas() {
  await listo()
  return copia(INCLUIDAS)
}

export async function banco(params = {}) {
  await listo()
  const q = sinAcentos(params.q)
  const lista = banco_.filter(
    (b) =>
      (!params.organizacion || b.organizacion === Number(params.organizacion)) &&
      (!params.tema || b.tema === params.tema) &&
      (params.activa == null || String(b.activa) === String(params.activa)) &&
      (!q || sinAcentos(`${b.pregunta} ${b.plantilla}`).includes(q)),
  )
  return pagina(copia(lista))
}

export async function crearRespuesta(datos) {
  await listo()
  const nueva = {
    num: Math.max(0, ...banco_.map((b) => b.num)) + 1,
    organizacion: datos.organizacion ?? null,
    organizacion_nombre: datos.organizacion ? nombreOrg(datos.organizacion) : null,
    pregunta: datos.pregunta ?? '',
    tema: datos.tema ?? 'FIJA',
    plantilla: datos.plantilla ?? '',
    votos_si: 0,
    votos_no: 0,
    activa: datos.activa ?? true,
    fecha_creacion: new Date().toISOString(),
    usos: 0,
    reemplaza: datos.reemplaza ?? null,
  }
  banco_ = [nueva, ...banco_]
  return copia(nueva)
}

export async function editarRespuesta(num, datos) {
  await listo()
  const r = banco_.find((b) => b.num === Number(num)) ?? noEncontrado()
  Object.assign(r, datos)
  if ('organizacion' in datos) r.organizacion_nombre = datos.organizacion ? nombreOrg(datos.organizacion) : null
  return copia(r)
}

export async function borrarRespuesta(num) {
  await listo()
  if (!banco_.some((b) => b.num === Number(num))) noEncontrado()
  banco_ = banco_.filter((b) => b.num !== Number(num))
  return null
}

export async function registro(params = {}) {
  await listo()
  const q = sinAcentos(params.q)
  const lista = REGISTRO.filter(
    (r) =>
      (!params.via || r.via === params.via) &&
      (!params.organizacion || r.organizacion === Number(params.organizacion)) &&
      (!params.calificacion || r.calificacion === { si: 1, no: -1 }[params.calificacion]) &&
      (!q || sinAcentos(`${r.pregunta} ${r.respuesta}`).includes(q)),
  )
  const page = Number(params.page || 1)
  const size = Number(params.page_size || 50)
  return pagina(copia(lista.slice((page - 1) * size, page * size)), lista.length)
}

export async function herramientas() {
  await listo()
  return { herramientas: copia(herramientas_), propositos: copia(PROPOSITOS) }
}

export async function ajustarHerramienta(nombre, datos) {
  await listo()
  const h = herramientas_.find((x) => x.nombre === nombre) ?? noEncontrado()
  Object.assign(h, datos, { editada: true, actualizado: new Date().toISOString() })
  return copia(h)
}

const usados = () => documentos_.filter((d) => d.activo).reduce((s, d) => s + d.contenido.length, 0)

export async function documentos() {
  await listo()
  return { documentos: copia(documentos_), secciones: copia(SECCIONES), limite: LIMITE_DOCUMENTOS, usados: usados() }
}

export async function editarDocumento(num, datos) {
  await listo()
  const d = documentos_.find((x) => x.num === Number(num)) ?? noEncontrado()
  Object.assign(d, datos, { actualizado: new Date().toISOString(), actualizado_por_nombre: 'Plataforma Núcleo' })
  return copia(d)
}

export async function generarRespuestas(num, seccion) {
  await listo()
  if (!documentos_.some((d) => d.num === Number(num)) || !seccion) noEncontrado()
  return { estado: 'generando' }
}

// generarRespuestas responde «generando» y la consola vuelve a preguntar a los 3 s: entonces ya está lista.
export async function estadoGenerar() {
  await listo()
  return { estado: 'listo', propuestas: copia(PROPUESTAS) }
}

export async function ajusteSugerencias() {
  await listo()
  const ocultas = new Set(ajuste_.ocultas)
  return { ajuste: copia(ajuste_), candidatas: CANDIDATAS.map((c) => ({ ...c, oculta: ocultas.has(c.clave) })) }
}

export async function guardarSugerencias(datos) {
  await listo()
  ajuste_ = { ...ajuste_, ...datos, actualizado: new Date().toISOString() }
  return copia(ajuste_)
}

const ordenadas = () => [...notificaciones_].sort((a, b) => b.fecha.localeCompare(a.fecha))

export async function notificaciones(params = {}) {
  await listo()
  const lista = ordenadas().filter(
    (n) => (!params.tipo || n.tipo === params.tipo) && (params.leida == null || String(n.leida) === String(params.leida)),
  )
  return { no_leidas: notificaciones_.filter((n) => !n.leida).length, results: copia(lista) }
}

export async function leerNotificaciones(nums) {
  await listo()
  const objetivo = nums ? new Set(nums.map(Number)) : null
  let marcadas = 0
  notificaciones_ = notificaciones_.map((n) => {
    if (n.leida || (objetivo && !objetivo.has(n.num))) return n
    marcadas += 1
    return { ...n, leida: true }
  })
  return { marcadas, no_leidas: notificaciones_.filter((n) => !n.leida).length }
}

export async function preferenciasAvisos() {
  await listo()
  return copia(preferencias_)
}

// Recibe solo lo que cambió: { NEGATIVA: { correo: false } }.
export async function guardarPreferenciasAvisos(cambios) {
  await listo()
  preferencias_ = { ...preferencias_, tipos: preferencias_.tipos.map((t) => ({ ...t, ...(cambios[t.tipo] ?? {}) })) }
  return copia(preferencias_)
}
