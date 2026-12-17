import { USAR_MOCKS } from '../../services/config'
import { VARIABLE } from '../../utils/convertir'
import { duracionLegible, fechaCorta, fechaLarga, hora, periodo } from '../../utils/formato'

export const PLANTILLAS = ['EJECUTIVO', 'CUMPLIMIENTO', 'OPERATIVO', 'INCIDENTES']
export const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
export const NOMBRE_PLANTILLA = {
  Ejecutivo: 'EJECUTIVO',
  Cumplimiento: 'CUMPLIMIENTO',
  'Operativo detallado': 'OPERATIVO',
  Incidentes: 'INCIDENTES',
}
export const ORIGEN = { MANUAL: 'Manual', PROGRAMADO: 'Programado', AGENTE: 'Nico AI' }
export const METAS = { cumplimiento: 95, disponibilidad: 98, alertas: 10, tiempo_atencion: 30 }
// Nombres, unidades y decimales de las variables en el informe (los mismos que el PDF).
export const VARIABLE_INFORME = {
  TEMP: { corta: 'Temperatura', nombre: 'Temperatura', unidad: '°C', decimales: 1 },
  HUM: { corta: 'Humedad', nombre: 'Humedad', unidad: '%HR', decimales: 1 },
  AIRE: { corta: 'Aire', nombre: 'Calidad del aire', unidad: 'ppm', decimales: 0 },
}

const VISIBLES = {
  EJECUTIVO: ['analisis', 'cifras', 'comparativo', 'cumplimiento', 'serie'],
  CUMPLIMIENTO: ['analisis', 'cumplimiento', 'disponibilidad', 'gestion_alertas', 'incidentes', 'observaciones'],
  INCIDENTES: ['alertas', 'gestion_alertas', 'incidentes', 'observaciones'],
  OPERATIVO: [
    'alertas', 'analisis', 'cifras', 'disponibilidad', 'dispositivos', 'gestion_alertas', 'serie',
    'var:AIRE', 'var:HUM', 'var:TEMP',
  ],
}
const VISIBLES_OPERATIVO_BASE = VISIBLES.OPERATIVO.filter(
  (id) => !['disponibilidad', 'dispositivos', 'gestion_alertas'].includes(id),
)

export function plantillaFormal(r, ed) {
  if (ed?.editando) return null
  const formato = ed?.formato
  // El formato de `ed` manda si el usuario eligió otro en la barra o si es una vista previa (sin
  // reporte guardado). Si no, decide la plantilla que el servidor guardó con el reporte
  // (`formato_plantilla`, vacía en un formato propio). Solo si la respuesta no la trae (mocks
  // viejos) se cae a la regla anterior: el formato del catálogo, su nombre o sus tarjetas.
  if (formato?.num != null && (ed.elegido || !r?.formato)) {
    return PLANTILLAS.includes(formato.plantilla) ? formato.plantilla : null
  }
  if (r && r.formato_plantilla !== undefined) {
    return PLANTILLAS.includes(r.formato_plantilla) ? r.formato_plantilla : null
  }
  if (formato?.num != null && formato.num === Number(r.formato)) {
    return PLANTILLAS.includes(formato.plantilla) ? formato.plantilla : null
  }
  const porNombre = NOMBRE_PLANTILLA[r?.formato_nombre]
  if (porNombre) return porNombre
  const conf = ed?.conf
  if (!conf?.orden) return null
  const visibles = conf.orden.filter((id) => !(conf.ocultos ?? []).includes(id)).sort()
  const comparar = (lista) => lista.length === visibles.length && lista.every((id, i) => id === visibles[i])
  if (comparar(VISIBLES_OPERATIVO_BASE)) return 'OPERATIVO'
  for (const [plantilla, lista] of Object.entries(VISIBLES)) {
    if (comparar(lista)) return plantilla
  }
  return null
}

