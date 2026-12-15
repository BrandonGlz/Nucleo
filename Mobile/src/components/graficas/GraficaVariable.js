import { memo, useId, useMemo, useState } from 'react'
import { View } from 'react-native'
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg'
import { useTema } from '../../context/TemaContext'
import { font } from '../../theme'
import { UNIDAD, VARIABLE } from '../../utils/convertir'
import { cuando, fechaCorta, hora } from '../../utils/formato'
import {
  agrupar, calcularModelo, colorEscala, descripcionGrafica, lecturaCursor, limitesDe, MS_INTERVALO, nivelDato, PARADAS_TEMP,
  prepararPuntos, suave,
} from '../../utils/graficas.mjs'
import { T } from '../ui/Texto'
import { coloresGrafica } from './colores'
import { useCursor } from './useCursor'

// Gráfica de una variable (Panel, Histórico y detalle). Misma codificación que el Panel de la web
// (Context/mobile/estructura-mobile.md › «Gráficas»):
// - TEMP: línea del promedio con un degradado vertical anclado a los valores del umbral (azul en
//   el mínimo, celeste, verde en el punto medio, naranja, rojo en el máximo), área desvanecida y
//   una escala fina junto al eje.
// - HUM: franja de confort (rango de advertencia), sombra del mín–máx de cada intervalo y línea
//   del promedio, en azul.
// - AIRE: una columna fina por intervalo, del mínimo al pico; normal tenue, advertencia y peligro
//   en color pleno.
// Las tres: eje y ajustado a los datos, umbrales fuera de vista como píldora con flecha, huecos
// sin lecturas comprimidos en un corte rotulado y cursor (toque o arrastre) con el valor y su
// nivel en texto. Con más de 200 intervalos se agrupan.

const MAX_INTERVALOS = 200
const texto = (f, esDia) => (esDia ? fechaCorta(f) : hora(f))
const ejeTexto = (col, extra) => ({ fill: col.texto, fontSize: 10, fontFamily: font[500], ...extra })

function Pildora({ x1, y, texto: t, col }) {
  const ancho = t.length * 5.9 + 14
  return (
    <G>
      <Rect x={x1 - ancho} y={y} width={ancho} height={17} rx={8.5} fill={col.pildora} stroke={col.borde} />
      <SvgText x={x1 - ancho / 2} y={y + 12} textAnchor="middle" fill={col.pildoraTexto} fontSize={10} fontFamily={font[700]}>
        {t}
      </SvgText>
    </G>
  )
}

