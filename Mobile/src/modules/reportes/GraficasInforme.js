import { useState } from 'react'
import { View } from 'react-native'
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText, TSpan } from 'react-native-svg'
import { T } from '../../components/ui'
import { escalaBonita } from '../../components/ui/Graficas'
import { colors, conAlfa, font } from '../../theme'
import { colorEstado, DIAS, INFO_VARIABLE } from './informe'
import { duracion as duracionLegible } from './tableros/datos'

// La hoja del informe va siempre en claro, igual que en la web y el PDF.
const P = colors.light
const finito = (n) => typeof n === 'number' && Number.isFinite(n)
const fmt = (v, d = 1) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toFixed(d))

function useAncho() {
  const [ancho, setAncho] = useState(0)
  return [ancho, (e) => setAncho(Math.round(e.nativeEvent.layout.width))]
}

function tramosFuera(x1, y1, v1, x2, y2, v2, rango) {
  if (!rango) return []
  const lo = Number(rango.min)
  const hi = Number(rango.max)
  const criticos = [0, 1]
  if (v2 !== v1) {
    for (const borde of [lo, hi]) {
      const t = (borde - v1) / (v2 - v1)
      if (t > 0 && t < 1) criticos.push(t)
    }
  }
  criticos.sort((a, b) => a - b)
  const salida = []
  for (let i = 0; i < criticos.length - 1; i += 1) {
    const a = criticos[i]
    const b = criticos[i + 1]
    const v = v1 + (v2 - v1) * ((a + b) / 2)
    if (v < lo || v > hi) {
      salida.push([x1 + (x2 - x1) * a, y1 + (y2 - y1) * a, x1 + (x2 - x1) * b, y1 + (y2 - y1) * b])
    }
  }
  return salida
}

