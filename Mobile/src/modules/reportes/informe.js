// Datos del informe de reportes en la app: normaliza las cifras de la API (variables como
// objeto, series y gráficas formales) y los datos de ejemplo del modo simulado para que la
// composición y las gráficas sean las mismas que en la web y el PDF.
import { USAR_MOCKS } from '../../services/config'
import { fechaLarga, hora as horaTexto, miles, periodo } from '../../utils/formato'
import { duracion as duracionLegible } from './tableros/datos'

export const METAS = { cumplimiento: 95, disponibilidad: 98, alertas: 10, tiempo_atencion: 30 }
export const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
export const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const INFO_VARIABLE = {
  TEMP: { corta: 'Temperatura', unidad: '°C', decimales: 1, color: '#B36A00' },
  HUM: { corta: 'Humedad', unidad: '%HR', decimales: 1, color: '#2F6DB3' },
  AIRE: { corta: 'Aire', unidad: 'ppm', decimales: 0, color: '#0E7C86' },
}
const ORIGEN = { MANUAL: 'Manual', PROGRAMADO: 'Programado', AGENTE: 'Nico AI' }
const PLANTILLAS = { Ejecutivo: 'EJECUTIVO', Cumplimiento: 'CUMPLIMIENTO', 'Operativo detallado': 'OPERATIVO', Incidentes: 'INCIDENTES' }
const RANGOS_MOCK = {
  Moldeo: { TEMP: { min: 20, max: 26.5 }, HUM: { min: 35, max: 60 }, AIRE: { min: 0, max: 1100 } },
  Laboratorio: { TEMP: { min: 18, max: 23 }, HUM: { min: 38, max: 57 }, AIRE: { min: 0, max: 800 } },
  Guardería: { TEMP: { min: 20, max: 26 }, HUM: { min: 35, max: 60 }, AIRE: { min: 0, max: 950 } },
  Almacén: { TEMP: { min: 14, max: 25 }, HUM: { min: 40, max: 65 }, AIRE: { min: 0, max: 900 } },
}

export const numero = (valor, dec = 1) =>
  valor == null || !Number.isFinite(Number(valor)) ? '—' : Number(valor).toFixed(dec)

const sum = (lista) => lista.reduce((total, x) => total + (Number(x) || 0), 0)
const redondear = (v) => Math.round(Number(v) * 100) / 100
const limitar = (v, min, max) => Math.max(min, Math.min(max, v))

// La API manda `formato_plantilla` (la misma regla del PDF; "" = formato propio). El nombre
// solo cuenta si el campo no viene (modo simulado).
export function plantillaInforme(r) {
  if (r?.formato_plantilla !== undefined) return r.formato_plantilla || null
  return PLANTILLAS[r?.formato_nombre] || null
}

export function colorEstado(valor, meta, sentido = 'mayor', paleta) {
  if (valor == null || !Number.isFinite(Number(valor))) return paleta.textMuted
  const n = Number(valor)
  if (sentido === 'menor') {
    if (n <= meta) return paleta.chartOk
    return n <= meta * 1.2 ? paleta.chartWarn : paleta.chartDanger
  }
  if (n >= meta) return paleta.chartOk
  return n >= meta * 0.95 ? paleta.chartWarn : paleta.chartDanger
}

function variablesDe(c) {
  const crudas = c?.variables
  if (Array.isArray(crudas)) return crudas.filter(Boolean)
  if (crudas && typeof crudas === 'object') {
    return ['TEMP', 'HUM', 'AIRE'].filter((codigo) => crudas[codigo]).map((codigo) => ({
      variable: codigo,
      ...crudas[codigo],
    }))
  }
  return []
}

