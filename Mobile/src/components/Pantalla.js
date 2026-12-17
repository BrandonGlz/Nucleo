import { Children, useCallback, useEffect, useRef, useState } from 'react'
import { useIsFocused } from '@react-navigation/native'
import { Animated, Easing, FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAnimaciones } from '../context/PreferenciasContext'
import { TemaFijo, useTema } from '../context/TemaContext'
import { espacioBurbuja, useBurbujaVisible } from '../modules/agente/BurbujaNico'
import { marca } from '../theme'
import { LogoMark } from './ui'

// Decoraciones de la zona oscura: anillos y el ícono verde, según la pantalla.
function Deco({ tipo }) {
  // Radio = lado / 2 (no 999): un borde sin fondo con radio mayor a la mitad puede dibujarse mal en Android.
  const anillo = (st, color = 'rgba(243,245,242,0.08)') => <View style={[s.anillo, { borderColor: color, borderRadius: st.width / 2 }, st]} />
  if (tipo === 'centro') return <View style={s.deco}>{anillo({ alignSelf: 'center', top: 60, width: 330, height: 330 })}</View>
  if (tipo === 'perfil')
    return (
      <View style={s.deco}>
        {anillo({ alignSelf: 'center', top: -40, width: 360, height: 360 })}
        {anillo({ alignSelf: 'center', top: 15, width: 250, height: 250 })}
        <View style={{ position: 'absolute', right: -36, bottom: -40 }}>
          <LogoMark tone="verde" size={120} />
        </View>
      </View>
    )
  const rojo = tipo === 'alerta'
  return (
    <View style={s.deco}>
      {anillo({ right: -150, bottom: -170, width: 300, height: 300 }, rojo ? 'rgba(255,107,94,0.22)' : undefined)}
      {anillo({ right: -100, bottom: -120, width: 200, height: 200 }, rojo ? 'rgba(255,107,94,0.14)' : undefined)}
      {!rojo && (
        <View style={{ position: 'absolute', right: -50, bottom: -60, opacity: 0.2 }}>
          <LogoMark tone="verde" size={150} />
        </View>
      )}
    </View>
  )
}

// Jalar para refrescar: la mayoría de las consultas se repiten en segundo plano (sin esqueleto) y
// terminan en milisegundos, así que el indicador se soltaba antes de verse. Se mantiene un mínimo de
// `MIN_RECARGA` ms desde que se jala, y más si `onRecargar` devuelve una promesa que tarda.
const MIN_RECARGA = 700
function useRecarga(onRecargar) {
  const [recargando, setRecargando] = useState(false)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  const alRecargar = () => {
    clearTimeout(timer.current)
    setRecargando(true)
    const inicio = Date.now()
    Promise.resolve(onRecargar?.())
      .catch(() => {})
      .then(() => {
        timer.current = setTimeout(() => setRecargando(false), Math.max(0, MIN_RECARGA - (Date.now() - inicio)))
      })
  }
  return { recargando, alRecargar }
}

