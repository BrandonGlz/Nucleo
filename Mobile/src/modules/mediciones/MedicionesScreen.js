import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import { Cabecera } from '../../components/Cabecera'
import { EstadoError } from '../../components/EstadoError'
import { Medidor } from '../../components/Medidor'
import { Pantalla } from '../../components/Pantalla'
import { TarjetaGrafica, useCursor } from '../../components/graficas'
import { Icon, Skeleton, T } from '../../components/ui'
import { useTema } from '../../context/TemaContext'
import { useDatos } from '../../hooks/useDatos'
import { lecturaDe, umbralDe, useOperador } from '../../hooks/useOperador'
import * as lecturasApi from '../../services/lecturas'
import { enLinea, escala, nivelLectura, posicion, UNIDAD, VARIABLE } from '../../utils/convertir'
import { fechaCorta, num } from '../../utils/formato'
import { CLAVES_DATOS } from '../../utils/claveDatos.mjs'
import { prepararPuntos, resumenDe } from '../../utils/graficas.mjs'
import { colors, marca } from '../../theme'

const TONO = { normal: marca.verde, warning: colors.dark.warning, critical: colors.dark.danger }
const VARIABLES = ['TEMP', 'HUM', 'AIRE']
const TEXTO = { normal: 'en rango', warning: 'cerca del límite', critical: 'fuera de rango' }

// Detalle del dispositivo a la vista, abierto desde una variable: medidor en vivo de esa variable y
// las últimas 24 h de las tres (la tocada primero) con el cursor sincronizado, como el detalle de la
// web. Sin lecturas recientes muestra las 24 h que terminan en la última lectura guardada.
export function MedicionesScreen({ navigation, route }) {
  const variable = route.params?.variable ?? 'TEMP'
  const info = VARIABLE[variable]
  const unidad = UNIDAD[variable]
  const { c } = useTema()
  const { estado: estadoOp, datos: op, reintentar } = useOperador()
  const d = op?.dispositivo
  const l = lecturaDe(op, variable)
  const u = umbralDe(op, variable)
  const serie = useDatos(
    () =>
      d
        ? Promise.all(VARIABLES.map((v) => lecturasApi.serieConDatos(d.num, v, { ultima: lecturaDe(op, v)?.fecha_hora })))
        : new Promise(() => {}),
    [d?.num, d?.ultima_conexion],
    { clave: CLAVES_DATOS.medicionesSerie },
  )
  const cursor = useCursor()
  // La variable tocada va primero; las otras, en el orden de siempre.
  const orden = useMemo(() => [variable, ...VARIABLES.filter((v) => v !== variable)], [variable])
  const porVariable = (v) => serie.datos?.[VARIABLES.indexOf(v)]
  const puntos = porVariable(variable)?.puntos
  const [min, max] = u ? escala(u, variable) : [0, 1]
  const nivel = nivelLectura(l?.valor, u)
  const vivo = d && enLinea(d)
  const r = useMemo(() => resumenDe(prepararPuntos(puntos)), [puntos])
  const dec = info.decimales

  return (
    <Pantalla
      pestanas={false}
      deco="centro"
      zona={
        <>
          <Cabecera titulo={info.etiqueta} onVolver={() => navigation.goBack()} />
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
            {op.area?.descripcion ? (
              <T size={11} lh={15} color={colors.dark.textMuted} style={{ textAlign: 'center' }}>
                {op.area.descripcion}
              </T>
            ) : null}
          </View>
        </>
      }
    >
      {estadoOp === 'error' ? (
        <EstadoError onReintentar={reintentar} />
      ) : serie.estado === 'error' ? (
        <EstadoError onReintentar={serie.reintentar} />
      ) : (
        <>
          <View style={s.tres}>
            {[
              ['Mín', r?.min ?? null, c.surface, c.textPrimary, c.textMuted],
              ['Prom', r?.prom ?? null, marca.verde, marca.tinta, 'rgba(18,20,19,0.6)'],
              ['Máx', r?.max ?? null, marca.tinta, marca.claro, marca.tenue],
            ].map(([k, v, bg, fg, et]) => (
              <View key={k} style={[s.cifra, { backgroundColor: bg }]}>
                <T mayus color={et}>
                  {k}
                </T>
                {v == null && !puntos ? (
                  <Skeleton height={24} width={60} />
                ) : v == null ? (
                  <T peso={700} size={22} lh={28} color={fg}>
                    —
                  </T>
                ) : (
                  <T peso={700} size={22} lh={28} num color={fg} style={{ letterSpacing: -0.4 }}>
                    {v.toFixed(dec)}
                    <T peso={600} size={12} color={fg} style={{ opacity: 0.6 }}>{` ${unidad}`}</T>
                  </T>
                )}
              </View>
            ))}
          </View>
          {orden.map((v) => {
            const sv = porVariable(v)
            return (
              <TarjetaGrafica
                key={v}
                variable={v}
                puntos={sv?.puntos}
                umbral={umbralDe(op, v)}
                cursor={cursor}
                alto={v === variable ? 190 : 170}
                aviso={sv?.ultima ? `Sin lecturas recientes · 24 h hasta el ${fechaCorta(sv.ultima)}` : undefined}
              />
            )
          })}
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
        </>
      )}
    </Pantalla>
  )
}

const s = StyleSheet.create({
  fila6: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  entre: { flexDirection: 'row', justifyContent: 'space-between' },
  punto: { width: 8, height: 8, borderRadius: 4 },
  tres: { flexDirection: 'row', gap: 10 },
  cifra: { flex: 1, gap: 2, padding: 14, borderRadius: 22 },
})
