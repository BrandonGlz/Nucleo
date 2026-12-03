import { useEffect, useRef, useState } from 'react'
import { Animated, Dimensions, Easing, Modal, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAnimaciones } from '../context/PreferenciasContext'
import { useTema } from '../context/TemaContext'
import { T } from './ui'

// Hoja inferior común: el fondo se funde y la hoja sube desde abajo; al cerrar hace la animación
// inversa antes de desmontarse. `onCerrar` es la acción de cancelar/salir: la hoja, el fondo y el
// botón atrás de Android hacen lo mismo. `alCerrarse` corre cuando terminó la salida (p. ej. cerrar la
// sesión después de que la hoja bajó, no antes). `maxHeight`, `paddingHorizontal`, `gap` y `asaMargin`
// permiten usarla también como base del selector de dispositivos.
export function HojaInferior({
  visible,
  titulo,
  onCerrar,
  alCerrarse,
  etiquetaCerrar = 'Cerrar',
  maxHeight,
  paddingHorizontal = 20,
  gap = 12,
  asaMargin = 0,
  tituloStyle,
  children,
}) {
  const { c } = useTema()
  const inset = useSafeAreaInsets()
  const animar = useAnimaciones()
  const [montada, setMontada] = useState(visible)
  const [p] = useState(() => new Animated.Value(0))
  // En una ref para que un `alCerrarse` nuevo en cada render no reinicie la animación.
  const alCerrarseRef = useRef(alCerrarse)
  useEffect(() => {
    alCerrarseRef.current = alCerrarse
  })
  if (visible && !montada) setMontada(true)
  useEffect(() => {
    if (!montada) return
    Animated.timing(p, {
      toValue: visible ? 1 : 0,
      // Entra frenando al final; sale acelerando poco a poco para que el cierre se vea, no que se corte.
      duration: animar ? (visible ? 320 : 280) : 0,
      easing: visible ? Easing.bezier(0.2, 0, 0, 1) : Easing.bezier(0.4, 0, 1, 1),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (!finished || visible) return
      setMontada(false)
      alCerrarseRef.current?.()
    })
  }, [visible, montada, animar, p])
  const alto = Dimensions.get('window').height
  const subida = p.interpolate({ inputRange: [0, 1], outputRange: [alto * 0.6, 0] })
  return (
    <Modal visible={montada} transparent animationType="none" statusBarTranslucent onRequestClose={onCerrar}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: p }]}>
        <Pressable style={s.fondo} onPress={onCerrar} accessibilityLabel={etiquetaCerrar} />
      </Animated.View>
      <Animated.View
        style={[
          s.hoja,
          {
            backgroundColor: c.background,
            paddingBottom: 16 + inset.bottom,
            paddingHorizontal,
            gap,
            maxHeight,
            transform: [{ translateY: subida }],
          },
        ]}
      >
        <View style={[s.asa, { backgroundColor: c.border, marginBottom: asaMargin }]} />
        {titulo ? (
          <T peso={700} size={18} style={tituloStyle}>
            {titulo}
          </T>
        ) : null}
        {children}
      </Animated.View>
    </Modal>
  )
}

const s = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  hoja: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 10, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  asa: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2 },
})
