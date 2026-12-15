import { ScrollView, StyleSheet } from 'react-native'

// Fila de chips de filtro en un solo renglón, sin partirse en dos filas: si no caben, se recorre a un
// lado (cada chip entra completo). Va en el bloque de la lista que filtra, no en la zona oscura.
export function FilaChips({ children }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.fila} contentContainerStyle={s.contenido} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  // Los 16 px laterales de la hoja se compensan para que la fila llegue al borde y los chips se vean pasar.
  fila: { flexGrow: 0, marginHorizontal: -16 },
  contenido: { gap: 8, paddingHorizontal: 16 },
})