// Todo lo que no depende del cursor, memorizado: mover el dedo solo redibuja la capa de encima.
const Cuerpo = memo(function Cuerpo({ m, col, idBase }) {
  const { variable, datos, segs, lim } = m
  const P = (d, campo) => [+d.x.toFixed(1), +m.Y(d[campo]).toFixed(1)]
  let trazo = null
  if (variable === 'TEMP') {
    const lo = lim ? lim.pmin : m.mn
    const hi = lim ? lim.pmax : m.mx
    // El área se desvanece desde la línea más alta hacia el eje; su color sigue la misma escala.
    const yTop = Math.min(...datos.map((d) => m.Y(d.prom)), m.fondoY - 1)
    const N = 10
    const stops = Array.from({ length: N }, (_, i) => {
      const k = i / (N - 1)
      const y = yTop + (m.fondoY - yTop) * k
      const v = m.mn + ((m.fondoY - y) / m.ih) * (m.mx - m.mn)
      return { k, color: colorEscala(v, lo, hi, col.escala), op: 0.32 * (1 - k) ** 2 }
    })
    trazo = (
      <>
        <Defs>
          <LinearGradient id={`tg${idBase}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={m.Y(lo)} y2={m.Y(hi)}>
            {PARADAS_TEMP.map((p, i) => (
              <Stop key={p} offset={p} stopColor={col.escala[i]} />
            ))}
          </LinearGradient>
          <LinearGradient id={`ta${idBase}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={yTop} y2={m.fondoY}>
            {stops.map((s) => (
              <Stop key={s.k} offset={s.k} stopColor={s.color} stopOpacity={s.op} />
            ))}
          </LinearGradient>
        </Defs>
        {/* Escala fina pegada al eje: la parte del degradado que cae en la vista */}
        <Rect x={m.padL - 4} y={m.padT} width={2} height={m.ih} rx={1} fill={`url(#tg${idBase})`} opacity={0.85} />
        {segs.map((sg) => {
          const p = sg.map((d) => P(d, 'prom'))
          if (p.length < 2) return null
          return <Path key={`a${sg[0].t}`} d={`${suave(p)} L${p.at(-1)[0]} ${m.fondoY} L${p[0][0]} ${m.fondoY} Z`} fill={`url(#ta${idBase})`} />
        })}
        {segs.map((sg) => {
          const p = sg.map((d) => P(d, 'prom'))
          return p.length > 1 ? (
            <Path key={`l${sg[0].t}`} d={suave(p)} fill="none" stroke={`url(#tg${idBase})`} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <Circle key={`l${sg[0].t}`} cx={p[0][0]} cy={p[0][1]} r={2.5} fill={colorEscala(sg[0].prom, lo, hi, col.escala)} />
          )
        })}
      </>
    )
  } else if (variable === 'HUM') {
    trazo = (
      <>
        {segs.map((sg) => {
          const media = sg.map((d) => P(d, 'prom'))
          if (sg.length < 2) return <Circle key={`h${sg[0].t}`} cx={media[0][0]} cy={media[0][1]} r={2.5} fill={col.hum} />
          const sup = sg.map((d) => P(d, 'max'))
          const inf = sg.map((d) => P(d, 'min')).reverse()
          return (
            <G key={`h${sg[0].t}`}>
              <Path d={`${suave(sup)} L${suave(inf).slice(1)} Z`} fill={col.hum} fillOpacity={0.16} />
              <Path d={suave(media)} fill="none" stroke={col.hum} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </G>
          )
        })}
        {/* Intervalos que salieron del confort: punto en el extremo que se salió */}
        {datos.map((d) => {
          const n = nivelDato('HUM', d, lim)
          if (n === 'normal') return null
          const v = lim && (d.max > lim.amax || d.max < lim.amin) ? d.max : d.min
          return <Circle key={`f${d.t}`} cx={d.x} cy={m.Y(v)} r={3.5} fill={n === 'critical' ? col.danger : col.warn} stroke={col.superficie} strokeWidth={1.5} />
        })}
      </>
    )
  } else {
    // Columnas finas del mínimo al pico, una ruta por nivel (con 168 horas serían 168 rectángulos).
    const bw = Math.max(1.5, Math.min(8, m.paso * 0.5))
    const rutas = { normal: '', warning: '', critical: '' }
    let marcas = ''
    for (const d of datos) {
      const y0 = m.Y(d.max)
      const alto = Math.max(2, m.Y(d.min) - y0)
      rutas[nivelDato('AIRE', d, lim)] += `M${(d.x - bw / 2).toFixed(1)} ${y0.toFixed(1)}h${bw.toFixed(1)}v${alto.toFixed(1)}h${(-bw).toFixed(1)}Z`
      if (bw >= 4.5 && alto > 4) marcas += `M${(d.x - bw / 2).toFixed(1)} ${m.Y(d.prom).toFixed(1)}h${bw.toFixed(1)}`
    }
    trazo = (
      <>
        <Path d={rutas.normal} fill={col.ok} fillOpacity={0.45} />
        <Path d={rutas.warning} fill={col.warn} />
        <Path d={rutas.critical} fill={col.danger} />
        {marcas ? <Path d={marcas} stroke={col.superficie} strokeWidth={1} strokeOpacity={0.9} /> : null}
      </>
    )
  }

  // Franja de confort de la humedad, recortada a la vista.
  const confort =
    variable === 'HUM' && lim && lim.amax > m.mn && lim.amin < m.mx ? (
      <Rect
        x={m.padL}
        width={m.iw}
        y={m.Y(Math.min(lim.amax, m.mx))}
        height={m.Y(Math.max(lim.amin, m.mn)) - m.Y(Math.min(lim.amax, m.mx))}
        fill={col.ok}
        fillOpacity={0.07}
        stroke={col.ok}
        strokeOpacity={0.4}
        strokeDasharray="3 4"
      />
    ) : null

  return (
    <>
      {confort}
      {m.ticks.map((t) => (
        <G key={`y${t.v}`}>
          <Line x1={m.padL} x2={m.xFin} y1={t.y} y2={t.y} stroke={col.rejilla} strokeDasharray="2 4" />
          <SvgText x={m.padL - 9} y={t.y + 3.5} textAnchor="end" {...ejeTexto(col)}>
            {t.texto}
          </SvgText>
        </G>
      ))}
      {m.marcas.map((x) => (
        <SvgText key={`x${x.x}`} x={x.x} y={m.H - 5} textAnchor="middle" {...ejeTexto(col)}>
          {x.texto}
        </SvgText>
      ))}
      {m.lineas.map((l) => (
        <Line key={`u${l.y}`} x1={m.padL} x2={m.xFin} y1={l.y} y2={l.y} stroke={l.tono === 'peligro' ? col.danger : col.warn} strokeWidth={1.25} strokeOpacity={0.8} strokeDasharray="6 5" />
      ))}
      {trazo}
      {/* Cortes del eje x: línea punteada, dos rayitas sobre el eje y la duración del hueco */}
      {m.cortes.map((c) => (
        <G key={`c${c.x}`}>
          <Line x1={c.x} x2={c.x} y1={m.padT} y2={m.fondoY} stroke={col.texto} strokeOpacity={0.5} strokeDasharray="1 3" />
          <Path d={`M${c.x - 5} ${m.fondoY + 4} l4 -8 M${c.x + 1} ${m.fondoY + 4} l4 -8`} fill="none" stroke={col.texto} strokeWidth={1.25} strokeLinecap="round" />
          {c.rotulo && (
            <SvgText x={c.rotulo.x} y={m.H - 5} textAnchor="middle" {...ejeTexto(col, { fontStyle: 'italic' })}>
              {c.rotulo.texto}
            </SvgText>
          )}
        </G>
      ))}
      {m.conTexto && m.pildoras.map((p) => <Pildora key={`p${p.texto}`} x1={m.xFin} y={p.y} texto={p.texto} col={col} />)}
    </>
  )
})

export function GraficaVariable({ variable, puntos, umbral, intervalo = 'hora', alto = 170, cursor, vacio, nombre }) {
  const { c, oscuro } = useTema()
  const idBase = useId().replace(/:/g, '')
  const local = useCursor()
  const cur = cursor ?? local
  const [W, setW] = useState(0)
  const col = useMemo(() => coloresGrafica(c, oscuro), [c, oscuro])
  const info = VARIABLE[variable]
  const unidad = UNIDAD[variable]
  const lim = useMemo(() => limitesDe(umbral), [umbral])
  const prep = useMemo(() => agrupar(prepararPuntos(puntos), MAX_INTERVALOS, MS_INTERVALO[intervalo] ?? MS_INTERVALO.hora), [puntos, intervalo])
  const m = useMemo(
    () => (W ? calcularModelo({ variable, datos: prep.datos, intervalo: prep.intervalo, lim, ancho: W, alto, texto }) : null),
    [W, alto, variable, prep, lim],
  )
  const dia = intervalo === 'dia'
  const idx = m && cur.t != null ? m.cercano(cur.t) : null
  const d = idx != null ? m.datos[idx] : null
  const lectura = d ? lecturaCursor(variable, d, lim, unidad, info.decimales) : null
  const mover = (x) => m && cur.poner(m.datos[m.porX(x)].t)
  const paso = (delta) => {
    if (!m) return
    const k = Math.max(0, Math.min(m.datos.length - 1, (idx ?? m.datos.length - 1) + delta))
    cur.poner(m.datos[k].t)
  }
  const etiqueta = `${nombre ?? info.etiqueta}. ${descripcionGrafica(variable, prep.datos, lim, unidad, info.decimales)}`
  const tiempo = d ? (dia ? fechaCorta(d.iso) : cuando(d.iso)) : ''

  const caja = { height: alto }
  if (!prep.datos.length) {
    return (
      <View onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} style={[caja, { alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: c.border }]}>
        <T size={12} color={c.textSecondary} style={{ textAlign: 'center', paddingHorizontal: 12 }}>
          {vacio ?? 'Sin lecturas en este periodo.'}
        </T>
      </View>
    )
  }

  // Tooltip: a un lado del cursor (cambia de lado cerca del borde). En gráficas bajas es de un
  // renglón y ancho: va encima de la gráfica, pegado al borde contrario al cursor, para no taparla.
  const izquierda = m && d && d.x > m.W * 0.55
  const topTip = m && d ? (m.compacta ? -26 : Math.max(0, Math.min(m.Y(lectura.valor) - 46, m.H - m.padB - 62))) : 0
  const colorNivel = lectura ? (lectura.nivel === 'normal' ? c.textSecondary : lectura.nivel === 'warning' ? c.warning : c.danger) : undefined
  const colorPunto = !d
    ? null
    : variable === 'TEMP'
      ? colorEscala(d.prom, lim ? lim.pmin : m.mn, lim ? lim.pmax : m.mx, col.escala)
      : variable === 'HUM'
        ? col.hum
        : col.nivel[lectura.nivel]
  const actual = m && !d ? m.datos.at(-1) : null

  return (
    <View
      style={caja}
      onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
      onStartShouldSetResponder={() => true}
      onResponderGrant={(e) => mover(e.nativeEvent.locationX)}
      onResponderMove={(e) => mover(e.nativeEvent.locationX)}
      onResponderRelease={cur.soltar}
      onResponderTerminate={cur.soltar}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={etiqueta}
      accessibilityValue={lectura ? { text: `${tiempo}: ${lectura.texto}` } : undefined}
      accessibilityActions={[{ name: 'increment', label: 'Intervalo siguiente' }, { name: 'decrement', label: 'Intervalo anterior' }]}
      onAccessibilityAction={(e) => paso(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
    >
      {m && (
        <>
          <Svg width={W} height={alto} pointerEvents="none">
            <Cuerpo m={m} col={col} idBase={idBase} />
          </Svg>
          <Svg width={W} height={alto} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
            {d ? (
              <>
                <Line x1={d.x} x2={d.x} y1={m.padT} y2={m.fondoY} stroke={col.texto} strokeDasharray="3 3" />
                <Circle cx={d.x} cy={m.Y(variable === 'AIRE' ? d.max : d.prom)} r={4.5} fill={colorPunto} stroke={col.superficie} strokeWidth={2} />
              </>
            ) : (
              // Dato actual: el mismo marcador discreto en las tres, pegado al final de la serie
              <Circle
                cx={actual.x}
                cy={m.Y(variable === 'AIRE' ? actual.max : actual.prom)}
                r={4}
                fill={variable === 'TEMP' ? colorEscala(actual.prom, lim ? lim.pmin : m.mn, lim ? lim.pmax : m.mx, col.escala) : variable === 'HUM' ? col.hum : col.nivel[nivelDato('AIRE', actual, lim)]}
                stroke={col.superficie}
                strokeWidth={2}
              />
            )}
          </Svg>
        </>
      )}
      {m && d && (
        <View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            top: topTip,
            ...(m.compacta
              ? izquierda ? { left: 0 } : { right: 0 }
              : izquierda ? { right: m.W - d.x + 10 } : { left: d.x + 10 }),
            maxWidth: m.W,
            gap: 1,
            paddingVertical: m.compacta ? 3 : 6,
            paddingHorizontal: 9,
            borderRadius: 10,
            backgroundColor: c.surfaceElevated,
            borderWidth: 1,
            borderColor: c.border,
            shadowColor: '#000',
            shadowOpacity: 0.12,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 4 },
            elevation: 4,
          }}
        >
          {m.compacta ? (
            <T size={11} peso={600} num numberOfLines={1}>
              {`${tiempo} · `}
              <T size={11} peso={700} num color={colorNivel}>{lectura.texto}</T>
            </T>
          ) : (
            <>
              <T size={10} color={c.textMuted}>{tiempo}</T>
              <T size={15} peso={700} num>
                {lectura.texto.split(' · ')[0]}
              </T>
              <T size={11} peso={600} color={colorNivel}>{lectura.texto.split(' · ')[1]}</T>
              <T size={10} color={c.textMuted} num>{lectura.detalle}</T>
            </>
          )}
        </View>
      )}
    </View>
  )
}
