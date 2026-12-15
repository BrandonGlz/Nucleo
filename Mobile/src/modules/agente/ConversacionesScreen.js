import { useMemo, useState } from 'react'
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAnimaciones } from '../../context/PreferenciasContext'
import { EstadoVacio } from '../../components/EstadoError'
import { HojaInferior } from '../../components/HojaInferior'
import { useTema } from '../../context/TemaContext'
import { diaRelativo } from '../../utils/formato'
import { Aparece, Button, Icon, Input, T } from '../../components/ui'

const grupos = (conversaciones) => {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const ayer = new Date(hoy)
  ayer.setDate(ayer.getDate() - 1)
  const semana = new Date(hoy)
  semana.setDate(semana.getDate() - 6)
  const salida = [
    { id: 'hoy', label: 'Hoy', items: [] },
    { id: 'ayer', label: 'Ayer', items: [] },
    { id: 'semana', label: 'Esta semana', items: [] },
    { id: 'antes', label: 'Antes', items: [] },
  ]
  for (const c of conversaciones) {
    const fecha = c.fecha ? new Date(c.fecha) : new Date(0)
    if (fecha >= hoy) salida[0].items.push(c)
    else if (fecha >= ayer) salida[1].items.push(c)
    else if (fecha >= semana) salida[2].items.push(c)
    else salida[3].items.push(c)
  }
  return salida.filter((g) => g.items.length)
}