const RANGOS_MOCK = {
  Moldeo: { TEMP: { min: 20, max: 26.5 }, HUM: { min: 35, max: 60 }, AIRE: { min: 0, max: 1100 } },
  Laboratorio: { TEMP: { min: 18, max: 23 }, HUM: { min: 38, max: 57 }, AIRE: { min: 0, max: 800 } },
  Guardería: { TEMP: { min: 20, max: 26 }, HUM: { min: 35, max: 60 }, AIRE: { min: 0, max: 950 } },
  Almacén: { TEMP: { min: 14, max: 25 }, HUM: { min: 40, max: 65 }, AIRE: { min: 0, max: 900 } },
  Urgencias: { TEMP: { min: 20, max: 24 }, HUM: { min: 40, max: 55 }, AIRE: { min: 0, max: 900 } },
}

const decimalDe = (codigo) => VARIABLE[codigo]?.decimales ?? 1
// Tope del eje de un conteo, como `_tope_redondo` del PDF: el doble de un paso redondo (1, 2, 2.5,
// 5 × 10ⁿ, entero), así las marcas 0, mitad y tope son enteras.
export function topeRedondo(valor) {
  const mitad = Math.max(1, Number(valor) / 2)
  const escala = 10 ** Math.floor(Math.log10(mitad))
  for (const factor of [1, 2, 2.5, 5, 10]) {
    const paso = factor * escala
    if (paso >= mitad && Number.isInteger(paso)) return paso * 2
  }
  return Math.ceil(mitad) * 2
}

export const numero = (valor, dec = 1) => (valor == null || Number.isNaN(Number(valor)) ? '—' : Number(valor).toFixed(dec))
const redondear = (valor) => Math.round(Number(valor) * 100) / 100
const suma = (lista) => lista.reduce((total, valor) => total + (Number(valor) || 0), 0)
const limitar = (valor, min, max) => Math.max(min, Math.min(max, valor))

// Rango de advertencia solo para los datos de ejemplo del modo simulado.
function rangoMock(area, codigo) {
  const porArea = RANGOS_MOCK[area] ?? RANGOS_MOCK.Moldeo
  const rango = porArea?.[codigo] ?? RANGOS_MOCK.Moldeo[codigo]
  return { ...rango, mixto: false }
}

function puntosDeSerie(c, codigo, area, r) {
  const variable = (c.variables ?? []).find((v) => v.variable === codigo)
  const rango = USAR_MOCKS ? rangoMock(area, codigo) : null
  const fuente = c.serie?.variable === codigo ? c.serie.puntos ?? [] : []
  if (fuente.length) {
    const puntos = fuente.map((punto) => {
      const etiqueta = Array.isArray(punto) ? punto[0] : punto.label ?? punto.etiqueta
      const valor = Number(Array.isArray(punto) ? punto[1] : punto.value ?? punto.promedio)
      return {
        etiqueta,
        promedio: valor,
        fuera: Boolean(rango && (valor < rango.min || valor > rango.max)),
      }
    })
    return { variable: codigo, rango, puntos }
  }
  if (!USAR_MOCKS) return { variable: codigo, rango, puntos: [] }
  const inicio = new Date(r.periodo_inicio)
  const fin = new Date(r.periodo_fin)
  const dias = Math.max(1, Math.round((fin - inicio) / 86400000))
  const base = Number(variable?.promedio ?? 0)
  const amplitud = (rango ? (rango.max - rango.min) : Math.abs(base) || 10) * 0.08
  const n = dias <= 1 ? 24 : Math.min(30, dias)
  const puntos = Array.from({ length: n }, (_, i) => {
    const fecha = new Date(inicio)
    if (n === 24) fecha.setHours(i)
    else fecha.setDate(fecha.getDate() + Math.floor((i * dias) / n))
    const etiqueta = n === 24
      ? `${String(i).padStart(2, '0')}:00`
      : dias <= 7
        ? DIAS[(fecha.getDay() + 6) % 7]
        : `${fecha.getDate()} ${MESES[fecha.getMonth()]}`
    const valor = redondear(base + Math.sin(i * 1.1 + codigo.length) * amplitud)
    return {
      etiqueta,
      promedio: valor,
      fuera: Boolean(rango && (valor < rango.min || valor > rango.max)),
    }
  })
  return { variable: codigo, rango, puntos }
}