// Esquema de las pantallas móviles: zona oscura con el dato principal y hoja clara que
// sube sobre ella con el resto. Todo hace scroll; `pestanas` deja lugar a la barra flotante y
// `compacta` reduce los márgenes para que la pantalla quepa sin desplazarse.
// Listas largas: con `lista` (`{ data, renderItem, keyExtractor, espacio, pie, ... }`) el scroll lo hace un FlatList,
// que solo dibuja las filas cercanas a la pantalla. La zona y la cabecera de la hoja (los `children`) van en
// `ListHeaderComponent`; cada fila lleva el fondo y el margen de la hoja, y el pie (`lista.pie` + el espacio de la
// burbuja) crece para que la hoja llene la pantalla aunque haya pocas filas. `espacio` es la separación bajo cada
// fila (número o `(fila, i) => número`). `scrollRef` es el del FlatList (`scrollToOffset`, `scrollToIndex`).
// Área segura: la zona empieza bajo la barra de estado, el notch o la Dynamic Island (inset.top) y
// la hoja deja libre la barra de navegación o el indicador de inicio (inset.bottom).
export function Pantalla({ zona, deco = 'anillos', pestanas = true, compacta, recargando, onRecargar, scrollRef, lista, children }) {
  const recarga = useRecarga(onRecargar)
  const { c } = useTema()
  const inset = useSafeAreaInsets()
  // Solo la primera vez que se abre una pestaña su contenido entra (corto, en el hilo nativo); al volver
  // a ella o regresar de un detalle ya está a la vista. Las pantallas de detalle (sin pestañas) no
  // animan su contenido: ya entran deslizándose desde la derecha.
  const animar = useAnimaciones() && pestanas
  const enfocada = useIsFocused()
  const burbuja = useBurbujaVisible()
  const base = (pestanas ? (compacta ? 100 : 120) : 32) + inset.bottom
  // El espacio de la burbuja de Nico solo va al final del contenido y solo si la persona la ve.
  const pie = burbuja ? Math.max(base, espacioBurbuja(pestanas, inset.bottom)) : base
  const [p] = useState(() => new Animated.Value(animar ? 0 : 1))
  const entro = useRef(false)
  useEffect(() => {
    if (!enfocada || entro.current) return
    entro.current = true
    if (!animar) {
      p.setValue(1)
      return
    }
    Animated.timing(p, { toValue: 1, duration: 300, easing: Easing.bezier(0.2, 0, 0, 1), useNativeDriver: true }).start()
  }, [enfocada, animar, p])
  const tramo = (desde, hasta, de, a) => p.interpolate({ inputRange: [0, desde, hasta, 1], outputRange: [de, de, a, a] })
  // La hoja (grande y con sombra) solo se desplaza: animar su transparencia obliga a Android a
  // redibujarla completa en cada cuadro. Lo que aparece son la zona y los bloques, que son ligeros.
  const subeHoja = { transform: [{ translateY: tramo(0, 0.8, 24, 0) }] }
  const apareceZona = { opacity: tramo(0, 0.6, 0, 1) }
  // Escalón de cada bloque de la hoja: empieza un poco después del anterior.
  const bloque = (i) => {
    const desde = Math.min(0.1 + i * 0.06, 0.4)
    return { opacity: tramo(desde, desde + 0.5, 0, 1), transform: [{ translateY: tramo(desde, desde + 0.5, 10, 0) }] }
  }
  const refresco = onRecargar ? (
    // `progressViewOffset` (Android) baja el indicador bajo la barra de estado; en iPhone el
    // contenido ya empieza bajo el notch o la Dynamic Island por el paddingTop de la zona.
    <RefreshControl
      refreshing={!!recargando || recarga.recargando}
      onRefresh={recarga.alRecargar}
      tintColor={marca.claro}
      colors={[marca.verde]}
      progressBackgroundColor={marca.tinta}
      progressViewOffset={inset.top}
    />
  ) : undefined
  const zonaEl = (
    <TemaFijo tema="dark">
      <View style={[s.zona, { paddingTop: inset.top + (compacta ? 8 : 16) }, compacta && { paddingBottom: 22 }]}>
        <Deco tipo={deco} />
        <Animated.View style={[{ gap: compacta ? 12 : 16 }, apareceZona]}>{zona}</Animated.View>
      </View>
    </TemaFijo>
  )
  const bloques = Children.toArray(children).map((hijo, i) => (
    <Animated.View key={hijo.key ?? i} style={[{ gap: compacta ? 12 : 14 }, bloque(i)]}>
      {hijo}
    </Animated.View>
  ))
  // Estables aunque Pantalla se vuelva a dibujar (p. ej. al abrir una hoja): FlatList no rehace
  // las filas visibles si sus datos y `renderItem` no cambiaron.
  const espacioLista = lista?.espacio ?? 8
  const renderFilaLista = lista?.renderItem
  const huecoDe = useCallback(
    (fila, i) => (typeof espacioLista === 'function' ? espacioLista(fila, i) : espacioLista),
    [espacioLista],
  )
  const renderItemContenedor = useCallback(
    ({ item, index }) => (
      // Cada fila se extiende 1 px bajo la siguiente: con pantallas de escala fraccionaria quedaba una
      // costura oscura (el fondo de la zona) entre filas.
      <View style={{ backgroundColor: c.background, paddingHorizontal: 16, paddingBottom: huecoDe(item, index) + 1, marginBottom: -1, zIndex: 1 }}>
        {renderFilaLista({ item, index })}
      </View>
    ),
    [c.background, huecoDe, renderFilaLista],
  )
  if (lista) {
    // `renderItem` y `espacio` ya van en `renderItemContenedor`: fuera de `resto`, o el
    // `{...resto}` de abajo volvería a poner la fila sin su contenedor (fondo, márgenes y hueco).
    const { data, keyExtractor, pie: pieLista, renderItem: _fila, espacio: _espacio, ...resto } = lista
    const gap = compacta ? 12 : 14
    return (
      <View style={{ flex: 1, backgroundColor: marca.tinta }}>
        <StatusBar style="light" />
        <FlatList
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
          refreshControl={refresco}
          data={data}
          keyExtractor={keyExtractor}
          renderItem={renderItemContenedor}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={5}
          ListHeaderComponent={
            <>
              {zonaEl}
              <Animated.View
                style={[
                  s.hoja,
                  subeHoja,
                  // marginBottom -1: la hoja se mete 1 px bajo la primera fila (que va encima) para que no quede costura con escalas fraccionarias.
                  { backgroundColor: c.background, flexGrow: 0, marginBottom: -1, paddingBottom: (data.length ? gap : 0) + 1 },
                  compacta && { paddingTop: 16, gap: 12 },
                ]}
              >
                {bloques}
              </Animated.View>
            </>
          }
          ListFooterComponent={pieLista ?? <View />}
          ListFooterComponentStyle={{ flexGrow: 1, zIndex: 1, backgroundColor: c.background, paddingHorizontal: 16, paddingBottom: pie }}
          {...resto}
        />
      </View>
    )
  }
  return (
    <View style={{ flex: 1, backgroundColor: marca.tinta }}>
      <StatusBar style="light" />
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        refreshControl={refresco}
      >
        {zonaEl}
        <Animated.View
          style={[
            s.hoja,
            subeHoja,
            {
              backgroundColor: c.background,
              paddingBottom: pie,
            },
            compacta && { paddingTop: 16, gap: 12 },
          ]}
        >
          {bloques}
        </Animated.View>
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  zona: { paddingHorizontal: 20, paddingBottom: 30, overflow: 'hidden' },
  deco: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  anillo: { position: 'absolute', borderWidth: 2 },
  hoja: {
    flexGrow: 1, marginTop: -4, paddingTop: 20, paddingHorizontal: 16, gap: 14,
    borderTopLeftRadius: 32, borderTopRightRadius: 32,
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 40, shadowOffset: { width: 0, height: -12 }, elevation: 8,
  },
})