// Pantalla completa de conversaciones: búsqueda, grupos por fecha, renombrar y borrar.
export function ConversacionesScreen({ visible, conversaciones, onCerrar, onNueva, puedeNueva = true, onAbrir, onRenombrar, onBorrar }) {
  const { c } = useTema()
  const animar = useAnimaciones()
  const inset = useSafeAreaInsets()
  const [busqueda, setBusqueda] = useState('')
  const [renombrando, setRenombrando] = useState(null)
  const [titulo, setTitulo] = useState('')
  const [menu, setMenu] = useState(null)
  const [confirmar, setConfirmar] = useState(null)
  // Lo último que mostraron las hojas se conserva mientras bajan, para que no se vacíen antes de salir.
  const [menuVisto, setMenuVisto] = useState(null)
  const [confirmarVisto, setConfirmarVisto] = useState(null)
  if (menu && menu !== menuVisto) setMenuVisto(menu)
  if (confirmar && confirmar !== confirmarVisto) setConfirmarVisto(confirmar)
  const m = menu ?? menuVisto
  const porBorrar = confirmar ?? confirmarVisto
  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return conversaciones.filter((x) => !q || `${x.titulo} ${(x.mensajes ?? []).map((m) => m.texto).join(' ')}`.toLowerCase().includes(q))
  }, [conversaciones, busqueda])
  const lista = grupos(filtradas)
  const pulsacion = (conv) => setMenu(conv)
  const guardar = (id) => {
    onRenombrar(id, titulo)
    setRenombrando(null)
  }
  return (
    <>
      <Modal visible={visible} animationType={animar ? 'slide' : 'none'} statusBarTranslucent onRequestClose={onCerrar}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[s.pantalla, { backgroundColor: c.background, paddingTop: inset.top + 12, paddingBottom: inset.bottom }]}>
          <View style={s.cabeza}>
            <T peso={800} size={26} lh={32} style={{ flex: 1 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Conversaciones</T>
            <Pressable onPress={onCerrar} accessibilityRole="button" accessibilityLabel="Cerrar conversaciones" hitSlop={8} style={s.cerrar}>
              <Icon name="x" size={22} color={c.textPrimary} />
            </Pressable>
          </View>
          <View style={{ paddingHorizontal: 16 }}>
            <Input icon="search" placeholder="Buscar conversaciones…" value={busqueda} onChangeText={setBusqueda} autoCapitalize="none" />
          </View>
          <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
            <Button variant="primary" size="sm" icon="plus" block disabled={!puedeNueva} onPress={onNueva}>
              Nueva conversación
            </Button>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
            {lista.length === 0 && (
              <Aparece>
                <EstadoVacio
                  icono={conversaciones.length ? 'search' : 'message-square'}
                  titulo={conversaciones.length ? 'Sin coincidencias' : 'Aún no hay conversaciones'}
                  mensaje={conversaciones.length ? 'No hay conversaciones que coincidan.' : 'Usa «Nueva conversación» para empezar.'}
                />
              </Aparece>
            )}
            {lista.map((grupo) => (
              <View key={grupo.id} style={{ gap: 6 }}>
                <T mayus color={c.textMuted}>{grupo.label}</T>
                {grupo.items.map((conv, indice) => {
                  const editando = renombrando === conv.id
                  const cuerpo = (
                    <>
                      <Icon name="message-square" size={16} color={c.textMuted} />
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        {editando ? (
                          <TextInput
                            value={titulo}
                            onChangeText={setTitulo}
                            onSubmitEditing={() => guardar(conv.id)}
                            onKeyPress={(e) => {
                              if (e.nativeEvent.key === 'Enter') guardar(conv.id)
                            }}
                            autoFocus
                            maxLength={80}
                            style={[s.entrada, { color: c.textPrimary, borderColor: c.focusRing }, Platform.OS === 'web' && { outlineStyle: 'none' }]}
                          />
                        ) : (
                          <T peso={700} size={13} numberOfLines={1}>{conv.titulo}</T>
                        )}
                        <T size={11} color={c.textMuted} numberOfLines={1}>
                          {`${diaRelativo(conv.fecha)} · ${conv.alcance === 'AREA' ? `Área: ${conv.area_nombre}` : conv.alcance === 'ORGANIZACION' ? 'Toda la organización' : `Dispositivo: ${conv.dispositivo_nombre}`}`}
                        </T>
                      </View>
                    </>
                  )
                  // Al renombrar no se anida un botón dentro de otro: la fila deja de ser Pressable.
                  return editando ? (
                    <View key={conv.id} style={[s.fila, { backgroundColor: c.surface, borderColor: c.border }]}>
                      {cuerpo}
                      <Pressable onPress={() => guardar(conv.id)} accessibilityRole="button" accessibilityLabel="Guardar nombre" hitSlop={8}>
                        <Icon name="check" size={18} color={c.accent} />
                      </Pressable>
                    </View>
                  ) : (
                    <Aparece key={conv.id} indice={indice}>
                      <Pressable
                        onPress={() => {
                          onAbrir(conv)
                          onCerrar()
                        }}
                        onLongPress={() => pulsacion(conv)}
                        delayLongPress={350}
                        accessibilityRole="button"
                        accessibilityLabel={`Abrir ${conv.titulo}. Mantén pulsado para renombrar o borrar.`}
                        style={({ pressed }) => [s.fila, { backgroundColor: c.surface, borderColor: c.border }, pressed && { opacity: 0.7, transform: [{ scale: 0.99 }] }]}
                      >
                        {cuerpo}
                      </Pressable>
                    </Aparece>
                  )
                })}
              </View>
            ))}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
      <HojaInferior visible={!!menu} onCerrar={() => setMenu(null)} etiquetaCerrar="Cerrar acciones" paddingHorizontal={16}>
        <T peso={700} size={16} numberOfLines={2}>{m?.titulo}</T>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setRenombrando(menu.id)
            setTitulo(menu.titulo)
            setMenu(null)
          }}
          style={({ pressed }) => [s.opcion, { borderColor: c.border }, pressed && { opacity: 0.7 }]}
        >
          <Icon name="square-pen" size={18} color={c.textPrimary} />
          <T peso={600} size={14}>Renombrar</T>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setConfirmar(menu)
            setMenu(null)
          }}
          style={({ pressed }) => [s.opcion, { borderColor: c.border }, pressed && { opacity: 0.7 }]}
        >
          <Icon name="trash-2" size={18} color={c.danger} />
          <T peso={600} size={14} color={c.danger}>Borrar</T>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setMenu(null)} style={s.cancelar}>
          <T peso={700} size={14} color={c.textSecondary}>Cancelar</T>
        </Pressable>
      </HojaInferior>
      <HojaInferior visible={!!confirmar} onCerrar={() => setConfirmar(null)} etiquetaCerrar="Cerrar confirmación" paddingHorizontal={16}>
        <T peso={800} size={18}>¿Borrar conversación?</T>
        <T size={13} lh={19} color={c.textSecondary}>{`«${porBorrar?.titulo ?? ''}» se borrará de este teléfono. No se puede deshacer.`}</T>
        <View style={s.confirmacion}>
          <Pressable accessibilityRole="button" onPress={() => setConfirmar(null)} style={[s.boton, { borderColor: c.border }]}>
            <T peso={700} size={14} color={c.textSecondary}>Cancelar</T>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onBorrar(confirmar.id)
              setConfirmar(null)
            }}
            style={[s.boton, { backgroundColor: c.danger, borderColor: c.danger }]}
          >
            <T peso={700} size={14} color={c.onAccent ?? '#fff'}>Borrar</T>
          </Pressable>
        </View>
      </HojaInferior>
    </>
  )
}

const s = StyleSheet.create({
  pantalla: { flex: 1 },
  cabeza: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  cerrar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, borderWidth: 1 },
  entrada: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, fontSize: 13 },
  opcion: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14, borderWidth: 1 },
  cancelar: { alignItems: 'center', paddingVertical: 12 },
  confirmacion: { flexDirection: 'row', gap: 10, marginTop: 4 },
  boton: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 14, borderWidth: 1 },
})
