import { Pressable, StyleSheet, View } from 'react-native'
import { useTema } from '../context/TemaContext'
import { fuenteFoto } from '../services/auth'
import { ROL } from '../utils/convertir'
import { nombresEncargados } from '../utils/encargados.mjs'
import { Avatar, Icon, T } from './ui'

// Encargados de un dispositivo en un renglón de 16 px (avatares + nombres con «…», o «Sin
// encargados»), alineados a la derecha: el Panel los pone junto al nombre del área. Los nombres
// completos van en la etiqueta del lector de pantalla y en la hoja de edición. El botón de editar va
// aparte para que el lector anuncie primero la lista y luego la acción, y solo se pinta si el rol
// puede cambiar encargados (`user-pen`, distinto del lápiz de renombrar que el ADMIN ve un renglón
// arriba; 16 px y 44 px táctiles por el hitSlop).
export function EncargadosLinea({ encargados, editable, onEditar, max = 3, style }) {
  const { c } = useTema()
  const lista = (Array.isArray(encargados) ? encargados : []).filter(Boolean)
  const nombres = nombresEncargados(lista)
  const etiqueta = lista.length
    ? `Encargados: ${lista.map((e) => `${e.nombre}${e.rol ? ` (${ROL[e.rol] ?? e.rol})` : ''}`).join(', ')}`
    : 'Sin encargados'
  return (
    <View style={[s.linea, style]}>
      <View style={s.info} accessible accessibilityLabel={etiqueta}>
        <Icon name="users" size={13} color={c.textSecondary} />
        {lista.length ? (
          <>
            <View style={s.avatares} importantForAccessibility="no-hide-descendants" aria-hidden>
              {lista.slice(0, max).map((e) => (
                <Avatar key={e.num} name={e.nombre} size={16} foto={fuenteFoto(e.foto_url)} />
              ))}
              {lista.length > max ? (
                <View style={[s.mas, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}>
                  <T size={8} lh={10} peso={700} color={c.textSecondary}>{`+${lista.length - max}`}</T>
                </View>
              ) : null}
            </View>
            <T size={12} lh={16} color={c.textSecondary} numberOfLines={1} style={s.nombres}>
              {nombres}
            </T>
          </>
        ) : (
          <T size={12} lh={16} color={c.textSecondary} style={s.nombres} numberOfLines={1}>
            Sin encargados
          </T>
        )}
      </View>
      {editable ? (
        <Pressable
          onPress={onEditar}
          accessibilityRole="button"
          accessibilityLabel="Editar encargados"
          hitSlop={14}
          style={({ pressed }) => [s.editar, pressed && { opacity: 0.65 }]}
        >
          <Icon name="user-pen" size={16} color={c.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  )
}

const s = StyleSheet.create({
  linea: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, minWidth: 0, minHeight: 16 },
  info: { flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  avatares: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  nombres: { flexShrink: 1, minWidth: 0 },
  mas: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  editar: { width: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
})
