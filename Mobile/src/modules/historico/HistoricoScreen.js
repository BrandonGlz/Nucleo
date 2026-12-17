import { useEffect, useMemo, useState } from 'react'
import { Alert, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Alerta } from '../../components/Alerta'
import { EstadoError, EstadoVacio } from '../../components/EstadoError'
import { Pantalla } from '../../components/Pantalla'
import { SelectorDispositivo } from '../../components/SelectorDispositivo'
import { coloresGrafica, GraficaVariable, LeyendaGrafica, textoHasta } from '../../components/graficas'
import { Card, Icon, IconCircle, Skeleton, SkeletonGrafica, T, Tabs } from '../../components/ui'
import { useTema } from '../../context/TemaContext'
import { useDatos } from '../../hooks/useDatos'
import { esLecturaVieja, lecturaDe, textoUltimaLectura, umbralDe, useOperador } from '../../hooks/useOperador'
import { espacioBurbuja, useBurbujaVisible } from '../agente/BurbujaNico'
import { cargarSerieHistorico, depsHistoricoSerie } from '../../services/consultas'
import * as lecturasApi from '../../services/lecturas'
import { UNIDAD, VARIABLE } from '../../utils/convertir'
import { fechaCorta, periodo } from '../../utils/formato'
import { CLAVES_DATOS } from '../../utils/claveDatos.mjs'
import { colorEscala, limitesDe, prepararPuntos, RANGOS, resumenDe, textoResumen } from '../../utils/graficas.mjs'
import { colors, marca } from '../../theme'

const HORA = 3600 * 1000
const VARIABLES = ['TEMP', 'HUM', 'AIRE']

// Alto de la gráfica: se reparte el alto de la pantalla sin desplazarse midiendo solo bloques que no
// dependen de la propia gráfica (zona oscura, aviso, rango, cabecera de la tarjeta y cifras); antes se
// medía la tarjeta completa y se restaba la gráfica, un cálculo circular que en Android podía dejar la
// gráfica en su máximo y empujar las cifras. El tope es 300 px para que siga siendo protagonista sin
// llenar la pantalla y el alto disponible llene la hoja sin huecos; sin lecturas, el estado vacío
// ocupa ese mismo alto. Los márgenes repiten los de `Pantalla` compacta (zona: inset superior + 8
// arriba y 22 abajo; hoja: -4 + 16 arriba, 12 entre bloques y el pie de la barra inferior o de la
// burbuja de Nico cuando se ve). Si ni con el mínimo cabe (letra del sistema muy grande), la pantalla
// se desplaza como siempre.
const GRAFICA_MIN = 100
const GRAFICA_MAX = 300
const CABECERA_ESTIMADA = 85
function useAltoGrafica() {
  const { height } = useWindowDimensions()
  const inset = useSafeAreaInsets()
  const burbuja = useBurbujaVisible()
  const [m, setM] = useState({ zona: 0, aviso: 0, rango: 0, cabecera: 0, tres: 0 })
  const base = 100 + inset.bottom
  const pie = burbuja ? Math.max(base, espacioBurbuja(true, inset.bottom)) : base
  // Antes de medir: el alto que cabía en una pantalla de referencia.
  let grafica = Math.max(GRAFICA_MIN, Math.min(GRAFICA_MAX, height - inset.top - inset.bottom - 656))
  if (m.zona && m.rango && m.tres) {
    const cabecera = m.cabecera || CABECERA_ESTIMADA
    const bloques = [m.aviso, m.rango, cabecera, m.tres].filter((x) => x > 0)
    const fijo =
      m.zona + inset.top + 8 + 22 + (16 - 4) + bloques.reduce((a, b) => a + b, 0) + 12 * (bloques.length - 1) +
      32 /* relleno superior e inferior de la tarjeta */ + pie
    grafica = Math.max(GRAFICA_MIN, Math.min(GRAFICA_MAX, Math.floor(height - fijo - 4)))
  }
  const medir = (campo) => (e) => {
    const alto = Math.round(e.nativeEvent.layout.height)
    setM((x) => (x[campo] === alto ? x : { ...x, [campo]: alto }))
  }
  return {
    grafica,
    cabecera: m.cabecera || CABECERA_ESTIMADA,
    medirZona: medir('zona'),
    medirAviso: medir('aviso'),
    medirRango: medir('rango'),
    medirTres: medir('tres'),
    medirCabecera: medir('cabecera'),
  }
}

