// Cálculo puro de las gráficas de variable (sin React ni react-native): prepara los puntos de
// `/lecturas/serie/`, ajusta el eje y a los datos, comprime los huecos sin lecturas en un corte,
// coloca marcas, umbrales y píldoras. Es la versión de la app de `features/panel/GraficaPanel.jsx`
// (web); lo dibuja `components/graficas/GraficaVariable.js`. Pruebas en `graficas.test.mjs`.

export const HORA = 3600 * 1000
export const DIA = 24 * HORA

// Rango → desde cuándo y con qué agrupación (los de Panel e Histórico).
export const RANGOS = [
  { id: '24h', label: '24 h', ms: DIA, intervalo: 'hora' },
  { id: '7d', label: '7 días', ms: 7 * DIA, intervalo: 'hora' },
  { id: '30d', label: '30 días', ms: 30 * DIA, intervalo: 'dia' },
]
export const MS_INTERVALO = { minuto: 60 * 1000, hora: HORA, dia: DIA }

export const TEXTO_NIVEL = { normal: 'normal', warning: 'advertencia', critical: 'peligro' }
const PESO = { normal: 0, warning: 1, critical: 2 }
const peor = (a, b) => (PESO[a] >= PESO[b] ? a : b)
const PASOS_X = [HORA, 2 * HORA, 3 * HORA, 4 * HORA, 6 * HORA, 12 * HORA, DIA, 2 * DIA, 3 * DIA, 7 * DIA]
// Margen mínimo del eje y: una serie casi plana no se exagera.
const SPAN_MIN = { TEMP: 2, HUM: 5, AIRE: 60 }
const CORTE = 22 // ancho de un corte del eje x

export const fmt = (v, d = 1) => Number(v).toFixed(d)

// Umbral de la API → límites numéricos (o null).
export function limitesDe(u) {
  if (!u) return null
  const lim = { pmin: Number(u.peligro_min), amin: Number(u.advertencia_min), amax: Number(u.advertencia_max), pmax: Number(u.peligro_max) }
  return Object.values(lim).every(Number.isFinite) ? lim : null
}

// Nivel de un valor contra los límites: normal, warning (fuera de advertencia) o critical.
export function nivelValor(v, lim) {
  if (!lim || v == null || !Number.isFinite(v)) return 'normal'
  if (v > lim.pmax || v < lim.pmin) return 'critical'
  if (v > lim.amax || v < lim.amin) return 'warning'
  return 'normal'
}

// Nivel de un intervalo: temperatura por su promedio, humedad por sus extremos y aire por su pico
// (un aire sin mínimo útil no se marca por abajo).
export function nivelDato(variable, d, lim) {
  if (variable === 'TEMP') return nivelValor(d.prom, lim)
  if (variable === 'AIRE') return nivelValor(d.max, lim)
  return peor(nivelValor(d.max, lim), nivelValor(d.min, lim))
}

// Puntos de la API → intervalos ordenados con números finitos (un NaN cierra la app en Android).
export function prepararPuntos(puntos) {
  const datos = []
  for (const p of puntos ?? []) {
    const prom = Number(p?.promedio)
    const t = new Date(p?.periodo).getTime()
    if (!Number.isFinite(prom) || !Number.isFinite(t)) continue
    const min = Number(p.minimo ?? prom)
    const max = Number(p.maximo ?? prom)
    datos.push({
      t,
      iso: p.periodo,
      prom,
      min: Number.isFinite(min) ? min : prom,
      max: Number.isFinite(max) ? max : prom,
      n: Number(p.muestras) || 1,
    })
  }
  return datos.sort((a, b) => a.t - b.t)
}

// Si hay más intervalos de los que caben (30 días por hora = 720), los junta por tiempo: promedio
// ponderado, mínimo de mínimos y máximo de máximos. Los huecos siguen siendo huecos.
export function agrupar(datos, maximo, intervalo) {
  if (datos.length <= maximo) return { datos, intervalo }
  const factor = Math.ceil(datos.length / maximo)
  const tam = intervalo * factor
  const cubos = new Map()
  for (const d of datos) {
    const k = Math.floor(d.t / tam)
    const c = cubos.get(k)
    if (!c) cubos.set(k, { t: d.t, iso: d.iso, suma: d.prom * d.n, n: d.n, min: d.min, max: d.max })
    else {
      c.suma += d.prom * d.n
      c.n += d.n
      c.min = Math.min(c.min, d.min)
      c.max = Math.max(c.max, d.max)
    }
  }
  return {
    datos: [...cubos.values()].map((c) => ({ t: c.t, iso: c.iso, prom: c.suma / c.n, min: c.min, max: c.max, n: c.n })),
    intervalo: tam,
  }
}