function serieMock(codigo, variable, r, area) {
  const rango = RANGOS_MOCK[area]?.[codigo] ?? RANGOS_MOCK.Moldeo[codigo]
  const inicio = new Date(r.periodo_inicio)
  const fin = new Date(r.periodo_fin)
  const dias = Math.max(1, Math.round((fin - inicio) / 86400000))
  const base = Number(variable?.promedio ?? 0)
  const amplitud = ((rango.max - rango.min) || Math.abs(base) || 10) * 0.08
  const n = dias <= 1 ? 24 : Math.min(30, dias)
  const puntos = Array.from({ length: n }, (_, i) => {
    const fecha = new Date(inicio)
    if (n === 24) fecha.setHours(i)
    else fecha.setDate(fecha.getDate() + Math.floor((i * dias) / n))
    const etiqueta = n === 24
      ? `${String(i).padStart(2, '0')}:00`
      : dias <= 7 ? DIAS[(fecha.getDay() + 6) % 7] : `${fecha.getDate()} ${MESES[fecha.getMonth()]}`
    const promedio = redondear(base + Math.sin(i * 1.1 + codigo.length) * amplitud)
    return { etiqueta, promedio, fuera: promedio < rango.min || promedio > rango.max }
  })
  return { variable: codigo, rango: { ...rango, mixto: false }, puntos }
}

function etiquetaPunto(t, porHora) {
  const fecha = new Date(t)
  if (Number.isNaN(fecha.getTime())) return ''
  return porHora ? horaTexto(t) : `${fecha.getDate()} ${MESES[fecha.getMonth()]}`
}

function seriesViejas(c) {
  const porHora = c.intervalo_serie === 'hora'
  const salida = {}
  for (const [codigo, puntos] of Object.entries(c.series ?? {})) {
    if (!INFO_VARIABLE[codigo] || !Array.isArray(puntos)) continue
    salida[codigo] = {
      variable: codigo,
      rango: null,
      puntos: puntos
        .filter((p) => Number.isFinite(Number(p?.promedio)))
        .map((p) => ({ etiqueta: etiquetaPunto(p.t, porHora), promedio: Number(p.promedio), fuera: false })),
    }
  }
  return salida
}

function graficasFallback(c, variables, r, area, cumplimiento, lecturas) {
  const presentes = variables.map((v) => v.variable)
  if (!presentes.length) return null
  const principal = c.serie?.variable && presentes.includes(c.serie.variable)
    ? c.serie.variable : presentes[0]
  const rangos = {}
  const series = {}
  for (const codigo of presentes) {
    const serie = serieMock(codigo, variables.find((v) => v.variable === codigo), r, area)
    series[codigo] = serie
    rangos[codigo] = serie.rango
  }
  const puntos = series[principal]?.puntos ?? []
  const etiquetas = puntos.length ? puntos.map((p) => p.etiqueta) : ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
  const lecturasComp = sum(presentes.map((codigo) => cumplimiento?.[codigo]?.lecturas ?? 0))
  const dentro = sum(presentes.map((codigo) => (cumplimiento?.[codigo]?.dentro_pct ?? 0) * (cumplimiento?.[codigo]?.lecturas ?? 0)))
  const globalPct = lecturasComp ? dentro / lecturasComp : 0
  const totalAlertas = sum(variables.map((v) => v.alertas))
  const matriz = Array.from({ length: 7 }, () => Array(24).fill(0))
  for (let k = 0; k < Math.max(0, totalAlertas); k += 1) matriz[(k * 3 + 1) % 7][(8 + k * 5) % 24] += 1
  const horas = new Date(r.periodo_fin) - new Date(r.periodo_inicio) <= 86400000
  return {
    metas: { ...METAS },
    principal,
    rangos,
    series,
    intervalo_barras: horas ? 'hora' : 'dia',
    barras_cumplimiento: {
      meta: 95, sentido: 'mayor', unidad: '%',
      filas: etiquetas.map((etiqueta, i) => ({
        etiqueta,
        valor: redondear(limitar(globalPct + Math.sin(i * 1.4 + 0.4) * 2.1, 50, 100)),
      })),
    },
    barras_alertas: {
      meta: 10, sentido: 'menor', unidad: '',
      filas: etiquetas.map((etiqueta, i) => ({
        etiqueta,
        valor: totalAlertas ? Math.max(0, Math.round(totalAlertas / etiquetas.length + Math.sin(i * 1.9) * (totalAlertas / etiquetas.length))) : 0,
      })),
    },
    mapa_calor: {
      dias: [...DIAS], horas: Array.from({ length: 24 }, (_, i) => i), valores: matriz,
      max: Math.max(0, ...matriz.flat()), unidad: 'fallas',
    },
    cumplimiento_global: {
      dentro_pct: redondear(globalPct),
      fuera_min: sum(presentes.map((codigo) => cumplimiento?.[codigo]?.fuera_min ?? 0)),
      lecturas: lecturasComp || lecturas,
    },
    hallazgos: [],
  }
}