// Histórico: una variable del dispositivo a la vista en 24 h, 7 o 30 días, con su umbral, el promedio,
// mínimo, máximo y tiempo en rango (en una fila, sin scroll) y el CSV para compartir.
export function HistoricoScreen({ navigation, route }) {
  const { c, oscuro } = useTema()
  const { fontScale } = useWindowDimensions()
  const alto = useAltoGrafica()
  const altoGrafica = alto.grafica
  const { estado: estadoOp, datos: op, elegir, reintentar: reintentarOp } = useOperador()
  const fijo = route?.params?.desde && route?.params?.hasta
    ? {
        id: 'fuente',
        label: 'Rango de Nico',
        intervalo: 'hora',
        desde: route.params.desde,
        hasta: route.params.hasta,
        largo: new Date(route.params.hasta) - new Date(route.params.desde) > 36 * HORA,
      }
    : null
  useEffect(() => {
    if (route?.params?.dispositivo) elegir(Number(route.params.dispositivo))
  }, [route?.params?.dispositivo, elegir])
  const d = op?.dispositivo
  const [variable, setVariable] = useState('TEMP')
  const [rangoId, setRangoId] = useState('24h')
  const [exportando, setExportando] = useState(false)
  const [aviso, setAviso] = useState(null)
  const rango = fijo ?? RANGOS.find((x) => x.id === rangoId)
  const u = umbralDe(op, variable)
  const info = VARIABLE[variable]
  const unidad = UNIDAD[variable]
  const dec = info.decimales
  const lectura = lecturaDe(op, variable)
  // Sin lecturas en el periodo elegido se muestra el último periodo con datos (`ultima` = su fin, como
  // en el Panel); un rango fijo de Nico se respeta tal cual.
  const serie = useDatos(
    () => cargarSerieHistorico(d, variable, rangoId, fijo, lectura),
    depsHistoricoSerie(d, variable, rangoId, fijo),
    { clave: CLAVES_DATOS.historicoSerie },
  )
  // Mientras cambia el periodo no se usa la serie anterior: la tarjeta muestra su esqueleto y
  // conserva el mismo alto que la gráfica.
  const puntos = serie.estado === 'cargando' ? null : serie.datos?.puntos
  const hasta = serie.estado === 'cargando' ? null : serie.datos?.ultima
  const vieja = esLecturaVieja(lectura, d)
  // Solo números finitos (un promedio vacío no debe dar NaN en las cifras ni en la gráfica); el
  // resumen es el mismo del subtítulo: promedio ponderado por muestras, mínimo y máximo reales.
  const datos = useMemo(() => prepararPuntos(puntos), [puntos])
  const r = useMemo(() => resumenDe(datos), [datos])
  const minimo = r?.min ?? null
  const maximo = r?.max ?? null
  const prom = r?.prom ?? null
  const dentro = useMemo(() => {
    if (!datos.length || !u) return null
    const enRango = (v) => (u.advertencia_min == null || v >= Number(u.advertencia_min)) && (u.advertencia_max == null || v <= Number(u.advertencia_max))
    return Math.round((datos.filter((x) => enRango(x.prom)).length / datos.length) * 100)
  }, [datos, u])
  // Un color por variable también en la cifra: la temperatura toma el de la escala en su valor.
  const col = useMemo(() => coloresGrafica(c, oscuro), [c, oscuro])
  const lim = useMemo(() => limitesDe(u), [u])
  const colorCifra = prom == null ? c.textPrimary : variable === 'TEMP' ? colorEscala(prom, lim ? lim.pmin : prom - 1, lim ? lim.pmax : prom + 1, col.escala) : col.variable[variable]
  const varios = (op?.dispositivos?.length ?? 0) > 1

  const compartir = async () => {
    setExportando(true)
    setAviso(null)
    try {
      // Con el último periodo con datos (`hasta`) el CSV trae ese mismo periodo.
      await lecturasApi.compartirCsv(d.num, variable, fijo ? fijo.desde : new Date((hasta ? new Date(hasta).getTime() : Date.now()) - rango.ms).toISOString())
    } catch (e) {
      // En la web Alert.alert no muestra nada: el aviso va en la hoja para que el botón no quede mudo.
      if (Platform.OS === 'web') setAviso(e.message)
      else Alert.alert('No se pudo exportar', e.message)
    } finally {
      setExportando(false)
    }
  }

  const zona = (
    <View onLayout={alto.medirZona} style={{ gap: 12 }}>
      <View style={s.entre}>
        <T peso={700} size={34} lh={40} style={{ letterSpacing: -1.2 }}>
          Histórico
        </T>
        {d && (
          <Pressable
            onPress={compartir}
            disabled={exportando}
            accessibilityRole="button"
            accessibilityLabel="Compartir las lecturas en CSV"
            style={({ pressed }) => [s.csv, (pressed || exportando) && { opacity: 0.6 }]}
          >
            <Icon name="share-2" size={15} color={marca.claro} />
            <T peso={600} size={12}>
              {exportando ? 'Preparando…' : 'CSV'}
            </T>
          </Pressable>
        )}
      </View>
      {varios ? (
        <SelectorDispositivo dispositivos={op.dispositivos} areas={op.areas ?? []} valor={d?.num} onElegir={elegir} etiqueta="Dispositivo" />
      ) : (
        <T size={12} color={colors.dark.textMuted}>
          {d ? `${d.nombre} · ${op.area?.nombre ?? ''}${op.area?.tipo_area_nombre ? ` · ${op.area.tipo_area_nombre}` : ''}` : ' '}
        </T>
      )}
      {op?.area?.descripcion ? (
        <T size={11} lh={15} color={colors.dark.textMuted}>
          {op.area.descripcion}
        </T>
      ) : null}
      <Tabs items={VARIABLES.map((v) => ({ id: v, label: VARIABLE[v].corta }))} value={variable} onChange={setVariable} lleno />
    </View>
  )

  if (estadoOp === 'error') {
    return (
      <Pantalla zona={zona} compacta>
        <EstadoError onReintentar={reintentarOp} />
      </Pantalla>
    )
  }

  if (estadoOp !== 'cargando' && !d) {
    return (
      <Pantalla zona={zona} compacta>
        <EstadoVacio titulo="Sin dispositivos" mensaje="Tu cuenta aún no tiene dispositivos a la vista." />
      </Pantalla>
    )
  }

  const sinLecturas = puntos && !puntos.length
  return (
    <Pantalla zona={zona} onRecargar={serie.reintentar} compacta>
      {aviso ? (
        <View onLayout={alto.medirAviso}>
          <Alerta tono="danger" titulo="No se pudo exportar" texto={aviso} />
        </View>
      ) : null}
      <View onLayout={alto.medirRango}>
        {fijo ? (
          <View style={s.chips}>
            <View style={[s.rangoFijo, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Icon name="sparkles" size={13} color={c.accent} />
              <T size={12} peso={600} style={{ flex: 1 }} numberOfLines={1}>
                {`Rango de Nico · ${periodo(fijo.desde, fijo.hasta)}`}
              </T>
              <Pressable
                onPress={() => navigation?.setParams({ desde: null, hasta: null })}
                accessibilityRole="button"
                accessibilityLabel="Quitar el rango de Nico"
                hitSlop={6}
              >
                <T size={12} peso={700} color={c.accent}>Quitar</T>
              </Pressable>
            </View>
          </View>
        ) : (
          <Tabs
            items={RANGOS.map(({ id, label }) => ({ id, label }))}
            value={rangoId}
            onChange={setRangoId}
            // Con letra muy grande se usa la variante compacta del mismo Tabs para que las tres
            // etiquetas sigan en un renglón.
            compacto={(fontScale || 1) >= 1.8}
            lleno
          />
        )}
      </View>
      {serie.estado === 'error' ? (
        <EstadoError onReintentar={serie.reintentar} />
      ) : (
        <>
          <Card padding="sm">
            {sinLecturas ? (
                // Sin ninguna lectura en la historia: el estado vacío ocupa el alto de la gráfica y de la cabecera.
                <View style={[s.vacio, { height: altoGrafica + alto.cabecera }]} accessible accessibilityLabel={`${fijo ? 'Sin lecturas en este rango' : 'Sin lecturas registradas'}. ${textoVacio(fijo, info.etiqueta)}`}>
                  <IconCircle name="chart-line" size="lg" tone="neutral" />
                  <T peso={700} size={16} lh={22} style={{ textAlign: 'center' }}>
                    {fijo ? 'Sin lecturas en este rango' : 'Sin lecturas registradas'}
                  </T>
                  <T size={13} lh={20} color={c.textSecondary} style={{ textAlign: 'center', maxWidth: 280 }}>
                    {textoVacio(fijo, info.etiqueta)}
                  </T>
                </View>
              ) : (
                <>
                  <View onLayout={alto.medirCabecera}>
                    <View style={[s.entre, { paddingHorizontal: 4, paddingBottom: 8, alignItems: 'baseline' }]}>
                      {puntos ? (
                        <T peso={800} size={26} lh={30} num color={colorCifra} style={{ letterSpacing: -0.8 }}>
                          {prom == null ? '—' : prom.toFixed(dec)}
                          <T peso={600} size={13} color={c.textMuted}>{` ${unidad} promedio`}</T>
                        </T>
                      ) : (
                        <Skeleton width={176} height={30} />
                      )}
                      {puntos?.length ? (
                        <T size={12} color={hasta ? c.warning : c.textMuted}>
                          {hasta ? textoHasta(hasta) : `${fechaCorta(puntos[0].periodo)} – ${fechaCorta(puntos.at(-1).periodo)}`}
                        </T>
                      ) : null}
                    </View>
                    {puntos?.length ? (
                      <View style={{ paddingHorizontal: 4, paddingBottom: 10, gap: 4 }}>
                        <T size={12} color={c.textSecondary} num>{textoResumen(variable, datos, unidad, dec)}</T>
                        {vieja ? (
                          <View style={s.marca} accessible accessibilityLabel={`Sin conexión. ${textoUltimaLectura(lectura)}`}>
                            <Icon name="wifi-off" size={13} color={c.offline} />
                            <T size={12} peso={700} color={c.offline}>Sin conexión</T>
                            <T size={12} color={c.textSecondary} num style={{ flexShrink: 1 }}>{`· ${textoUltimaLectura(lectura)}`}</T>
                          </View>
                        ) : null}
                        <LeyendaGrafica variable={variable} umbral={u} />
                      </View>
                    ) : null}
                  </View>
                  {puntos ? (
                    <GraficaVariable variable={variable} puntos={puntos} umbral={u} intervalo={rango.intervalo} alto={altoGrafica} />
                  ) : (
                    <SkeletonGrafica height={altoGrafica} />
                  )}
                </>
              )}
            </Card>
          <View style={s.tres} onLayout={alto.medirTres}>
            {[
              { k: 'Mínimo', v: minimo == null ? null : minimo.toFixed(dec), bg: c.surface, et: c.textMuted },
              { k: 'Máximo', v: maximo == null ? null : maximo.toFixed(dec), bg: c.surface, et: c.textMuted, alto: u && maximo > Number(u.advertencia_max) },
              {
                k: 'En rango',
                v: dentro == null ? null : `${dentro} %`,
                bg: dentro != null && dentro < 90 ? c.warningSoft : c.accentSoft,
                et: dentro != null && dentro < 90 ? c.warning : c.success,
              },
            ].map((x) => (
              <View
                key={x.k}
                style={[s.cifra, { backgroundColor: x.bg }]}
                accessibilityLabel={x.k === 'En rango' && u ? `${x.v ?? '—'} del tiempo dentro del umbral ${Number(u.advertencia_min ?? 0)} – ${Number(u.advertencia_max)} ${unidad}` : undefined}
              >
                <T size={11} peso={600} color={x.et}>
                  {x.k}
                </T>
                {x.v == null && !puntos ? (
                  <Skeleton height={26} width={56} />
                ) : (
                  <T peso={800} size={20} lh={26} num color={x.alto ? c.danger : c.textPrimary}>
                    {x.v ?? '—'}
                  </T>
                )}
              </View>
            ))}
          </View>
        </>
      )}
    </Pantalla>
  )
}

const textoVacio = (fijo, etiqueta) =>
  fijo
    ? 'No hay mediciones de este dispositivo en el rango que Nico te mostró. Quita el rango para ver el historial completo.'
    : `Este dispositivo todavía no ha registrado mediciones de ${etiqueta.toLowerCase()}. Cuando empiece a reportar, aquí verás su historial.`

const s = StyleSheet.create({
  entre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  csv: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(243,245,242,0.08)' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rangoFijo: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, maxWidth: '100%' },
  marca: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 5 },
  vacio: { alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 8 },
  tres: { flexDirection: 'row', gap: 10 },
  cifra: { flex: 1, gap: 2, padding: 14, borderRadius: 20 },
})