function hallazgosDe(datos) {
  const { graficas, variables, cumplimiento, disponibilidad, observaciones } = datos
  const salida = []
  const global = graficas.cumplimiento_global?.dentro_pct
  const meta = graficas.metas?.cumplimiento ?? 95
  if (global) {
    salida.push(
      `Cumplimiento global de ${Number(global).toFixed(1)} % (${global >= meta ? 'por encima' : 'por debajo'} de la meta de ${meta} %).`,
    )
  }
  const filas = ['TEMP', 'HUM', 'AIRE']
    .filter((codigo) => cumplimiento?.[codigo] && typeof cumplimiento[codigo] === 'object')
    .map((codigo) => ({ codigo, ...cumplimiento[codigo] }))
  if (filas.length) {
    const peor = [...filas].sort((a, b) => a.dentro_pct - b.dentro_pct)[0]
    const nombre = (variables.find((v) => v.variable === peor.codigo)?.variable && VARIABLE[peor.codigo]?.corta) || peor.codigo
    salida.push(`${nombre}: ${Number(peor.dentro_pct).toFixed(1)} % dentro de rango (${duracionLegible(peor.fuera_min)} fuera).`)
  }
  const barras = (graficas.barras_cumplimiento?.filas ?? []).filter((fila) => fila.valor != null)
  if (barras.length) {
    const peor = [...barras].sort((a, b) => a.valor - b.valor)[0]
    const unidad = graficas.intervalo_barras === 'hora' ? 'Hora' : 'Día'
    salida.push(`${unidad} con menor cumplimiento: ${peor.etiqueta} (${Number(peor.valor).toFixed(1)} %).`)
  }
  const calor = graficas.mapa_calor
  if (calor?.max) {
    let mejor = { dia: 0, hora: 0, valor: 0 }
    calor.valores.forEach((fila, dia) => fila.forEach((valor, hora) => {
      if (valor > mejor.valor) mejor = { dia, hora, valor }
    }))
    salida.push(
      `Las fallas se concentran el ${String(DIAS[mejor.dia] ?? '').toLowerCase()} a las ${String(mejor.hora).padStart(2, '0')}:00 (${mejor.valor} lecturas fuera de rango).`,
    )
  } else if (calor) {
    salida.push('Sin lecturas fuera de rango en el periodo.')
  }
  const equipos = Object.entries(disponibilidad ?? {})
  if (equipos.length) {
    const [codigo, info] = [...equipos].sort((a, b) => (a[1].pct ?? 100) - (b[1].pct ?? 100))[0]
    salida.push(`Menor disponibilidad: ${info.nombre || codigo} (${Number(info.pct ?? 0).toFixed(1)} %).`)
  } else if (observaciones?.length) {
    salida.push('Hay observaciones registradas por el equipo en el periodo.')
  }
  return salida.slice(0, 5)
}