function hallazgosDe(datos) {
  const { graficas, cumplimiento, disponibilidad, observaciones } = datos
  const salida = []
  const global = graficas.cumplimiento_global?.dentro_pct
  const meta = graficas.metas?.cumplimiento ?? 95
  if (global) salida.push(`Cumplimiento global de ${Number(global).toFixed(1)} % (${global >= meta ? 'por encima' : 'por debajo'} de la meta de ${meta} %).`)
  const filas = ['TEMP', 'HUM', 'AIRE'].filter((c) => cumplimiento?.[c] && typeof cumplimiento[c] === 'object')
  if (filas.length) {
    const peor = filas.map((codigo) => ({ codigo, ...cumplimiento[codigo] })).sort((a, b) => a.dentro_pct - b.dentro_pct)[0]
    salida.push(`${INFO_VARIABLE[peor.codigo]?.corta ?? peor.codigo}: ${Number(peor.dentro_pct).toFixed(1)} % dentro de rango (${duracionLegible(peor.fuera_min)} fuera).`)
  }
  const barras = (graficas.barras_cumplimiento?.filas ?? []).filter((f) => f.valor != null)
  if (barras.length) {
    const peor = [...barras].sort((a, b) => a.valor - b.valor)[0]
    salida.push(`${graficas.intervalo_barras === 'hora' ? 'Hora' : 'Día'} con menor cumplimiento: ${peor.etiqueta} (${Number(peor.valor).toFixed(1)} %).`)
  }
  const calor = graficas.mapa_calor
  if (calor?.max) {
    let mejor = { dia: 0, hora: 0, valor: 0 }
    calor.valores.forEach((fila, dia) => fila.forEach((valor, hora) => { if (valor > mejor.valor) mejor = { dia, hora, valor } }))
    salida.push(`Las fallas se concentran el ${DIAS[mejor.dia].toLowerCase()} a las ${String(mejor.hora).padStart(2, '0')}:00 (${mejor.valor} lecturas fuera de rango).`)
  } else if (calor) salida.push('Sin lecturas fuera de rango en el periodo.')
  const equipos = Object.entries(disponibilidad ?? {})
  if (equipos.length) {
    const [codigo, info] = [...equipos].sort((a, b) => (a[1].pct ?? 100) - (b[1].pct ?? 100))[0]
    salida.push(`Menor disponibilidad: ${info.nombre || codigo} (${Number(info.pct ?? 0).toFixed(1)} %).`)
  } else if (observaciones?.length) salida.push('Hay observaciones registradas por el equipo en el periodo.')
  return salida.slice(0, 5)
}

