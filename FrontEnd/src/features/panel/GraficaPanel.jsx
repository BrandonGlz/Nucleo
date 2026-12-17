import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Card } from '../../design-system/componentes/index.js'
import { ObservadorTamano, smoothPath, tamanoContenido } from '../../design-system/componentes/core/nc-lib.js'
import { EsqueletoGrafica } from '../../components/Esqueleto'
import { nivelLectura, UNIDAD, VARIABLE } from '../../utils/convertir'
import { avisoUltima, fechaCorta, hora } from '../../utils/formato'
import { resumenSerie } from './utilidadesGraficas'
import './graficasPanel.css'

// Gráficas del Panel y del Detalle de dispositivo (Umbrales sigue con GraficaAjustable).
// Cada variable tiene su codificación (Context/frontend/estructura-frontend.md › Panel):
// - TEMP: línea del promedio con un degradado vertical anclado a los valores del umbral (azul en
//   el mínimo, celeste, verde en el punto medio, naranja, rojo en el máximo) con cualquier zoom.
// - HUM: franja de confort (rango de advertencia), sombra del mín–máx de cada intervalo y línea
//   del promedio, en azul.
// - AIRE: una columna flotante por intervalo (de su mínimo a su pico) con una marca en el
//   promedio, verde y en ámbar o rojo según el nivel del pico.
// Las tres: eje y ajustado a los datos (umbrales fuera de la vista como píldora con flecha), eje x
// de tiempo con los huecos sin lecturas comprimidos en un corte rotulado, y cursor compartido.

const HORA = 3600 * 1000
const DIA = 24 * HORA
// Rótulo del nivel en el tooltip y en la descripción: nunca solo el color.
const TEXTO_NIVEL = { normal: 'normal', warning: 'advertencia', critical: 'peligro' }
const PESO = { normal: 0, warning: 1, critical: 2 }
const PASOS_X = [HORA, 2 * HORA, 3 * HORA, 4 * HORA, 6 * HORA, 12 * HORA, DIA, 2 * DIA, 3 * DIA, 7 * DIA]

const fmt = (v, d = 1) => Number(v).toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d })
const peor = (a, b) => (PESO[a] >= PESO[b] ? a : b)

// Alto y ancho del espacio libre de la tarjeta (como GraficaAjustable).
function useTamano() {
  const ref = useRef(null)
  const [tam, setTam] = useState([0, 0])
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ObservadorTamano(([e]) => {
      const [w, h] = e ? [e.contentRect.width, e.contentRect.height] : tamanoContenido(el)
      setTam([Math.floor(w), Math.floor(h)])
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, tam]
}

// Marcas del eje x alineadas a horas o días locales, con a lo más una cada ~72 px.
function marcasX(t0, t1, iw) {
  const caben = Math.max(2, Math.floor(iw / 72))
  const paso = PASOS_X.find((p) => (t1 - t0) / p <= caben) ?? PASOS_X.at(-1)
  const d = new Date(t0)
  d.setMinutes(0, 0, 0)
  if (paso >= DIA) d.setHours(0)
  else d.setHours(Math.floor(d.getHours() / (paso / HORA)) * (paso / HORA))
  const marcas = []
  for (let t = d.getTime(); t <= t1 && marcas.length < 40; ) {
    if (t >= t0) {
      const f = new Date(t)
      const medianoche = f.getHours() === 0 && f.getMinutes() === 0
      marcas.push({ t, texto: paso >= DIA || medianoche ? fechaCorta(f) : hora(f) })
    }
    const sig = new Date(t)
    if (paso >= DIA) sig.setDate(sig.getDate() + paso / DIA)
    else sig.setHours(sig.getHours() + paso / HORA)
    t = sig.getTime()
  }
  return marcas
}

// Tramos continuos: un hueco mayor a 1.5 intervalos corta la línea.
function tramos(datos, intervalo) {
  const res = []
  datos.forEach((d, i) => {
    if (i === 0 || d.t - datos[i - 1].t > intervalo * 1.5) res.push([])
    res.at(-1).push(d)
  })
  return res
}

// Marcas redondas del eje y (1, 2, 2.5, 5 × 10^n) dentro de [bajo, alto], a lo más `pasos` + 1.
function marcasY(bajo, alto, pasos) {
  const bruto = (alto - bajo) / pasos
  const mag = Math.pow(10, Math.floor(Math.log10(bruto)))
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= bruto)
  const ticks = []
  for (let v = Math.ceil(bajo / paso - 1e-9) * paso; v <= alto + 1e-9; v += paso) ticks.push(+v.toFixed(6))
  return { ticks, decimalesEje: paso < 1 ? (paso < 0.1 ? 2 : 1) : paso % 1 ? 1 : 0 }
}

