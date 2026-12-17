import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Cabecera } from '../../components/Cabecera'
import { EstadoError } from '../../components/EstadoError'
import { Medidor } from '../../components/Medidor'
import { Pantalla } from '../../components/Pantalla'
import { TarjetaGrafica } from '../../components/graficas'
import { Icon, Skeleton, T } from '../../components/ui'
import { useTema } from '../../context/TemaContext'
import { useDatos } from '../../hooks/useDatos'
import { lecturaDe, umbralDe, useOperador } from '../../hooks/useOperador'
import * as lecturasApi from '../../services/lecturas'
import { enLinea, escala, nivelLectura, posicion, UNIDAD, VARIABLE } from '../../utils/convertir'
import { fechaCorta, num } from '../../utils/formato'
import { CLAVES_DATOS } from '../../utils/claveDatos.mjs'
import { colors, marca } from '../../theme'

const TONO = { normal: marca.verde, warning: colors.dark.warning, critical: colors.dark.danger }
const TEXTO = { normal: 'en rango', warning: 'cerca del límite', critical: 'fuera de rango' }

// Detalle de una variable, abierto desde su mosaico o la tarjeta del Panel: medidor en vivo de la
// variable elegida, su gráfica de las últimas 24 h con el resumen y la leyenda, y el origen de su
// umbral. Solo se consulta la variable elegida (antes se traían las tres y se apilaban). Sin
// lecturas recientes muestra las 24 h que terminan en la última lectura guardada.
export function MedicionesScreen({ navigation, route }) {
  const variable = route.params?.variable ?? 'TEMP'
  const info = VARIABLE[variable]
  const unidad = UNIDAD[variable]
  const { c } = useTema()
  const { height } = useWindowDimensions()
  const inset = useSafeAreaInsets()
  // Gráfica protagonista sin scroll: crece con la pantalla entre 155 y 320 px (155/219/307 en
  // 360×780, 390×844 y 430×932), dejando lugar al medidor, al pie del umbral y al aviso de
  // «Sin lecturas recientes» cuando el equipo está sin conexión.
  const altoGrafica = Math.max(155, Math.min(320, Math.round(height - inset.top - inset.bottom - 625)))
  const { estado: estadoOp, datos: op, reintentar } = useOperador()
  const cargando = estadoOp === 'cargando' && !op
  const d = op?.dispositivo
  const l = lecturaDe(op, variable)
  const u = umbralDe(op, variable)
  const serie = useDatos(
    () =>
      d
        ? lecturasApi.serieConDatos(d.num, variable, { ultima: l?.fecha_hora })
        : new Promise(() => {}),
    [d?.num, d?.ultima_conexion, variable],
    { clave: CLAVES_DATOS.medicionesSerie },
  )
  const [min, max] = u ? escala(u, variable) : [0, 1]
  const nivel = nivelLectura(l?.valor, u)
  const vivo = d && enLinea(d)
  const datos = serie.datos
  const dec = info.decimales

  return (
    <Pantalla
      pestanas={false}
      deco="centro"
      zona={
        <>
          <Cabecera titulo={info.etiqueta} onVolver={() => navigation.goBack()} />
          {cargando ? (
            <View style={{ alignItems: 'center', gap: 10, paddingBottom: 4 }}>
              <Skeleton width={236} height={236} round />
              <Skeleton width={190} height={13} />
              <Skeleton width={140} height={11} />
            </View>
          ) : (
            <View style={{ alignItems: 'center', gap: 6, paddingBottom: 4 }}>
              <Medidor avance={posicion(l?.valor, min, max)} color={vivo ? TONO[nivel] : 'rgba(243,245,242,0.3)'}>
                <View style={s.fila6}>
                  <View style={[s.punto, { backgroundColor: vivo ? colors.dark.success : colors.dark.offline }]} />
                  <T peso={600} size={12} color={colors.dark.textSecondary}>
                    {estadoOp === 'error' ? 'Sin datos' : vivo ? 'En vivo' : 'Sin conexión'}
                  </T>
                </View>
                <T peso={800} size={variable === 'AIRE' ? 60 : 72} lh={76} num style={{ letterSpacing: -3.6 }}>
                  {num(l?.valor, dec)}
                </T>
                <T peso={600} size={15} color={vivo ? TONO[nivel] : colors.dark.textMuted}>
                  {`${unidad} · ${estadoOp === 'error' ? 'sin datos' : vivo ? TEXTO[nivel] : 'última lectura'}`}
                </T>
              </Medidor>
              <View style={[s.entre, { width: 200, marginTop: -28 }]}>
                <T size={12} color={colors.dark.textMuted}>{`${min}${variable === 'TEMP' ? '°' : ''}`}</T>
                <T size={12} color={colors.dark.textMuted}>{`${max}${variable === 'TEMP' ? '°' : ''}`}</T>
              </View>
              <T size={13} color={colors.dark.textSecondary} style={{ marginTop: 8, textAlign: 'center' }}>
                {d ? `${d.nombre} · ${op.area?.nombre ?? ''}${op.area?.tipo_area_nombre ? ` · ${op.area.tipo_area_nombre}` : ''} · umbral ${Number(u?.advertencia_min)} – ${Number(u?.advertencia_max)} ${unidad}` : ' '}
              </T>
              {op?.area?.descripcion ? (
                <T size={11} lh={15} color={colors.dark.textMuted} style={{ textAlign: 'center' }}>
                  {op.area.descripcion}
                </T>
              ) : null}
            </View>
          )}
        </>
      }
    >
      {estadoOp === 'error' ? (
        <EstadoError onReintentar={reintentar} />
      ) : serie.estado === 'error' ? (
        <EstadoError onReintentar={serie.reintentar} />
      ) : (
        <>
          <TarjetaGrafica
            variable={variable}
            puntos={datos?.puntos}
            umbral={u}
            alto={altoGrafica}
            aviso={datos?.ultima ? `Sin lecturas recientes · 24 h hasta el ${fechaCorta(datos.ultima)}` : undefined}
          />
          {cargando ? (
            <View style={{ alignItems: 'center' }}>
              <Skeleton width={200} height={12} />
            </View>
          ) : (
            <View style={[s.fila6, { justifyContent: 'center' }]}>
              <Icon name="sliders-horizontal" size={14} color={c.textMuted} />
              <T size={12} color={c.textMuted}>
                {u
                  ? u.tipo_area_nombre && !u.personalizado
                    ? `Del tipo «${u.tipo_area_nombre}» · solo lectura`
                    : 'Personalizado · solo lectura'
                  : 'Umbral del dispositivo · solo lectura'}
              </T>
            </View>
          )}
        </>
      )}
    </Pantalla>
  )
}

const s = StyleSheet.create({
  fila6: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  entre: { flexDirection: 'row', justifyContent: 'space-between' },
  punto: { width: 8, height: 8, borderRadius: 4 },
})