export function prepararInforme(r) {
  const c = r?.cifras ?? {}
  let variables = variablesDe(c).map((v) => ({ ...v }))
  const area = r?.area_nombre || c.alcance || 'Toda la organización'
  const cumplimiento = c.cumplimiento && typeof c.cumplimiento === 'object' ? { ...c.cumplimiento } : {}
  let graficas = cumplimiento.graficas ?? c.graficas ?? null
  const lecturas = c.lecturas ?? sum(variables.map((v) => v.muestras ?? v.lecturas ?? 0))
  if (USAR_MOCKS && variables.length && variables.every((v) => v.alertas == null)) {
    const total = Number(c.alertas?.total ?? 0)
    const hum = total ? Math.min(total, Math.max(1, Math.round(total * 0.5))) : 0
    const temp = total ? Math.min(total - hum, Math.max(0, Math.round(total * 0.25))) : 0
    const aire = Math.max(0, total - hum - temp)
    const reparto = { TEMP: temp, HUM: hum, AIRE: aire }
    variables = variables.map((v) => ({ ...v, alertas: reparto[v.variable] ?? 0 }))
  }
  if (!graficas && USAR_MOCKS) {
    const mockCumplimiento = {}
    for (const v of variables) {
      mockCumplimiento[v.variable] = {
        dentro_pct: redondear(limitar(100 - (v.alertas ?? 0) * 1.5, 40, 100)),
        fuera_min: redondear((v.alertas ?? 0) * 3.5),
        lecturas: v.muestras ?? Math.round(lecturas / Math.max(1, variables.length)),
      }
    }
    Object.assign(cumplimiento, mockCumplimiento)
    graficas = graficasFallback(c, variables, r, area, cumplimiento, lecturas)
  }
  if (!graficas) {
    // Reporte generado antes de las gráficas formales: la tendencia sale de `series` (sin rango).
    graficas = {
      metas: { ...METAS }, principal: c.serie?.variable ?? variables[0]?.variable ?? 'TEMP', rangos: {},
      series: seriesViejas(c), intervalo_barras: 'dia',
      barras_cumplimiento: { meta: 95, sentido: 'mayor', unidad: '%', filas: [] },
      barras_alertas: { meta: 10, sentido: 'menor', unidad: '', filas: [] },
      mapa_calor: { dias: [...DIAS], horas: Array.from({ length: 24 }, (_, i) => i), valores: Array.from({ length: 7 }, () => Array(24).fill(0)), max: 0 },
      cumplimiento_global: { dentro_pct: null, fuera_min: 0, lecturas: 0 },
      hallazgos: [],
    }
  }
  if (!graficas.metas) graficas.metas = { ...METAS }
  if (!graficas.series) graficas.series = {}
  if (!graficas.hallazgos?.length) {
    graficas = {
      ...graficas,
      hallazgos: hallazgosDe({ graficas, cumplimiento, disponibilidad: c.disponibilidad ?? {}, observaciones: c.observaciones ?? [] }),
    }
  }
  let disponibilidad = c.disponibilidad && typeof c.disponibilidad === 'object' ? { ...c.disponibilidad } : {}
  let incidentes = Array.isArray(c.incidentes) ? c.incidentes : []
  let observaciones = Array.isArray(c.observaciones) ? c.observaciones : []
  let gestion = c.gestion_alertas && typeof c.gestion_alertas === 'object' ? { ...c.gestion_alertas } : {}
  const alertasTotal = c.alertas?.total ?? sum(variables.map((v) => v.alertas)) ?? gestion.total ?? 0
  let detalle = (Array.isArray(graficas.detalle_lecturas) && graficas.detalle_lecturas.length
    ? graficas.detalle_lecturas
    : Array.isArray(c.por_dispositivo) ? c.por_dispositivo : []
  ).map((fila) => ({ ...fila }))
  let dispositivos = Array.isArray(c.dispositivos)
    ? c.dispositivos
    : Object.keys(c.dispositivos ?? {}).map((codigo) => c.dispositivos[codigo]?.nombre || codigo)
  if (USAR_MOCKS) {
    if (!Object.keys(disponibilidad).length) {
      const pcts = [98.4, 95.2, 91.6]
      disponibilidad = Object.fromEntries(pcts.map((pct, i) => {
        const codigo = `${area.slice(0, 3).toUpperCase()}-0${i + 1}`
        return [codigo, { nombre: `${area} · Núcleo 0${i + 1}`, area, pct, recibidas: 1100 - i * 80, esperadas: 1140, huecos: [{ inicio: r.periodo_inicio, minutos: 12 + i * 18 }] }]
      }))
    }
    if (!detalle.length) {
      detalle = Object.entries(disponibilidad).map(([codigo, info], i) => {
        const fila = { codigo, nombre: info.nombre || codigo, area: info.area || area }
        for (const v of variables) {
          const amplitud = i * 0.2
          fila[v.variable] = {
            minimo: redondear((v.minimo ?? 0) + amplitud),
            promedio: redondear((v.promedio ?? 0) + amplitud / 2),
            maximo: redondear(v.maximo ?? 0),
          }
        }
        return fila
      })
    }
    if (!gestion.total && !gestion.estados) {
      const pendientes = alertasTotal ? 1 : 0
      gestion = {
        total: alertasTotal,
        estados: {
          ATENDIDA: Math.max(0, alertasTotal - pendientes),
          DESCARTADA: 0,
          PENDIENTE: pendientes,
        },
        tiempo_medio_min: 24.5,
        responsables: alertasTotal ? [{ usuario: 'Equipo del área', total: Math.max(1, alertasTotal - pendientes) }] : [],
      }
    }
    if (!incidentes.length) {
      const conAlertas = [...variables].sort((a, b) => (b.alertas ?? 0) - (a.alertas ?? 0))
      incidentes = conAlertas.slice(0, Math.min(2, conAlertas.length)).map((v, i) => ({
        dispositivo: `${area} · Núcleo 0${i + 1}`,
        dispositivo_codigo: `${area.slice(0, 3).toUpperCase()}-0${i + 1}`,
        area,
        variable: v.variable,
        variable_nombre: (INFO_VARIABLE[v.variable] ?? INFO_VARIABLE.TEMP).corta,
        inicio: r.periodo_inicio,
        duracion_min: i === 0 ? 42 : 14,
        valor_pico: v.maximo,
        nivel: i === 0 ? 'PELIGRO' : 'ADVERTENCIA',
      }))
    }
    if (!observaciones.length) {
      const primera = variables[0]
      observaciones = primera ? [{
        fecha: r.periodo_inicio,
        dispositivo: `${area} · Núcleo 01`,
        dispositivo_codigo: `${area.slice(0, 3).toUpperCase()}-01`,
        area,
        variable: primera.variable,
        variable_codigo: primera.variable,
        variable_nombre: (INFO_VARIABLE[primera.variable] ?? INFO_VARIABLE.TEMP).corta,
        usuario: 'Equipo del área',
        texto: 'Se revisó el área y se atendió la alerta del periodo.',
      }] : []
    }
    if (!dispositivos.length) dispositivos = Object.values(disponibilidad).map((info) => info.nombre).filter(Boolean)
  }
  const generado = r.fecha_generacion ? new Date(r.fecha_generacion) : null
  return {
    r, c, area, variables, cumplimiento, graficas, disponibilidad, incidentes, observaciones,
    gestion, alertasTotal, detalle, dispositivos, lecturas,
    incidentesTotal: graficas.incidentes_total ?? c.incidentes_total ?? incidentes.length,
    dispositivosTotal: graficas.dispositivos_total ?? c.dispositivos_total ?? dispositivos.length,
    hallazgos: graficas.hallazgos,
    titulo: r.titulo || c.titulo || 'Reporte de monitoreo ambiental',
    folio: r.num ? `R-${String(r.num).padStart(4, '0')}` : 'Vista previa',
    periodoTexto: periodo(r.periodo_inicio, r.periodo_fin),
    generadoTexto: generado ? `${fechaLarga(r.fecha_generacion)}, ${horaTexto(r.fecha_generacion)}` : '',
    origen: ORIGEN[r.origen] ?? 'Manual',
    dias: Math.max(1, Math.round((new Date(r.periodo_fin) - new Date(r.periodo_inicio)) / 86400000)),
    plantilla: plantillaInforme(r),
    miles,
  }
}