function graficasMock(datos) {
  const { c, variables, area, r, cumplimiento } = datos
  const presente = variables.map((v) => v.variable)
  if (!presente.length) return null
  const principal = c.serie?.variable && presente.includes(c.serie.variable)
    ? c.serie.variable
    : [...presente].sort((a, b) => (c.serie?.variable === b) - (c.serie?.variable === a))[0]
  const series = {}
  const rangos = {}
  for (const codigo of presente) {
    const serie = puntosDeSerie(c, codigo, area, r)
    series[codigo] = serie
    if (serie.rango) rangos[codigo] = serie.rango
  }
  const puntos = series[principal]?.puntos ?? []
  const etiquetas = puntos.length ? puntos.map((p) => p.etiqueta) : ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
  const lecturas = suma(variables.map((v) => v.lecturas ?? 0))
  const dentroPonderado = suma(
    presente.map((codigo) => (cumplimiento?.[codigo]?.dentro_pct ?? 0) * (cumplimiento?.[codigo]?.lecturas ?? 0)),
  )
  const lecturasComp = suma(presente.map((codigo) => cumplimiento?.[codigo]?.lecturas ?? 0))
  const globalPct = lecturasComp ? dentroPonderado / lecturasComp : 95
  const totalAlertas = suma(variables.map((v) => v.alertas))
  const barras = etiquetas.map((etiqueta, i) => ({
    etiqueta,
    valor: redondear(limitar(globalPct + Math.sin(i * 1.4 + 0.4) * 2.1, 50, 100)),
  }))
  const alertasBarras = etiquetas.map((etiqueta, i) => ({
    etiqueta,
    valor: totalAlertas ? Math.max(0, Math.round(totalAlertas / etiquetas.length + Math.sin(i * 1.9) * (totalAlertas / etiquetas.length))) : 0,
  }))
  const matriz = Array.from({ length: 7 }, () => Array(24).fill(0))
  for (let k = 0; k < Math.max(0, totalAlertas); k += 1) {
    const dia = (k * 3 + 1) % 7
    const hora = (8 + k * 5) % 24
    matriz[dia][hora] += 1
  }
  const maximo = Math.max(0, ...matriz.flat())
  const horas = new Date(r.periodo_fin) - new Date(r.periodo_inicio) <= 86400000
  return {
    metas: { ...METAS },
    principal,
    rangos,
    series,
    intervalo_barras: horas ? 'hora' : 'dia',
    barras_cumplimiento: { meta: 95, sentido: 'mayor', unidad: '%', filas: barras },
    barras_alertas: { meta: 10, sentido: 'menor', unidad: '', filas: alertasBarras },
    mapa_calor: { dias: [...DIAS], horas: [...Array(24).keys()], valores: matriz, max: maximo, unidad: 'fallas' },
    cumplimiento_global: {
      dentro_pct: redondear(globalPct),
      fuera_min: suma(presente.map((codigo) => cumplimiento?.[codigo]?.fuera_min ?? 0)),
      lecturas: lecturasComp || lecturas,
    },
    hallazgos: [],
  }
}

