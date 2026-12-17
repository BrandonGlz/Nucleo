import { memo, useId, useMemo } from 'react'
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg'
import { useTema } from '../../context/TemaContext'
import { limitesDe, nivelDato, prepararPuntos, suave } from '../../utils/graficas.mjs'
import { coloresGrafica } from './colores'

// Línea pequeña sin ejes de las últimas 24 h de una variable (mosaicos del Panel): continua aunque
// la serie tenga huecos (la gráfica grande ya marca los cortes), con el color de la variable o el
// indicado (`color`) y el último punto del color de su nivel en el aire. Sin lecturas queda vacía.
export const SparklineVariable = memo(function SparklineVariable({ variable, puntos, umbral, width = 128, height = 32, color }) {
  const { c, oscuro } = useTema()
  const id = useId().replace(/:/g, '')
  const col = coloresGrafica(c, oscuro)
  const tinta = color ?? col.variable[variable]
  const m = useMemo(() => {
    const datos = prepararPuntos(puntos)
    if (!datos.length) return null
    const valores = datos.map((d) => d.prom)
    const lo = Math.min(...valores)
    const rango = Math.max(...valores) - lo || 1
    const padX = 4
    const pts = datos.map((d, i) => {
      const x = datos.length === 1 ? width / 2 : padX + (i / (datos.length - 1)) * (width - 2 * padX)
      const y = height - 5 - ((d.prom - lo) / rango) * (height - 9)
      return [+x.toFixed(1), +y.toFixed(1)]
    })
    return { pts, linea: suave(pts), nivel: nivelDato(variable, datos.at(-1), limitesDe(umbral)) }
  }, [puntos, umbral, variable, width, height])
  if (!m) return <Svg width={width} height={height} />
  const [ultX, ultY] = m.pts.at(-1)
  const [priX] = m.pts[0]
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id={`sv${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={tinta} stopOpacity={0.28} />
          <Stop offset="1" stopColor={tinta} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      {m.pts.length > 1 ? (
        <>
          <Path d={`${m.linea} L${ultX} ${height} L${priX} ${height} Z`} fill={`url(#sv${id})`} />
          <Path d={m.linea} fill="none" stroke={tinta} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : null}
      <Circle cx={ultX} cy={ultY} r={3} fill={variable === 'AIRE' && m.nivel !== 'normal' ? col.nivel[m.nivel] : tinta} />
    </Svg>
  )
})
