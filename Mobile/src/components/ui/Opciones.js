import { Animated, Pressable, StyleSheet, View } from 'react-native'
import { useTema } from '../../context/TemaContext'
import { radius } from '../../theme'
import { control, marca } from '../../theme'
import { Input, IconCircle } from './Basicos'
import { Icon } from './Icon'
import { usePresion } from './mov'
import { T } from './Texto'

// Piezas comunes de los selectores en hoja (SelectorDispositivo y SelectorAlcance): campo de búsqueda
// y fila de opción. Como en el Desplegable de la web, la búsqueda aparece sola con más de 8 opciones y
// ignora acentos y mayúsculas; la opción elegida lleva check y las filas truncan sus textos.
export const UMBRAL_BUSQUEDA = 8

const sinAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Filtra `items` con el texto buscado; `textos(item)` devuelve los textos donde buscar (nombre, área…).
export function filtrarOpciones(items, buscado, textos) {
  const q = sinAcentos(buscado).trim()
  if (!q) return items
  return items.filter((it) => textos(it).some((t) => sinAcentos(t).includes(q)))
}

export function BuscadorOpciones({ valor, onCambiar, placeholder = 'Buscar…' }) {
  return (
    <View style={s.buscador}>
      <Input
        icon="search"
        value={valor}
        onChangeText={onCambiar}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
    </View>
  )
}

// Fila de una opción: ícono circular, contenido (`children`, con textos de una línea) y check si es la
// elegida. Borde sutil; solo la elegida lleva el verde suave y el borde de acento.
export function FilaOpcion({ icono, activo, onPress, accessibilityLabel, children }) {
  const { c } = useTema()
  const { manejadores, estilo } = usePresion(0.98)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: !!activo }}
      onPress={onPress}
      {...manejadores}
    >
      <Animated.View style={[s.fila, { backgroundColor: activo ? c.accentSoft : c.surface, borderColor: activo ? c.accent : c.border }, estilo]}>
        <IconCircle name={icono} size="sm" tone={activo ? 'accent' : 'neutral'} />
        <View style={s.contenido}>{children}</View>
        {activo ? <Icon name="check" size={20} color={c.success} /> : null}
      </Animated.View>
    </Pressable>
  )
}

// Disparador de los selectores en hoja: cápsula de la altura de los controles con la etiqueta chica
// arriba, el valor truncado y el chevron. En la zona oscura usa la superficie translúcida; sobre la
// hoja (`tono="hoja"`) usa los tokens de los Input (controlFondo/controlBorde) y admite error y
// deshabilitado. Al presionar se encoge un poco.
export function CampoSelector({ icono, etiqueta, valor, onPress, accessibilityLabel, disabled, error, vacio, tono = 'oscuro' }) {
  const { c } = useTema()
  const { manejadores, estilo } = usePresion(0.98)
  const enHoja = tono === 'hoja'
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      {...manejadores}
    >
      <Animated.View
        style={[
          s.campo,
          enHoja && s.campoHoja,
          enHoja && { backgroundColor: c.controlFondo, borderColor: error ? c.danger : c.controlBorde },
          disabled && { opacity: 0.6 },
          estilo,
        ]}
      >
        <Icon name={icono} size={18} color={enHoja ? c.textMuted : marca.verde} />
        <View style={s.contenido}>
          {etiqueta ? (
            <T size={11} lh={13} color={enHoja ? c.textSecondary : 'rgba(243,245,242,0.55)'} mayus style={{ lineHeight: 13 }}>
              {etiqueta}
            </T>
          ) : null}
          <T peso={etiqueta ? 700 : 500} size={control.letra} lh={18} numberOfLines={1} color={enHoja ? (vacio ? c.textMuted : c.textPrimary) : undefined}>
            {valor}
          </T>
        </View>
        <Icon name="chevron-down" size={20} color={enHoja ? c.textMuted : 'rgba(243,245,242,0.7)'} />
      </Animated.View>
    </Pressable>
  )
}

export function SinResultados({ texto = 'Sin resultados' }) {
  const { c } = useTema()
  return (
    <T size={13} color={c.textMuted} style={s.vacio}>
      {texto}
    </T>
  )
}

const s = StyleSheet.create({
  buscador: { paddingHorizontal: 16, paddingBottom: 4 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.md + 2, borderWidth: 1 },
  contenido: { flex: 1, minWidth: 0, gap: 2 },
  campo: { flexDirection: 'row', alignItems: 'center', gap: 12, height: control.alto, paddingHorizontal: 16, borderRadius: radius.full, borderWidth: control.borde, borderColor: 'rgba(243,245,242,0.22)', backgroundColor: 'rgba(243,245,242,0.08)' },
  campoHoja: { gap: 8, paddingLeft: 16, paddingRight: 12 },
  vacio: { textAlign: 'center', paddingVertical: 24 },
})
