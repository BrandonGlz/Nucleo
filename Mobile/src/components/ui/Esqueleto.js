import { useState } from 'react'
import { Animated, StyleSheet, View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { useTema } from '../../context/TemaContext'
import { radius } from '../../theme'
import { useRelojBrillo } from './mov'

// Bloque de carga: base del tema y un brillo sutil que lo cruza (solo transform; todos comparten un
// reloj). Con «Reducir animaciones» queda quieto. Las variantes de abajo se arman con él.
export function Skeleton({ width = '100%', height = 16, round, style }) {
  const { c } = useTema()
  const reloj = useRelojBrillo()
  const [ancho, setAncho] = useState(0)
  const banda = Math.max(60, Math.round(ancho * 0.6))
  return (
    <View
      onLayout={(e) => setAncho(Math.round(e.nativeEvent.layout.width))}
      style={[{ width, height, borderRadius: round ? 999 : radius.xs, backgroundColor: c.border, overflow: 'hidden' }, style]}
    >
      {reloj && ancho > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { width: banda, transform: [{ translateX: reloj.interpolate({ inputRange: [0, 1], outputRange: [-banda, ancho] }) }] },
          ]}
        >
          <Svg width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="brillo" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={c.skelBrillo} stopOpacity="0" />
                <Stop offset="0.5" stopColor={c.skelBrillo} stopOpacity="1" />
                <Stop offset="1" stopColor={c.skelBrillo} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#brillo)" />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  )
}

// Línea de texto (alto 12 por defecto).
export function SkeletonLinea({ width = '100%', height = 12, style }) {
  return <Skeleton width={width} height={height} style={style} />
}

// Bloque grande (imagen, gráfica, cifra) con las esquinas de las tarjetas.
export function SkeletonBloque({ width = '100%', height = 96, style }) {
  return <Skeleton width={width} height={height} style={[{ borderRadius: radius.md }, style]} />
}

// Fila de lista: círculo y dos líneas, con una marca opcional al final.
export function SkeletonFila({ marca, style }) {
  return (
    <View style={[s.fila, style]} accessibilityLabel="Cargando">
      <Skeleton width={32} height={32} round />
      <View style={s.columna}>
        <Skeleton width="68%" height={14} />
        <Skeleton width="46%" height={11} />
      </View>
      {marca ? <Skeleton width={42} height={20} round /> : null}
    </View>
  )
}

// Tarjeta de carga: `avatar` agrega el círculo del título, `lineas` las líneas de texto y `bloque`
// un bloque al final (alto en px).
export function SkeletonTarjeta({ lineas = 2, avatar, bloque, style }) {
  const { c } = useTema()
  return (
    <View style={[s.tarjeta, { backgroundColor: c.surface, borderColor: c.border }, style]} accessibilityLabel="Cargando">
      <View style={s.fila}>
        {avatar ? <Skeleton width={32} height={32} round /> : null}
        <Skeleton width="55%" height={14} />
      </View>
      {Array.from({ length: lineas }, (_, i) => (
        <Skeleton key={i} width={i === lineas - 1 ? '62%' : '100%'} height={12} />
      ))}
      {bloque ? <SkeletonBloque height={bloque} /> : null}
    </View>
  )
}

// Gráfica de carga: mismas líneas de guía y área baja que las gráficas de línea del sistema.
export function SkeletonGrafica({ height = 190, style }) {
  const { c } = useTema()
  return (
    <View
      style={[{ height, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.controlFondo, padding: 12, justifyContent: 'flex-end' }, style]}
      accessibilityLabel="Cargando gráfica"
    >
      {[1, 2, 3].map((i) => (
        <View
          key={i}
          style={{ position: 'absolute', left: 10, right: 10, top: Math.round((height / 4) * i), height: 1, backgroundColor: c.border, opacity: 0.8 }}
        />
      ))}
      <Skeleton height={Math.round(height * 0.4)} style={{ borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md }} />
    </View>
  )
}

const s = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  columna: { flex: 1, gap: 8 },
  tarjeta: { gap: 12, padding: 16, borderRadius: radius.lg, borderWidth: 1 },
})
