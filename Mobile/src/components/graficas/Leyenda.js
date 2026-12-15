import { useId } from 'react'
import { View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { useTema } from '../../context/TemaContext'
import { UNIDAD } from '../../utils/convertir'
import { fmt, limitesDe, PARADAS_TEMP } from '../../utils/graficas.mjs'
import { T } from '../ui/Texto'
import { coloresGrafica } from './colores'

// Leyenda de cada gráfica: las mismas muestras y texto en todas las pantallas.
function Muestra({ children, col }) {
  const { c } = useTema()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      {col}
      <T size={10.5} peso={600} color={c.textMuted} num>{children}</T>
    </View>
  )
}

const Caja = ({ fondo, borde, opacidad = 1 }) => (
  <View style={{ width: 12, height: 8, borderRadius: 2, backgroundColor: fondo, opacity: opacidad, ...(borde ? { borderWidth: 1, borderColor: borde, borderStyle: 'dashed' } : null) }} />
)

export function LeyendaGrafica({ variable, umbral }) {
  const { c, oscuro } = useTema()
  const id = useId().replace(/:/g, '')
  const col = coloresGrafica(c, oscuro)
  const lim = limitesDe(umbral)
  const unidad = UNIDAD[variable]
  let muestras = null
  if (variable === 'TEMP') {
    if (!lim) return null
    muestras = (
      <Muestra
        col={
          <Svg width={22} height={6}>
            <Defs>
              <LinearGradient id={`lg${id}`} x1="0" y1="0" x2="1" y2="0">
                {PARADAS_TEMP.map((p, i) => (
                  <Stop key={p} offset={p} stopColor={col.escala[i]} />
                ))}
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={22} height={6} rx={3} fill={`url(#lg${id})`} />
          </Svg>
        }
      >
        {`${fmt(lim.pmin, 0)}–${fmt(lim.pmax, 0)} ${unidad}`}
      </Muestra>
    )
  } else if (variable === 'HUM') {
    muestras = (
      <>
        <Muestra col={<Caja fondo={col.ok} opacidad={0.12} borde={col.ok} />}>{lim ? `Confort ${fmt(lim.amin, 0)}–${fmt(lim.amax, 0)}` : 'Confort'}</Muestra>
        <Muestra col={<Caja fondo={col.hum} opacidad={0.28} />}>Mín–máx</Muestra>
      </>
    )
  } else {
    muestras = (
      <>
        <Muestra col={<Caja fondo={col.ok} opacidad={0.45} />}>Normal</Muestra>
        <Muestra col={<Caja fondo={col.warn} />}>Advertencia</Muestra>
        <Muestra col={<Caja fondo={col.danger} />}>Peligro</Muestra>
      </>
    )
  }
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 2, alignItems: 'center' }}>{muestras}</View>
}