const GAP = 26 // ancho de un corte del eje x
// Margen mínimo del eje y: una serie casi plana no se exagera.
const SPAN_MIN = { TEMP: 2, HUM: 5, AIRE: 60 }

const duracion = (ms) => {
  const dias = Math.round(ms / DIA)
  if (dias >= 2) return `${dias} días`
  if (ms >= 20 * HORA) return '1 día'
  return `${Math.max(1, Math.round(ms / HORA))} h`
}

// Umbrales que se dibujan como línea: temperatura y humedad sus límites de peligro (el degradado y
// la franja de confort ya marcan la advertencia); el aire, advertencia y peligro.
function umbralesDe(variable, lim) {
  if (!lim) return []
  const adv = (v) => ({ v, texto: `Advertencia ${fmt(v, 0)}`, tono: 'advertencia' })
  const pel = (v) => ({ v, texto: `Peligro ${fmt(v, 0)}`, tono: 'peligro' })
  if (variable !== 'AIRE') return [pel(lim.pmin), pel(lim.pmax)]
  // El aire no tiene mínimo útil: un límite inferior en 0 no se muestra.
  return [adv(lim.amin), adv(lim.amax), pel(lim.pmin), pel(lim.pmax)].filter((x) => x.v > 0)
}

function Pildora({ x1, y, texto, tono }) {
  const ancho = texto.length * 6.1 + 16
  return (
    <g className={`ui-gpanel__pildora ui-gpanel__pildora--${tono}`}>
      <rect x={x1 - ancho} y={y} width={ancho} height={17} rx={8.5} />
      <text x={x1 - ancho / 2} y={y + 12} textAnchor="middle">
        {texto}
      </text>
    </g>
  )
}

// Tooltip pegado al punto (como `ChartTooltip` del sistema de diseño: se voltea y no se sale del
// contenedor), pero que además esquiva las píldoras de umbral: si caería encima de una, se corre a su
// izquierda o se sube/baja lo justo para que se sigan leyendo.
function TooltipPanel({ x, y, ancho, alto, evitar, children }) {
  const ref = useRef(null)
  // Se coloca midiéndose a sí mismo, en cada render y antes de pintar (sin estado: no hay parpadeo).
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    const margen = 8
    const hueco = 4
    const acotar = (l, t) => [Math.max(margen, Math.min(ancho - w - margen, l)), Math.max(margen, Math.min(alto - h - margen, t))]
    let left = x + 12
    if (left + w > ancho - margen) left = x - 12 - w
    let top = y - h - 10
    if (top < margen) top = y + 14
    ;[left, top] = acotar(left, top)
    const toca = (r, l, t) => l < r.x2 && l + w > r.x1 && t < r.y2 && t + h > r.y1
    const choque = evitar.find((r) => toca(r, left, top))
    if (choque) {
      const candidatos = [
        acotar(choque.x1 - hueco - w, top),
        acotar(left, choque.y1 - hueco - h),
        acotar(left, choque.y2 + hueco),
      ].filter(([l, t]) => !evitar.some((r) => toca(r, l, t)))
      if (candidatos.length) {
        const lejos = (c) => Math.hypot(c[0] - left, c[1] - top)
        ;[left, top] = candidatos.sort((c1, c2) => lejos(c1) - lejos(c2))[0]
      }
    }
    el.style.left = `${left}px`
    el.style.top = `${top}px`
  })
  return (
    <div ref={ref} className="nc-tooltip nc-tooltip--libre">
      {children}
    </div>
  )
}