export function prepararFormal(r, areas = [], _ed = null) {
  const c = r?.cifras ?? {}
  const variables = (Array.isArray(c.variables) ? c.variables : []).filter(Boolean)
  const area = areas.find((a) => a.num === r.area)?.nombre ?? c.alcance ?? 'Toda la organización'
  const cumplimiento = c.cumplimiento && typeof c.cumplimiento === 'object' ? { ...c.cumplimiento } : null
  const base = { c, variables, area, r, cumplimiento: cumplimiento ?? {} }
  let graficas = cumplimiento?.graficas ?? c.graficas ?? null
  if (!graficas && USAR_MOCKS) graficas = graficasMock(base)
  if (!graficas) {
    const principal = c.serie?.variable ?? variables[0]?.variable ?? 'TEMP'
    graficas = {
      metas: { ...METAS },
      principal,
      rangos: {},
      series: {
        [principal]: { variable: principal, rango: null, puntos: (c.serie?.puntos ?? []).map((p) => ({
          etiqueta: Array.isArray(p) ? p[0] : p.label,
          promedio: Number(Array.isArray(p) ? p[1] : p.value),
          fuera: false,
        })) },
      },
      intervalo_barras: 'dia',
      barras_cumplimiento: { meta: 95, sentido: 'mayor', unidad: '%', filas: [] },
      barras_alertas: { meta: 10, sentido: 'menor', unidad: '', filas: [] },
      mapa_calor: { dias: [...DIAS], horas: [...Array(24).keys()], valores: Array.from({ length: 7 }, () => Array(24).fill(0)), max: 0 },
      cumplimiento_global: { dentro_pct: null, fuera_min: 0, lecturas: 0 },
      hallazgos: [],
    }
  }
  if (!graficas.hallazgos?.length) {
    graficas = {
      ...graficas,
      hallazgos: hallazgosDe({
        ...base,
        graficas,
        disponibilidad: c.disponibilidad ?? {},
        observaciones: c.observaciones ?? [],
      }),
    }
  }
  if (!graficas.metas) graficas.metas = { ...METAS }
  if (!graficas.series) graficas.series = {}
  for (const variable of variables) {
    if (!graficas.series[variable.variable]) {
      const serie = puntosDeSerie(c, variable.variable, area, r)
      if (serie.puntos.length) graficas.series[variable.variable] = serie
    }
  }
  const fuenteDetalle = graficas.detalle_lecturas?.length
    ? graficas.detalle_lecturas
    : (c.por_dispositivo ?? [])
  const detalle = fuenteDetalle.map((fila) => ({
    codigo: fila.codigo,
    nombre: fila.nombre || fila.codigo,
    area: fila.area || '—',
    ...fila,
  }))
  if (!detalle.length && Array.isArray(c.dispositivos)) {
    for (const [i, nombre] of c.dispositivos.entries()) {
      detalle.push({ codigo: `D-${i + 1}`, nombre, area })
    }
  }
  const alertasTotal = (c.gestion_alertas?.total ?? suma(variables.map((v) => v.alertas)))
  const origen = ORIGEN[r.origen] ?? ORIGEN.MANUAL
  const generado = r.fecha_generacion ? new Date(r.fecha_generacion) : null
  const dispositivos = Array.isArray(c.dispositivos) ? c.dispositivos : []
  const dispositivosTotal = graficas.dispositivos_total ?? c.dispositivos_total ?? dispositivos.length
  return {
    ...base,
    graficas,
    detalle,
    dispositivosTotal,
    alertasTotal,
    titulo: r.titulo || c.titulo || 'Reporte de monitoreo ambiental',
    alcance: c.alcance || area,
    periodoTexto: periodo(r.periodo_inicio, r.periodo_fin),
    generadoTexto: generado ? `${fechaLarga(r.fecha_generacion)}, ${hora(r.fecha_generacion)}` : '',
    origen,
    dias: Math.max(1, Math.round((new Date(r.periodo_fin) - new Date(r.periodo_inicio)) / 86400000)),
    lecturas: c.lecturas ?? suma(variables.map((v) => v.lecturas ?? 0)),
    dispositivos,
    disponibilidad: c.disponibilidad ?? {},
    incidentes: Array.isArray(c.incidentes) ? c.incidentes : [],
    incidentesTotal: graficas.incidentes_total ?? c.incidentes_total ?? (c.incidentes?.length ?? 0),
    observaciones: Array.isArray(c.observaciones) ? c.observaciones : [],
    gestion: c.gestion_alertas ?? {},
    cumplimiento,
    decimalDe,
  }
}

export function filasLecturas(detalle) {
  return [...detalle]
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es') || String(a.area).localeCompare(String(b.area), 'es'))
    .map((fila) => {
      const celdas = ['TEMP', 'HUM', 'AIRE'].map((codigo) => {
        const info = fila[codigo]
        if (!info || info.promedio == null) return '—'
        const dec = decimalDe(codigo)
        return `${numero(info.minimo, dec)} / ${numero(info.promedio, dec)} / ${numero(info.maximo, dec)}`
      })
      return { nombre: fila.nombre, area: fila.area, celdas }
    })
}

export function filasIncidentes(incidentes) {
  return incidentes.map((incidente) => {
    const dec = decimalDe(incidente.variable)
    const pico = incidente.valor_pico == null ? '—' : `${numero(incidente.valor_pico, dec)} ${VARIABLE_INFORME[incidente.variable]?.unidad ?? ''}`.trim()
    return {
      dispositivo: incidente.dispositivo,
      variable: incidente.variable_nombre || VARIABLE[incidente.variable]?.corta || incidente.variable,
      inicio: `${fechaCorta(incidente.inicio)} ${hora(incidente.inicio)}`,
      duracion: duracionLegible(incidente.duracion_min),
      pico,
      nivel: incidente.nivel,
    }
  })
}
