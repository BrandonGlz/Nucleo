import { useEffect, useRef, useState } from 'react'
import { Animated, Pressable, StyleSheet, View } from 'react-native'
import { useAnimaciones } from '../../context/PreferenciasContext'
import { useTema } from '../../context/TemaContext'
import { control } from '../../theme'
import { Cuenta } from './Basicos'
import { MOV } from './mov'
import { T } from './Texto'

// Control segmentado a todo el ancho para filtrar UNA lista (la forma «filtro» de las pestañas de la web):
// las partes miden lo mismo, el nombre va arriba y el número abajo, y una sola pastilla se desliza hasta la
// elegida. Cada ítem: { id, label, count?, atencion? }. Con `count` muestra la burbuja neutra y con `atencion`
// la pinta verde; sin `count` reserva su hueco para que la altura no salte mientras llegan los datos.
// Android: fondo y borde van en el MISMO contenedor, con radio = alto / 2 medido (nunca una capa de borde
// aparte); la pastilla solo mueve `transform` con el driver nativo y su ancho no se anima; los textos
// crecen (`minHeight`, sin alturas fijas) y la etiqueta cabe en una línea.
export function Segmentado({ items, value, onChange, accessibilityLabel }) {
  const { c } = useTema()
  const animar = useAnimaciones()
  const [caja, setCaja] = useState({ w: 0, h: 0 })
  const n = items.length
  const indice = Math.max(0, items.findIndex((it) => it.id === value))
  const hueco = control.relleno + control.borde
  const ancho = n ? (caja.w - 2 * hueco) / n : 0
  const alto = caja.h - 2 * hueco
  const medida = Number.isFinite(ancho) && Number.isFinite(alto) && ancho > 0 && alto > 0
  const [x] = useState(() => new Animated.Value(0))
  const colocada = useRef(false)
  // La pastilla no se dibuja hasta tener medidas y posición; antes la opción elegida lleva su propio fondo.
  const [lista, setLista] = useState(false)
  useEffect(() => {
    if (!medida) return
    const destino = indice * ancho
    if (!colocada.current || !animar) {
      x.setValue(destino)
      colocada.current = true
      setLista(true)
      return
    }
    Animated.timing(x, { toValue: destino, duration: MOV.base, easing: MOV.curva, useNativeDriver: true }).start()
  }, [medida, indice, ancho, animar, x])
  const pintar = lista && medida
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout
        setCaja((a) => (a.w === width && a.h === height ? a : { w: width, h: height }))
      }}
      style={[s.caja, { backgroundColor: c.controlFondo, borderColor: c.controlBorde, borderRadius: caja.h ? caja.h / 2 : 28 }]}
    >
      {pintar ? (
        <Animated.View
          pointerEvents="none"
          style={[s.pieza, { width: ancho, height: alto, borderRadius: alto / 2, backgroundColor: c.seleccion, transform: [{ translateX: x }] }]}
        />
      ) : null}
      {items.map((it) => {
        const activo = it.id === value
        const color = activo ? c.seleccionTexto : c.textSecondary
        const conCuenta = it.count != null
        return (
          <Pressable
            key={it.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: activo }}
            accessibilityLabel={typeof it.label === 'string' && conCuenta ? `${it.label} (${it.count})` : undefined}
            onPress={() => onChange?.(it.id)}
            style={({ pressed }) => [s.parte, !pintar && activo && { backgroundColor: c.seleccion }, pressed && { transform: [{ scale: 0.96 }] }]}
          >
            <T peso={control.peso} size={12} lh={16} color={color} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {it.label}
            </T>
            {conCuenta ? <Cuenta n={it.count} seleccionado={activo} atencion={it.atencion} /> : <View style={s.hueco} />}
          </Pressable>
        )
      })}
    </View>
  )
}

const s = StyleSheet.create({
  caja: { flexDirection: 'row', alignSelf: 'stretch', padding: control.relleno, borderWidth: control.borde },
  // La pastilla se coloca desde el interior del borde: left/top = el relleno.
  pieza: { position: 'absolute', left: control.relleno, top: control.relleno },
  parte: { flex: 1, minWidth: 0, minHeight: control.toque, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 6, paddingHorizontal: 2, borderRadius: 999 },
  hueco: { minHeight: 20 },
})