export function TendenciaInforme({ serie, altura = 170 }) {
  const [ancho, medir] = useAncho()
  const puntos = (serie?.puntos ?? []).filter((p) => finito(Number(p?.promedio)))
  // Sin un rango con los dos límites numéricos no hay banda: ninguna coordenada puede ser NaN.
  const rango = serie?.rango && finito(Number(serie.rango.min)) && finito(Number(serie.rango.max))
    ? { min: Number(serie.rango.min), max: Number(serie.rango.max) }
    : null
  if (!puntos.length) {
    return (
      <View style={{ height: altura, alignItems: 'center', justifyContent: 'center' }}>
        <T size={12} color={P.textMuted}>Sin serie en el periodo.</T>
      </View>
    )
  }
  const info = INFO_VARIABLE[serie?.variable] ?? INFO_VARIABLE.TEMP
  return (
    <View style={{ height: altura }} onLayout={medir}>
      {ancho > 0 ? (() => {
        const H = altura
        const padL = 32
        const padR = 8
        const padT = 10
        const padB = 20
        const iw = Math.max(20, ancho - padL - padR)
        const ih = Math.max(20, H - padT - padB)
        const valores = puntos.map((p) => Number(p.promedio))
        const todos = [...valores]
        if (rango) todos.push(Number(rango.min), Number(rango.max))
        const { mn, mx, ticks } = escalaBonita(Math.min(...todos), Math.max(...todos), 3)
        const X = (i) => padL + (puntos.length > 1 ? (i / (puntos.length - 1)) * iw : iw / 2)
        const Y = (v) => padT + ih - ((Number(v) - mn) / (mx - mn || 1)) * ih
        const pts = valores.map((v, i) => ({ x: X(i), y: Y(v), v }))
        const ruta = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
        const indices = puntos.length > 2 ? [0, Math.floor((puntos.length - 1) / 2), puntos.length - 1] : [0, puntos.length - 1]
        const color = info.color
        const eje = { fill: P.textMuted, fontSize: 10, fontFamily: font[500] }
        return (
          <Svg width={ancho} height={H}>
            {ticks.map((tv, i) => (
              <G key={`g${i}`}>
                <Line x1={padL} x2={ancho - padR} y1={Y(tv)} y2={Y(tv)} stroke={P.chartGrid} strokeDasharray="2 4" />
                <SvgText x={padL - 6} y={Y(tv) + 3} textAnchor="end" {...eje}>{fmt(tv, mx - mn < 4 ? 1 : 0)}</SvgText>
              </G>
            ))}
            {rango ? (
              <Rect
                x={padL}
                y={Math.min(Y(rango.max), Y(rango.min))}
                width={iw}
                height={Math.max(1, Math.abs(Y(rango.max) - Y(rango.min)))}
                fill={P.successSoft}
              />
            ) : null}
            <Path d={ruta} fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
            {pts.slice(0, -1).map((p, i) => {
              const q = pts[i + 1]
              return tramosFuera(p.x, p.y, p.v, q.x, q.y, q.v, rango).map(([x1, y1, x2, y2], j) => (
                <Line key={`f${i}-${j}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={P.chartDanger} strokeWidth={3} strokeLinecap="round" />
              ))
            })}
            {pts.map((p, i) => (rango && (p.v < rango.min || p.v > rango.max) ? (
              <Circle key={`p${i}`} cx={p.x} cy={p.y} r={2.6} fill={P.chartDanger} />
            ) : null))}
            {[0, ...indices].filter((v, i, a) => a.indexOf(v) === i).map((i) => {
              const etiqueta = String(puntos[i]?.etiqueta ?? '').slice(0, 9)
              const x = X(i)
              return (
                <SvgText
                  key={`x${i}`}
                  x={limitarTexto(x, padL, ancho - padR)}
                  y={H - 5}
                  textAnchor={i === 0 ? 'start' : i === puntos.length - 1 ? 'end' : 'middle'}
                  {...eje}
                >
                  {etiqueta}
                </SvgText>
              )
            })}
          </Svg>
        )
      })() : null}
    </View>
  )
}

function limitarTexto(x, min, max) {
  return Math.max(min, Math.min(max, x))
}

export function BarrasInforme({ datos, altura = 170 }) {
  const [ancho, medir] = useAncho()
  const filas = (datos?.filas ?? []).filter((f) => f.valor != null && finito(Number(f.valor)))
  if (!filas.length) {
    return (
      <View style={{ height: altura, alignItems: 'center', justifyContent: 'center' }}>
        <T size={12} color={P.textMuted}>Sin datos para graficar en el periodo.</T>
      </View>
    )
  }
  const meta = Number(datos?.meta ?? 95)
  const sentido = datos?.sentido ?? 'mayor'
  const unidad = datos?.unidad ?? ''
  const dec = unidad === '%' ? 1 : 0
  return (
    <View style={{ height: altura }} onLayout={medir}>
      {ancho > 0 ? (() => {
        const H = altura
        const pct = unidad === '%'
        const padL = pct ? 36 : 28
        const padR = 8
        // En porcentaje la meta va cerca del 100 %: su etiqueta va arriba de la gráfica.
        const padT = pct ? 30 : 20
        const padB = 20
        const iw = Math.max(20, ancho - padL - padR)
        const ih = Math.max(20, H - padT - padB)
        const valores = filas.map((f) => Number(f.valor))
        // Un porcentaje no pasa de 100: el eje va de 0 a 100 %, como en el PDF.
        // Conteos: eje entero y redondo (0, mitad, tope), como en el PDF.
        const maximo = pct ? 100 : escalaBonita(0, Math.max(...valores, meta) * 1.05, 2).mx || 1
        const Y = (v) => padT + ih - (Math.max(0, Math.min(1, v / maximo)) * ih)
        const paso = iw / filas.length
        const bw = Math.max(3, Math.min(18, paso * 0.62))
        const eje = { fill: P.textMuted, fontSize: 10, fontFamily: font[500] }
        const activo = filas.reduce((mejor, fila, i, lista) => (
          sentido === 'menor'
            ? Number(fila.valor) > Number(lista[mejor].valor) ? i : mejor
            : Number(fila.valor) < Number(lista[mejor].valor) ? i : mejor
        ), 0)
        // El valor destacado no se sale del SVG junto a los bordes.
        const xActivo = padL + activo * paso + paso / 2
        const anclaActivo = xActivo > ancho - padR - 22 ? 'end' : xActivo < padL + 22 ? 'start' : 'middle'
        const salto = Math.max(1, Math.ceil(filas.length / 4))
        const etiquetaMeta = `Meta ${sentido === 'menor' ? '≤' : '≥'} ${meta}${unidad ? ` ${unidad}` : ''}`
        return (
          <Svg width={ancho} height={H}>
            {[0, maximo / 2, maximo].map((tv, i) => (
              <G key={`t${i}`}>
                <Line x1={padL} x2={ancho - padR} y1={Y(tv)} y2={Y(tv)} stroke={P.chartGrid} strokeDasharray="2 4" />
                <SvgText x={padL - 5} y={Y(tv) + 3} textAnchor="end" {...eje}>{`${fmt(tv, 0)}${pct ? ' %' : ''}`}</SvgText>
              </G>
            ))}
            {filas.map((fila, i) => {
              const valor = Number(fila.valor)
              const bx = padL + i * paso + (paso - bw) / 2
              const by = Y(valor)
              return (
                <Rect
                  key={`b${i}`}
                  x={bx}
                  y={by}
                  width={bw}
                  height={Math.max(1, Y(0) - by)}
                  rx={Math.min(4, bw / 2)}
                  fill={colorEstado(valor, meta, sentido, P)}
                />
              )
            })}
            <Line x1={padL} x2={ancho - padR} y1={Y(meta)} y2={Y(meta)} stroke={P.success} strokeWidth={1.3} strokeDasharray="4 3" />
            <SvgText x={ancho - padR} y={pct ? 11 : Math.max(10, Y(meta) - 4)} textAnchor="end" fill={P.success} fontSize={9.5} fontFamily={font[700]}>
              {etiquetaMeta}
            </SvgText>
            <SvgText
              x={anclaActivo === 'end' ? ancho - padR : xActivo}
              y={Math.max(pct ? 25 : 10, Y(Number(filas[activo]?.valor ?? 0)) - 6)}
              textAnchor={anclaActivo}
              fill={P.textPrimary}
              fontSize={10}
              fontFamily={font[700]}
            >
              {`${fmt(filas[activo]?.valor, dec)}${unidad ? ` ${unidad}` : ''}`}
            </SvgText>
            {filas.map((fila, i) => (
              // La última etiqueta siempre va; la anterior se salta si quedaría pegada a ella.
              (i % salto === 0 && filas.length - 1 - i >= salto) || i === filas.length - 1 ? (
                <SvgText
                  key={`l${i}`}
                  x={i === filas.length - 1 ? ancho - padR : padL + i * paso + paso / 2}
                  y={H - 5}
                  textAnchor={i === filas.length - 1 ? 'end' : 'middle'}
                  {...eje}
                >
                  {String(fila.etiqueta ?? '').slice(0, 6)}
                </SvgText>
              ) : null
            ))}
          </Svg>
        )
      })() : null}
    </View>
  )
}

export function MapaCalorInforme({ mapa }) {
  const valores = mapa?.valores ?? []
  const maximo = Math.max(0, Number(mapa?.max ?? 0), ...valores.flat().map((v) => Number(v) || 0))
  const dias = mapa?.dias ?? DIAS
  return (
    <View style={{ gap: 3 }}>
      {Array.from({ length: 7 }, (_, dia) => (
        <View key={dia} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <T size={10} lh={14} color={P.textMuted} numberOfLines={1} style={{ width: 26 }}>
            {String(dias[dia] ?? DIAS[dia]).slice(0, 3)}
          </T>
          <View style={{ flex: 1, flexDirection: 'row', gap: 1.5 }}>
            {Array.from({ length: 24 }, (_, hora) => {
              const valor = Number(valores?.[dia]?.[hora] ?? 0)
              const fondo = valor > 0 && maximo > 0
                ? conAlfa(P.chartDanger, 0.18 + 0.76 * (valor / maximo))
                : P.surfaceMuted
              return <View key={hora} style={{ flex: 1, height: 11, borderRadius: 2, backgroundColor: fondo }} />
            })}
          </View>
        </View>
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
        <View style={{ width: 26 }} />
        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between' }}>
          {['0', '6', '12', '18', '23'].map((hora) => (
            <T key={hora} size={9.5} lh={12} color={P.textMuted}>{hora}</T>
          ))}
        </View>
      </View>
      <T size={9.5} lh={12} color={P.textMuted}>{`Escala 0 – ${maximo} fallas · hora del día`}</T>
    </View>
  )
}

function arco(cx, cy, r, a0, a1) {
  if (![cx, cy, r, a0, a1].every(finito)) return 'M0 0'
  const p = (a) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)]
  const [x0, y0] = p(a0)
  const [x1, y1] = p(a1)
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}

export function MedidorInforme({ valor, meta = 95, fueraMin }) {
  const v = valor == null || !finito(Number(valor)) ? null : Number(valor)
  const fraccion = v == null ? 0 : Math.max(0, Math.min(1, v / 100))
  const marca = Math.max(0, Math.min(1, meta / 100))
  const color = colorEstado(v, meta, 'mayor', P)
  const cx = 100
  const cy = 90
  const r = 70
  const sw = 13
  const angulo = 180 + marca * 180
  const rad = (angulo * Math.PI) / 180
  return (
    <View style={{ alignItems: 'center' }}>
      <Svg width="100%" height={128} viewBox="0 0 200 116" preserveAspectRatio="xMidYMid meet">
        <Path d={arco(cx, cy, r, 180, 360)} stroke={P.chartGrid} strokeWidth={sw} fill="none" strokeLinecap="round" />
        {fraccion > 0 ? (
          <Path d={arco(cx, cy, r, 180, 180 + Math.max(1, fraccion * 180))} stroke={color} strokeWidth={sw} fill="none" strokeLinecap="round" />
        ) : null}
        <Line
          x1={cx + (r - sw / 2 + 1) * Math.cos(rad)}
          y1={cy + (r - sw / 2 + 1) * Math.sin(rad)}
          x2={cx + (r + sw / 2 - 1) * Math.cos(rad)}
          y2={cy + (r + sw / 2 - 1) * Math.sin(rad)}
          stroke={P.textMuted}
          strokeWidth={1.6}
          strokeLinecap="round"
        />
        <SvgText x={cx} y={78} textAnchor="middle" fontSize={26} fontFamily={font[800]} fill={P.textPrimary}>
          {v == null ? '—' : fmt(v, 1)}
          <TSpan fontSize={11} fontFamily={font[700]} fill={P.textMuted}>{v == null ? '' : ' %'}</TSpan>
        </SvgText>
        <SvgText x={cx} y={101} textAnchor="middle" fontSize={10} fontFamily={font[600]} fill={P.textMuted}>
          {`Meta ≥ ${meta} %`}
        </SvgText>
      </Svg>
      {fueraMin != null ? (
        <T size={11} lh={15} color={P.textMuted} style={{ marginTop: -4 }}>{`${duracionLegible(fueraMin)} fuera de rango`}</T>
      ) : null}
    </View>
  )
}