export function GraficaPanel({ variable, puntos, umbral: u, periodo, unidad, decimales = 1, vacio, cursor }) {
  const [ref, [W, H]] = useTamano()
  const id = useId().replace(/:/g, '')

  const datos = (puntos ?? []).map((p) => ({
    t: new Date(p.periodo).getTime(),
    iso: p.periodo,
    prom: Number(p.promedio),
    min: Number(p.minimo ?? p.promedio),
    max: Number(p.maximo ?? p.promedio),
  }))
  const intervalo = periodo === '30' ? DIA : HORA
  const lim = u
    ? { pmin: Number(u.peligro_min), amin: Number(u.advertencia_min), amax: Number(u.advertencia_max), pmax: Number(u.peligro_max) }
    : null

  if (!datos.length) {
    return (
      <div ref={ref} className="ui-grafica">
        <div className="nc-trend nc-trend--vacia">{vacio || 'Sin lecturas en este periodo'}</div>
      </div>
    )
  }
  if (W < 60 || H < 60) return <div ref={ref} className="ui-grafica" />

  const compacta = H < 150
  const padL = 44
  const padR = 16
  const padT = 10
  const padB = 24
  const iw = W - padL - padR
  const ih = H - padT - padB
  const pasos = ih < 60 ? 2 : ih < 110 ? 3 : 5
  const conTexto = ih >= 60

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
  // La vista es exactamente ese rango; las marcas son valores redondos dentro de él.
  const mn = bajo
  const mx = alto
  const { ticks, decimalesEje } = marcasY(bajo, alto, pasos)
  const Y = (v) => padT + ih - ((v - mn) / (mx - mn || 1)) * ih
  const dentro = (v) => v >= mn - 1e-9 && v <= mx + 1e-9

  // Eje x por tramos: cada tramo continuo ocupa su parte proporcional y entre tramos va un corte fijo.
  const segs = tramos(datos, intervalo)
  const casillas = segs.map((sg) => Math.round((sg.at(-1).t - sg[0].t) / intervalo) + 1)
  const total = casillas.reduce((a, b) => a + b, 0)
  const gap = segs.length > 1 ? Math.max(10, Math.min(GAP, (iw * 0.35) / (segs.length - 1))) : 0
  const paso = (iw - gap * (segs.length - 1)) / total
  const inicio = []
  segs.reduce((x, sg, k) => {
    inicio.push(x)
    return x + casillas[k] * paso + gap
  }, padL)
  const posT = (k, t) => inicio[k] + ((t - segs[k][0].t) / intervalo + 0.5) * paso
  segs.forEach((sg, k) => sg.forEach((d) => (d.x = posT(k, d.t))))

  const cortes = segs.slice(1).map((sg, k) => {
    const fin = inicio[k] + casillas[k] * paso
    return { x: fin + gap / 2, ms: sg[0].t - segs[k].at(-1).t - intervalo }
  })

  // Rótulo de cada corte en el renglón de las fechas (mismo lugar en las tres): «⋯ 8 días sin
  // lecturas», o «⋯ 8 días» si no cabe entre sus vecinos.
  let finAnterior = padL
  cortes.forEach((c, k) => {
    for (const texto of [`⋯ ${duracion(c.ms)} sin lecturas`, `⋯ ${duracion(c.ms)}`]) {
      const a = texto.length * 5.4
      const x = Math.max(padL + a / 2, Math.min(W - padR - a / 2, c.x))
      const sig = k < cortes.length - 1 ? cortes[k + 1].x - 30 : W
      if (x - a / 2 >= finAnterior + 8 && x + a / 2 <= sig) {
        c.rotulo = { texto, x, desde: x - a / 2, hasta: x + a / 2 }
        finAnterior = x + a / 2
        break
      }
    }
  })

  // Marcas del eje x tramo por tramo, separadas al menos 60 px y lejos de los cortes y sus rótulos.
  const marcas = []
  segs.forEach((sg, k) => {
    for (const m of marcasX(sg[0].t - intervalo / 2, sg.at(-1).t + intervalo / 2, casillas[k] * paso)) {
      const x = posT(k, m.t)
      if (x < padL + 14 || x > W - padR - 14) continue
      if (cortes.some((c) => Math.abs(c.x - x) < 22 || (c.rotulo && x + 34 > c.rotulo.desde && x - 34 < c.rotulo.hasta))) continue
      if (marcas.length && x - marcas.at(-1).x < 60) continue
      marcas.push({ x, texto: m.texto })
    }
  })

  const nivel = (d) => (variable === 'TEMP' ? nivelLectura(d.prom, u) : peor(nivelLectura(d.max, u), nivelLectura(d.min, u)))

  // Cursor compartido: el intervalo más cercano a la hora señalada (en cualquiera de las tres).
  const cercano = (t) => datos.reduce((m, d, i) => (Math.abs(d.t - t) < Math.abs(datos[m].t - t) ? i : m), 0)
  const porX = (clientX, caja) => {
    const x = clientX - caja.left
    return datos.reduce((m, d, i) => (Math.abs(d.x - x) < Math.abs(datos[m].x - x) ? i : m), 0)
  }
  const eventos = cursor
    ? {
        onMouseMove: (e) => cursor.poner(datos[porX(e.clientX, e.currentTarget.getBoundingClientRect())].t),
        onMouseLeave: cursor.quitar,
        onTouchStart: (e) => e.touches[0] && cursor.poner(datos[porX(e.touches[0].clientX, e.currentTarget.getBoundingClientRect())].t),
        onTouchMove: (e) => e.touches[0] && cursor.poner(datos[porX(e.touches[0].clientX, e.currentTarget.getBoundingClientRect())].t),
        onTouchEnd: cursor.soltar,
        onTouchCancel: cursor.quitar,
      }
    : {}
  const cur = cursor?.t != null ? datos[cercano(cursor.t)] : null

  // Umbrales: línea con píldora si caen en la vista; si no, una píldora con flecha en el borde
  // (el más cercano de cada lado).
  const umbrales = umbralesDe(variable, lim)
  const visibles = umbrales.filter((x) => dentro(x.v))
  const arriba = umbrales.filter((x) => x.v > mx).sort((a, b) => a.v - b.v)[0]
  const abajo = umbrales.filter((x) => x.v < mn).sort((a, b) => b.v - a.v)[0]
  const xFin = W - padR
  const pildoras = []
  for (const x of visibles) {
    const y = Y(x.v)
    let ty = y - 20 < padT - 4 ? y + 3 : y - 20
    if (ty + 17 > padT + ih) ty = y - 20
    pildoras.push({ ...x, y: ty, linea: y })
  }
  if (arriba) pildoras.push({ ...arriba, texto: `${arriba.texto} ↑`, y: padT })
  if (abajo) pildoras.push({ ...abajo, texto: `${abajo.texto} ↓`, y: padT + ih - 18 })
  // Dos píldoras cercanas no se enciman: la de abajo baja lo justo (o sube si no cabe).
  pildoras.sort((a, b) => a.y - b.y)
  for (let k = 1; k < pildoras.length; k++) {
    const prev = pildoras[k - 1]
    if (pildoras[k].y < prev.y + 19) pildoras[k].y = prev.y + 19 + 17 > padT + ih ? prev.y - 19 : prev.y + 19
  }

  const ultimo = datos.at(-1)
  const extremos = datos.reduce((a, d) => [Math.min(a[0], d.min), Math.max(a[1], d.max)], [Infinity, -Infinity])
  const descripcion =
    variable === 'AIRE'
      ? `Pico del periodo ${fmt(extremos[1], 0)} ${unidad}; último promedio ${fmt(ultimo.prom, 0)} ${unidad} (${TEXTO_NIVEL[nivelLectura(ultimo.max, u)]})`
      : `De ${fmt(extremos[0], decimales)} a ${fmt(extremos[1], decimales)} ${unidad}; último ${fmt(ultimo.prom, decimales)} ${unidad} (${TEXTO_NIVEL[nivelLectura(ultimo.prom, u)]})`
  const textoUmbral = lim ? `umbral ${fmt(lim.pmin, 0)}–${fmt(lim.pmax, 0)} ${unidad}` : 'sin umbral'

  const P = (d, campo) => [+d.x.toFixed(1), +Y(d[campo]).toFixed(1)]
  const fondoY = padT + ih

  let trazo = null
  if (variable === 'TEMP') {
    // Degradado en coordenadas del eje, anclado a los valores del umbral: un valor tiene el mismo
    // color con cualquier zoom (los cortes pueden quedar fuera de la vista).
    const lo = lim ? lim.pmin : mn
    const hi = lim ? lim.pmax : mx
    trazo = (
      <>
        <defs>
          <linearGradient id={`tg${id}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={Y(lo)} y2={Y(hi)}>
            <stop offset="0" className="ui-gpanel__c0" />
            <stop offset="0.25" className="ui-gpanel__c1" />
            <stop offset="0.5" className="ui-gpanel__c2" />
            <stop offset="0.72" className="ui-gpanel__c3" />
            <stop offset="1" className="ui-gpanel__c4" />
          </linearGradient>
          <linearGradient id={`tm${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.32" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.04" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          {/* En unidades de cada área: el brillo sigue a la línea y no queda un bloque plano */}
          <mask id={`tk${id}`} maskUnits="objectBoundingBox" maskContentUnits="objectBoundingBox" x="0" y="0" width="1" height="1">
            <rect x="0" y="0" width="1" height="1" fill={`url(#tm${id})`} />
          </mask>
        </defs>
        {/* Escala fina pegada al eje: la parte del degradado que cae en la vista */}
        <rect x={padL - 4} y={padT} width={2} height={ih} rx={1} fill={`url(#tg${id})`} className="ui-gpanel__escala" />
        {segs.map((sg) => {
          const p = sg.map((d) => P(d, 'prom'))
          if (p.length < 2) return null
          return <path key={`a${sg[0].t}`} d={`${smoothPath(p)} L${p.at(-1)[0]} ${fondoY} L${p[0][0]} ${fondoY} Z`} fill={`url(#tg${id})`} mask={`url(#tk${id})`} />
        })}
        {segs.map((sg) => {
          const p = sg.map((d) => P(d, 'prom'))
          return p.length > 1 ? (
            <path key={`l${sg[0].t}`} d={smoothPath(p)} className="ui-gpanel__linea" stroke={`url(#tg${id})`} />
          ) : (
            <circle key={`l${sg[0].t}`} cx={p[0][0]} cy={p[0][1]} r={2.5} fill={`url(#tg${id})`} />
          )
        })}
      </>
    )
  } else if (variable === 'HUM') {
    trazo = (
      <>
        {segs.map((sg) => {
          const media = sg.map((d) => P(d, 'prom'))
          if (sg.length < 2) return <circle key={`h${sg[0].t}`} cx={media[0][0]} cy={media[0][1]} r={2.5} className="ui-gpanel__hum-punto" />
          const sup = sg.map((d) => P(d, 'max'))
          const inf = sg.map((d) => P(d, 'min')).reverse()
          return (
            <g key={`h${sg[0].t}`}>
              <path d={`${smoothPath(sup)} L${smoothPath(inf).slice(1)} Z`} className="ui-gpanel__hum-rango" />
              <path d={smoothPath(media)} className="ui-gpanel__linea ui-gpanel__linea--hum" />
            </g>
          )
        })}
        {/* Intervalos que salieron del confort: punto en el extremo que se salió */}
        {datos.map((d) => {
          const n = nivel(d)
          if (n === 'normal') return null
          const v = nivelLectura(d.max, u) !== 'normal' ? d.max : d.min
          return <circle key={`f${d.t}`} cx={d.x} cy={Y(v)} r={3.5} className={`ui-gpanel__fuera ui-gpanel__fuera--${n}`} />
        })}
      </>
    )
  } else {
    const bw = Math.max(1.5, Math.min(10, paso * 0.5))
    trazo = datos.map((d) => {
      const y0 = Y(d.max)
      const altoB = Math.max(2, Y(d.min) - y0)
      const atenuada = cur && cur !== d
      return (
        <g key={`b${d.t}`} className={atenuada ? 'ui-gpanel__columna is-atenuada' : 'ui-gpanel__columna'}>
          <rect x={d.x - bw / 2} y={y0} width={bw} height={altoB} rx={Math.min(2, bw / 2)} className={`ui-gpanel__barra ui-gpanel__barra--${nivelLectura(d.max, u)}`} />
          {bw >= 5 && altoB > 4 && <line x1={d.x - bw / 2} x2={d.x + bw / 2} y1={Y(d.prom)} y2={Y(d.prom)} className="ui-gpanel__muesca" />}
        </g>
      )
    })
  }

  // Franja de confort de la humedad, recortada a la vista.
  const confort =
    variable === 'HUM' && lim && lim.amax > mn && lim.amin < mx ? (
      <rect x={padL} width={iw} y={Y(Math.min(lim.amax, mx))} height={Y(Math.max(lim.amin, mn)) - Y(Math.min(lim.amax, mx))} className="ui-gpanel__confort" />
    ) : null

  const valorCur = cur ? (variable === 'AIRE' ? cur.max : cur.prom) : null
  const nivelCur = cur ? (variable === 'TEMP' ? nivelLectura(cur.prom, u) : nivel(cur)) : null
  const tiempo = (d) => (periodo === '30' ? fechaCorta(d.iso) : `${fechaCorta(d.iso)} · ${hora(d.iso)}`)
  const colorPunto = variable === 'TEMP' ? { fill: `url(#tg${id})` } : undefined
  const clasePunto = (d) => `ui-gpanel__actual ui-gpanel__actual--${variable === 'AIRE' ? nivelLectura(d.max, u) : 'serie'}`

  return (
    <div ref={ref} className="ui-grafica">
      <div className={`nc-trend ui-gpanel${compacta ? ' ui-gpanel--compacta' : ''}`}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${descripcion}. ${textoUmbral}.`} {...eventos}>
          {confort}
          {ticks.map((v) => (
            <g key={`y${v}`}>
              <line x1={padL} x2={xFin} y1={Y(v)} y2={Y(v)} className="ui-gpanel__rejilla" />
              <text x={padL - 10} y={Y(v) + 4} textAnchor="end" className="ui-gpanel__eje">
                {fmt(v, decimalesEje)}
              </text>
            </g>
          ))}
          {marcas.map((m) => (
            <text key={`x${m.x}`} x={m.x} y={H - 6} textAnchor="middle" className="ui-gpanel__eje">
              {m.texto}
            </text>
          ))}
          {pildoras.filter((p) => p.linea != null).map((p) => (
            <line key={`u${p.v}`} x1={padL} x2={xFin} y1={p.linea} y2={p.linea} className={`ui-gpanel__umbral ui-gpanel__umbral--${p.tono}`} />
          ))}
          {trazo}
          {/* Cortes del eje x: línea punteada, dos rayitas sobre el eje y la duración del hueco */}
          {cortes.map((c) => (
            <g key={`c${c.x}`} className="ui-gpanel__corte">
              <title>{`${duracion(c.ms)} sin lecturas`}</title>
              <line x1={c.x} x2={c.x} y1={padT} y2={fondoY} className="ui-gpanel__corte-linea" />
              <path d={`M${c.x - 5} ${fondoY + 4} l4 -8 M${c.x + 1} ${fondoY + 4} l4 -8`} className="ui-gpanel__corte-rayas" />
              {c.rotulo && (
                <text x={c.rotulo.x} y={H - 6} textAnchor="middle">
                  {c.rotulo.texto}
                </text>
              )}
            </g>
          ))}
          {conTexto && pildoras.map((p) => <Pildora key={`p${p.texto}`} x1={xFin} y={p.y} texto={p.texto} tono={p.tono} />)}
          {cur ? (
            <g className="ui-gpanel__cursor">
              <line x1={cur.x} x2={cur.x} y1={padT} y2={fondoY} className="nc-trend__cursor" />
              <circle cx={cur.x} cy={Y(cur.prom)} r={4.5} className={clasePunto(cur)} style={colorPunto} />
            </g>
          ) : (
            // Dato actual: el mismo marcador discreto en las tres, pegado al final de la serie
            <circle cx={ultimo.x} cy={Y(ultimo.prom)} r={4} className={clasePunto(ultimo)} style={colorPunto} />
          )}
          <rect x={padL} y={padT} width={iw} height={ih} fill="transparent" />
        </svg>
        {cur && (
          <TooltipPanel
            x={cur.x}
            y={Y(valorCur)}
            ancho={W}
            alto={H}
            evitar={conTexto ? pildoras.map((p) => ({ x1: xFin - (p.texto.length * 6.1 + 16), x2: xFin, y1: p.y, y2: p.y + 17 })) : []}
          >
            <span className="nc-tooltip__time">{tiempo(cur)}</span>
            <span className="nc-tooltip__value">
              {variable === 'AIRE' ? 'Pico ' : ''}
              {fmt(valorCur, variable === 'AIRE' ? 0 : decimales)}
              <small> {unidad} · {TEXTO_NIVEL[nivelCur]}</small>
            </span>
            <span className="ui-gpanel__detalle">
              {variable === 'AIRE'
                ? `promedio ${fmt(cur.prom, 0)} · mín ${fmt(cur.min, 0)}`
                : `promedio · rango ${fmt(cur.min, decimales)}–${fmt(cur.max, decimales)}`}
            </span>
            <span className="ui-gpanel__detalle">{textoUmbral}</span>
          </TooltipPanel>
        )}
      </div>
    </div>
  )
}

// Leyenda de cada gráfica (cabecera, arriba a la derecha): mismas muestras y texto en las tres.
const Muestra = ({ tipo, children, title }) => (
  <span title={title}>
    <i className={`ui-gpanel-leyenda__muestra ui-gpanel-leyenda__muestra--${tipo}`} aria-hidden="true" />
    {children}
  </span>
)
export function LeyendaPanel({ variable, umbral: u, unidad, periodo }) {
  const cada = periodo === '30' ? 'día' : 'hora'
  if (variable === 'TEMP') {
    if (!u) return null
    const [lo, hi] = [Number(u.peligro_min), Number(u.peligro_max)]
    return (
      <p className="ui-gpanel-leyenda">
        <Muestra tipo="degradado" title="Azul cerca del mínimo, celeste en la parte baja, verde en el punto medio, naranja arriba del medio y rojo cerca del máximo">
          {fmt(lo, 0)}–{fmt(hi, 0)} {unidad}
        </Muestra>
        <span className="ui-sr-only">
          Color de la línea según el umbral: azul cerca del mínimo, verde en el punto medio ({fmt((lo + hi) / 2, 1)} {unidad}) y rojo cerca del máximo.
        </span>
      </p>
    )
  }
  if (variable === 'HUM') {
    return (
      <p className="ui-gpanel-leyenda">
        <Muestra tipo="confort">{u ? `Confort ${fmt(Number(u.advertencia_min), 0)}–${fmt(Number(u.advertencia_max), 0)}` : 'Confort'}</Muestra>
        <Muestra tipo="rango">Mín–máx</Muestra>
        <span className="ui-sr-only">La sombra azul va del mínimo al máximo de cada {cada}; la línea es el promedio.</span>
      </p>
    )
  }
  return (
    <p className="ui-gpanel-leyenda">
      <Muestra tipo="normal">Normal</Muestra>
      <Muestra tipo="warning">Advertencia</Muestra>
      <Muestra tipo="critical">Peligro</Muestra>
      <span className="ui-sr-only">Cada columna va del mínimo al pico de la {cada}; la marca horizontal es el promedio.</span>
    </p>
  )
}

// Tarjeta de una variable: título, resumen del periodo, leyenda y gráfica (o su esqueleto mientras
// carga). La usan el Panel y el Detalle de dispositivo para que se vean y se comporten igual.
export function TarjetaGrafica({ variable, datos, umbral: u, dispositivo, periodo, cursor, className = '' }) {
  const info = VARIABLE[variable]
  const unidad = UNIDAD[variable]
  const resumen = datos ? resumenSerie(variable, datos.puntos, unidad, info.decimales) : 'Cargando lecturas…'
  return (
    <Card className={`nc-grow ui-panel-grafica ${className}`.trim()}>
      <div className="nc-card__head ui-panel-grafica__cabeza">
        <div className="ui-panel-grafica__titulos">
          <h3 className="nc-card__title">{info.etiqueta}</h3>
          {/* Una sola línea (con «…» si no cabe) para que las tarjetas queden alineadas; el aviso va
              abreviado y el texto completo, con la fecha de las últimas lecturas, en el title. */}
          <p className="nc-card__sub ui-panel-grafica__sub" title={datos?.ultima ? `${resumen} · ${avisoUltima(datos.ultima)}` : undefined}>
            {/* Resumen del periodo; el umbral está en la leyenda y en el tooltip */}
            <span className="ui-gpanel-resumen">{resumen}</span>
            {datos?.ultima && <span className="ui-aviso-ultima"> · Sin lecturas recientes</span>}
          </p>
        </div>
        <LeyendaPanel variable={variable} umbral={u} unidad={unidad} periodo={periodo} />
      </div>
      {datos ? (
        <GraficaPanel
          variable={variable}
          puntos={datos.puntos}
          umbral={u}
          periodo={periodo}
          unidad={unidad}
          decimales={info.decimales}
          cursor={cursor}
          vacio={`Sin lecturas de ${dispositivo?.nombre ?? 'este dispositivo'} en este periodo`}
        />
      ) : (
        <div className="ui-grafica">
          <EsqueletoGrafica alto="100%" />
        </div>
      )}
    </Card>
  )
}
