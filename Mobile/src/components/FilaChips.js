import { useState } from 'react'
import { Animated, ScrollView, StyleSheet, View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { useTema } from '../context/TemaContext'
import { MOV, useSigue } from './ui/mov'

const ANCHO_FADE = 28
let contador = 0

// Desvanecido de un borde: del color de la hoja (opaco) a transparente. En el borde derecho va al revés.
// Solo se anima su opacidad (hilo nativo); `visible` lo muestra cuando hay más chips hacia ese lado.
function Desvanecido({ lado, visible, color }) {
  const [id] = useState(() => `fadechips${++contador}`)
  const op = useSigue(visible ? 1 : 0, MOV.rapido, true)
  const izq = lado === 'izq'
  return (
    <Animated.View pointerEvents="none" style={[s.fade, izq ? { left: 0 } : { right: 0 }, { opacity: op }]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={color} stopOpacity={izq ? 1 : 0} />
            <Stop offset="1" stopColor={color} stopOpacity={izq ? 0 : 1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  )
}

// Fila de chips de filtro en un solo renglón, sin partirse en dos filas: si no caben, se recorre a un
// lado y un desvanecido en el borde (solo del lado donde hay más) avisa que continúa, así ningún chip
// se ve cortado de golpe; al final queda un relleno para que el último no quede pegado al borde.
// Va en el bloque de la lista que filtra, no en la zona oscura. `fondo`: color de la hoja (por defecto el del tema).
export function FilaChips({ children, fondo }) {
  const { c } = useTema()
  const [medida, setMedida] = useState({ x: 0, visible: 0, total: 0 })
  // Actualización parcial y funcional: onLayout, onContentSizeChange y onScroll llegan casi juntos y cada
  // uno solo conoce su dato; con valores de la render anterior se pisarían entre sí.
  const cambia = (parte) => setMedida((a) => (Object.keys(parte).every((k) => a[k] === parte[k]) ? a : { ...a, ...parte }))
  const { x, visible, total } = medida
  const hayIzq = x > 2
  const hayDer = total > 0 && x + visible < total - 2
  return (
    <View style={s.caja}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.contenido}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(e) => {
          const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent
          cambia({ x: Math.round(contentOffset.x), visible: Math.round(layoutMeasurement.width), total: Math.round(contentSize.width) })
        }}
        onLayout={(e) => cambia({ visible: Math.round(e.nativeEvent.layout.width) })}
        onContentSizeChange={(w) => cambia({ total: Math.round(w) })}
      >
        {children}
      </ScrollView>
      <Desvanecido lado="izq" visible={hayIzq} color={fondo ?? c.background} />
      <Desvanecido lado="der" visible={hayDer} color={fondo ?? c.background} />
    </View>
  )
}

const s = StyleSheet.create({
  // Los 16 px laterales de la hoja se compensan para que la fila llegue al borde y los chips se vean pasar.
  caja: { flexGrow: 0, marginHorizontal: -16 },
  // paddingEnd real: el último chip llega completo y con aire al recorrer hasta el final.
  contenido: { gap: 8, paddingHorizontal: 16, paddingEnd: 24 },
  fade: { position: 'absolute', top: 0, bottom: 0, width: ANCHO_FADE },
})