// Resumen del periodo: promedio ponderado por muestras, mínimo y máximo reales.
export function resumenDe(datos) {
  if (!datos.length) return null
  let suma = 0
  let peso = 0
  let min = Infinity
  let max = -Infinity
  for (const d of datos) {
    suma += d.prom * d.n
    peso += d.n
    min = Math.min(min, d.min)
    max = Math.max(max, d.max)
  }
  return { prom: suma / peso, min, max }
}

// Subtítulo: «Prom 19.8 °C · mín 16.9 · máx 20.9»; en aire, «Prom 540 ppm · pico 728».
export function textoResumen(variable, datos, unidad, decimales = 1) {
  const r = resumenDe(datos)
  if (!r) return 'Sin lecturas en este periodo'
  const d = variable === 'AIRE' ? 0 : decimales
  const prom = `Prom ${fmt(r.prom, d)} ${unidad}`
  return variable === 'AIRE' ? `${prom} · pico ${fmt(r.max, 0)}` : `${prom} · mín ${fmt(r.min, d)} · máx ${fmt(r.max, d)}`
}

// Marcas redondas del eje y (1, 2, 2.5, 5 × 10^n) dentro de [bajo, alto], a lo más `pasos` + 1.
export function marcasY(bajo, alto, pasos) {
  const bruto = (alto - bajo) / pasos
  const mag = 10 ** Math.floor(Math.log10(bruto))
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= bruto)
  const ticks = []
  for (let v = Math.ceil(bajo / paso - 1e-9) * paso; v <= alto + 1e-9; v += paso) ticks.push(+v.toFixed(6))
  return { ticks, decimalesEje: paso < 1 ? (paso < 0.1 ? 2 : 1) : paso % 1 ? 1 : 0 }
}

// Tramos continuos: un hueco mayor a 1.5 intervalos corta la línea.
export function tramos(datos, intervalo) {
  const res = []
  datos.forEach((d, i) => {
    if (i === 0 || d.t - datos[i - 1].t > intervalo * 1.5) res.push([])
    res.at(-1).push(d)
  })
  return res
}

export function duracion(ms) {
  const dias = Math.round(ms / DIA)
  if (dias >= 2) return `${dias} días`
  if (ms >= 20 * HORA) return '1 día'
  return `${Math.max(1, Math.round(ms / HORA))} h`
}

// Marcas del eje x alineadas a horas o días locales, con a lo más una cada ~64 px.
function marcasX(t0, t1, iw, texto) {
  const caben = Math.max(2, Math.floor(iw / 64))
  const paso = PASOS_X.find((p) => (t1 - t0) / p <= caben) ?? PASOS_X.at(-1)
  const d = new Date(t0)
  d.setMinutes(0, 0, 0)
  if (paso >= DIA) d.setHours(0)
  else d.setHours(Math.floor(d.getHours() / (paso / HORA)) * (paso / HORA))
  const marcas = []
  for (let t = d.getTime(); t <= t1 && marcas.length < 40; ) {
    if (t >= t0) {
      const f = new Date(t)
      marcas.push({ t, texto: texto(f, paso >= DIA || (f.getHours() === 0 && f.getMinutes() === 0)) })
    }
    const sig = new Date(t)
    if (paso >= DIA) sig.setDate(sig.getDate() + paso / DIA)
    else sig.setHours(sig.getHours() + paso / HORA)
    t = sig.getTime()
  }
  return marcas
}

// Umbrales que se dibujan como línea: temperatura y humedad sus límites de peligro (el degradado
// y la franja de confort ya marcan la advertencia); el aire, advertencia y peligro.
function umbralesDe(variable, lim) {
  if (!lim) return []
  const adv = (v) => ({ v, texto: `Advertencia ${fmt(v, 0)}`, tono: 'advertencia' })
  const pel = (v) => ({ v, texto: `Peligro ${fmt(v, 0)}`, tono: 'peligro' })
  if (variable !== 'AIRE') return [pel(lim.pmin), pel(lim.pmax)]
  // El aire no tiene mínimo útil: un límite inferior en 0 no se muestra.
  return [adv(lim.amin), adv(lim.amax), pel(lim.pmin), pel(lim.pmax)].filter((x) => x.v > 0)
}

// Curva suave por los puntos [x, y].
export function suave(pts) {
  if (!pts.length) return ''
  let d = `M${pts[0][0]} ${pts[0][1]}`
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]
    const [x1, y1] = pts[i]
    const m = +((x0 + x1) / 2).toFixed(1)
    d += ` C${m} ${y0} ${m} ${y1} ${x1} ${y1}`
  }
  return d
}

