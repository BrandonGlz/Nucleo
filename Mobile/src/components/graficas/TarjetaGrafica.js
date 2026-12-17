import { memo, useMemo } from 'react'
import { View } from 'react-native'
import { useTema } from '../../context/TemaContext'
import { UNIDAD, VARIABLE } from '../../utils/convertir'
import { prepararPuntos, textoResumen } from '../../utils/graficas.mjs'
import { Card, Icon, Skeleton, SkeletonGrafica, T } from '../ui'
import { coloresGrafica } from './colores'
import { GraficaVariable } from './GraficaVariable'
import { LeyendaGrafica } from './Leyenda'

// Tarjeta de una variable: título con su color, resumen del periodo («Prom · mín · máx»), leyenda y
// gráfica (o su esqueleto mientras carga). La usan los detalles para que se vean y se comporten igual.
export const TarjetaGrafica = memo(function TarjetaGrafica({ variable, puntos, umbral, intervalo = 'hora', alto = 170, cursor, titulo, aviso }) {
  const { c, oscuro } = useTema()
  const info = VARIABLE[variable]
  const col = coloresGrafica(c, oscuro)
  const resumen = useMemo(
    () => (puntos ? textoResumen(variable, prepararPuntos(puntos), UNIDAD[variable], info.decimales) : null),
    [puntos, variable, info.decimales],
  )
  return (
    <Card padding="sm" style={{ gap: 8 }}>
      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name={info.icono} size={15} color={col.variable[variable]} />
          <T peso={700} size={15}>{titulo ?? info.etiqueta}</T>
        </View>
        {resumen ? (
          <T size={12} color={c.textSecondary} num>{resumen}</T>
        ) : (
          <Skeleton width="62%" height={16} />
        )}
        {aviso ? <T size={11} lh={15} color={c.warning}>{aviso}</T> : null}
      </View>
      <LeyendaGrafica variable={variable} umbral={umbral} />
      {puntos ? (
        <GraficaVariable variable={variable} puntos={puntos} umbral={umbral} intervalo={intervalo} alto={alto} cursor={cursor} />
      ) : (
        <SkeletonGrafica height={alto} />
      )}
    </Card>
  )
})