// Color de la escala de temperatura (azul → celeste → verde → naranja → rojo) para un valor entre
// los límites de peligro: así un valor tiene el mismo color con cualquier zoom.
export const PARADAS_TEMP = [0, 0.25, 0.5, 0.72, 1]
const aRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
export function colorEscala(valor, lo, hi, paleta) {
  const t = Math.max(0, Math.min(1, (valor - lo) / (hi - lo || 1)))
  const k = PARADAS_TEMP.findIndex((p) => p >= t)
  if (k <= 0) return paleta[0]
  const f = (t - PARADAS_TEMP[k - 1]) / (PARADAS_TEMP[k] - PARADAS_TEMP[k - 1])
  const a = aRgb(paleta[k - 1])
  const b = aRgb(paleta[k])
  return `#${a.map((x, i) => Math.round(x + (b[i] - x) * f).toString(16).padStart(2, '0')).join('')}`
}

// Todo lo geométrico de una gráfica para un ancho y alto dados.
// entrada: { variable, datos, intervalo (ms), lim, ancho, alto, texto(fecha, esDia) }
export function calcularModelo({ variable, datos: crudos, intervalo, lim, ancho: W, alto: H, texto }) {
  if (!crudos.length || W < 60 || H < 40) return null
  const compacta = H < 150
  const padL = 36
  const padR = 10
  const padT = compacta ? 6 : 10
  const padB = compacta ? 18 : 20
  const iw = W - padL - padR
  const ih = H - padT - padB
  const pasos = ih < 60 ? 2 : ih < 110 ? 3 : 4
  const conTexto = ih >= 50
  const datos = crudos.map((d) => ({ ...d }))

  // Eje y: rango de los datos más ~10 % de margen (con un mínimo para series casi planas).
  const vals = variable === 'TEMP' ? datos.map((d) => d.prom) : datos.flatMap((d) => [d.min, d.max])
  let bajo = Math.min(...vals)
  let alto = Math.max(...vals)
  const span = Math.max(alto - bajo, SPAN_MIN[variable])
  const centro = (alto + bajo) / 2
  bajo = Math.min(bajo, centro - span / 2) - span * 0.1
  alto = Math.max(alto, centro + span / 2) + span * 0.1
  if (variable !== 'TEMP') bajo = Math.max(0, bajo)
  if (variable === 'HUM') alto = Math.min(100, alto)
  const mn = bajo
  const mx = alto
  const { ticks: marcasEje, decimalesEje } = marcasY(bajo, alto, pasos)
  const Y = (v) => padT + ih - ((v - mn) / (mx - mn || 1)) * ih
  const dentro = (v) => v >= mn - 1e-9 && v <= mx + 1e-9
  const ticks = marcasEje.map((v) => ({ v, y: Y(v), texto: fmt(v, decimalesEje) }))

  // Eje x por tramos: cada tramo continuo ocupa su parte proporcional y entre tramos va un corte fijo.
  const segs = tramos(datos, intervalo)
  const casillas = segs.map((sg) => Math.round((sg.at(-1).t - sg[0].t) / intervalo) + 1)
  const total = casillas.reduce((a, b) => a + b, 0)
  const gap = segs.length > 1 ? Math.max(10, Math.min(CORTE, (iw * 0.3) / (segs.length - 1))) : 0
  const paso = (iw - gap * (segs.length - 1)) / total
  const inicio = []
  segs.reduce((x, sg, k) => {
    inicio.push(x)
    return x + casillas[k] * paso + gap
  }, padL)
  const posT = (k, t) => inicio[k] + ((t - segs[k][0].t) / intervalo + 0.5) * paso
  segs.forEach((sg, k) => sg.forEach((d) => (d.x = posT(k, d.t))))

  const cortes = segs.slice(1).map((sg, k) => ({
    x: inicio[k] + casillas[k] * paso + gap / 2,
    ms: sg[0].t - segs[k].at(-1).t - intervalo,
  }))
  // Rótulo de cada corte en el renglón de las fechas: «⋯ 8 días sin lecturas», o «⋯ 8 días» si no cabe.
  let finAnterior = padL
  cortes.forEach((c, k) => {
    for (const rotulo of [`⋯ ${duracion(c.ms)} sin lecturas`, `⋯ ${duracion(c.ms)}`]) {
      const a = rotulo.length * 5.2
      const x = Math.max(padL + a / 2, Math.min(W - padR - a / 2, c.x))
      const sig = k < cortes.length - 1 ? cortes[k + 1].x - 24 : W
      if (x - a / 2 >= finAnterior + 6 && x + a / 2 <= sig) {
        c.rotulo = { texto: rotulo, x, desde: x - a / 2, hasta: x + a / 2 }
        finAnterior = x + a / 2
        break
      }
    }
  })

  // Marcas del eje x tramo por tramo, separadas al menos 56 px y lejos de los cortes y sus rótulos.
  const marcas = []
  segs.forEach((sg, k) => {
    for (const m of marcasX(sg[0].t - intervalo / 2, sg.at(-1).t + intervalo / 2, casillas[k] * paso, texto)) {
      const x = posT(k, m.t)
      if (x < padL + 12 || x > W - padR - 12) continue
      if (cortes.some((c) => Math.abs(c.x - x) < 20 || (c.rotulo && x + 28 > c.rotulo.desde && x - 28 < c.rotulo.hasta))) continue
      if (marcas.length && x - marcas.at(-1).x < 56) continue
      marcas.push({ x, texto: m.texto })
    }
  })

  // Umbrales: línea con píldora si caen en la vista; si no, una píldora con flecha en el borde
  // (el más cercano de cada lado).
  const umbrales = umbralesDe(variable, lim)
  const arriba = umbrales.filter((x) => x.v > mx).sort((a, b) => a.v - b.v)[0]
  const abajo = umbrales.filter((x) => x.v < mn).sort((a, b) => b.v - a.v)[0]
  const lineas = []
  const pildoras = []
  for (const x of umbrales.filter((u) => dentro(u.v))) {
    const y = Y(x.v)
    let ty = y - 20 < padT - 4 ? y + 3 : y - 20
    if (ty + 17 > padT + ih) ty = y - 20
    lineas.push({ y, tono: x.tono })
    pildoras.push({ texto: x.texto, tono: x.tono, y: ty })
  }
  if (arriba) pildoras.push({ texto: `${arriba.texto} ↑`, tono: arriba.tono, y: padT })
  if (abajo) pildoras.push({ texto: `${abajo.texto} ↓`, tono: abajo.tono, y: padT + ih - 18 })
  // Dos píldoras cercanas no se enciman: la de abajo baja lo justo (o sube si no cabe).
  pildoras.sort((a, b) => a.y - b.y)
  for (let k = 1; k < pildoras.length; k++) {
    const prev = pildoras[k - 1]
    if (pildoras[k].y < prev.y + 19) pildoras[k].y = prev.y + 19 + 17 > padT + ih ? prev.y - 19 : prev.y + 19
  }

  return {
    variable, W, H, compacta, conTexto, padL, padR, padT, padB, iw, ih, mn, mx, Y, ticks,
    fondoY: padT + ih, xFin: W - padR, datos, segs, cortes, marcas, lineas, pildoras, paso, lim,
    // Intervalo más cercano a una hora (ms) o a una posición x (cursor sincronizado / dedo).
    cercano: (t) => datos.reduce((m, d, i) => (Math.abs(d.t - t) < Math.abs(datos[m].t - t) ? i : m), 0),
    porX: (x) => datos.reduce((m, d, i) => (Math.abs(d.x - x) < Math.abs(datos[m].x - x) ? i : m), 0),
  }
}

// Frase del intervalo señalado: «21.6 °C · normal», «Pico 910 ppm · advertencia».
export function lecturaCursor(variable, d, lim, unidad, decimales) {
  const nivel = nivelDato(variable, d, lim)
  const valor = variable === 'AIRE' ? d.max : d.prom
  const v = fmt(valor, variable === 'AIRE' ? 0 : decimales)
  return {
    nivel,
    valor,
    texto: `${variable === 'AIRE' ? 'Pico ' : ''}${v} ${unidad} · ${TEXTO_NIVEL[nivel]}`,
    detalle:
      variable === 'AIRE'
        ? `promedio ${fmt(d.prom, 0)} · mín ${fmt(d.min, 0)}`
        : `promedio · rango ${fmt(d.min, decimales)}–${fmt(d.max, decimales)}`,
  }
}

// Descripción para lectores de pantalla: extremos del periodo y último valor con su nivel.
export function descripcionGrafica(variable, datos, lim, unidad, decimales) {
  if (!datos.length) return 'Sin lecturas en este periodo'
  const r = resumenDe(datos)
  const ult = datos.at(-1)
  const umbral = lim ? `umbral ${fmt(lim.pmin, 0)}–${fmt(lim.pmax, 0)} ${unidad}` : 'sin umbral'
  const nivel = TEXTO_NIVEL[nivelDato(variable, ult, lim)]
  const cuerpo =
    variable === 'AIRE'
      ? `Pico del periodo ${fmt(r.max, 0)} ${unidad}; último promedio ${fmt(ult.prom, 0)} ${unidad} (${nivel})`
      : `De ${fmt(r.min, decimales)} a ${fmt(r.max, decimales)} ${unidad}; último ${fmt(ult.prom, decimales)} ${unidad} (${nivel})`
  return `${cuerpo}. ${umbral}.`
}
