import { useEffect, useState } from 'react'
import { AppState, Keyboard, Modal, ScrollView, StyleSheet, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, IconCircle, T } from '../../components/ui'
import { useAnimaciones } from '../../context/PreferenciasContext'
import { useTema } from '../../context/TemaContext'
import { useMantenimiento } from '../../hooks/useMantenimiento'
import { USAR_MOCKS } from '../../services/config'
import { aceptarMantenimiento, comprobarMantenimiento } from '../../services/mantenimiento'
import { huboRespuestaEn } from '../../utils/mantenimiento.mjs'

const CADA_MS = 15000
const TEXTO_FASE = {
  comprobando: 'Comprobando…',
  sigue: 'Seguimos en mantenimiento. Intenta de nuevo en unos segundos.',
  'sin-respuesta': 'No pudimos comprobarlo. Revisa tu conexión e intenta de nuevo.',
}

// Aviso de mantenimiento a pantalla completa, con o sin sesión. Solo se cierra con «Aceptar» cuando
// el servidor ya contesta: ni el botón atrás de Android ni el paso del tiempo lo quitan.
export function AvisoMantenimiento() {
  const { c, oscuro } = useTema()
  const inset = useSafeAreaInsets()
  const animar = useAnimaciones()
  const { activo, fase, versionObligatoria } = useMantenimiento()
  const [alFrente, setAlFrente] = useState(AppState.currentState !== 'background')

  useEffect(() => {
    const sub = AppState.addEventListener('change', (e) => setAlFrente(e === 'active'))
    return () => sub.remove()
  }, [])

  // Al abrir o volver al frente, una comprobación; después cada 15 s, salvo que la API haya
  // contestado hace poco (con sesión ya se consulta sola). Con el aviso abierto no se sondea.
  useEffect(() => {
    if (USAR_MOCKS || !alFrente || activo) return undefined
    comprobarMantenimiento()
    const timer = setInterval(() => {
      if (!huboRespuestaEn(CADA_MS)) comprobarMantenimiento()
    }, CADA_MS)
    return () => clearInterval(timer)
  }, [alFrente, activo])

  // La actualización obligatoria de la app va antes: mientras esté abierta, este aviso espera.
  const visible = activo && !versionObligatoria
  useEffect(() => {
    if (visible) Keyboard.dismiss()
  }, [visible])
  if (!visible) return null

  return (
    <Modal visible animationType={animar ? 'fade' : 'none'} statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}>
      <StatusBar style={oscuro ? 'light' : 'dark'} />
      <View
        accessibilityViewIsModal
        style={[s.pantalla, { backgroundColor: c.background, paddingTop: inset.top, paddingBottom: inset.bottom + 24 }]}
      >
        <ScrollView contentContainerStyle={s.centro}>
          <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={s.mensaje}>
            <IconCircle name="wrench" size="lg" />
            <T peso={700} size={22} lh={28} style={s.texto}>
              Estamos en mantenimiento
            </T>
            <T size={15} lh={22} color={c.textSecondary} style={s.texto}>
              Estamos actualizando Núcleo. Acepta para volver a cargar; tarda unos momentos.
            </T>
          </View>
        </ScrollView>
        <View style={s.pie}>
          <View accessibilityLiveRegion="polite" style={s.estado}>
            <T peso={600} size={14} lh={20} color={c.textSecondary} style={s.texto}>
              {TEXTO_FASE[fase] ?? ''}
            </T>
          </View>
          <Button variant="primary" size="lg" block disabled={fase === 'comprobando'} onPress={aceptarMantenimiento}>
            Aceptar
          </Button>
        </View>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  pantalla: { flex: 1, paddingHorizontal: 24 },
  centro: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24 },
  mensaje: { alignItems: 'center', gap: 12, maxWidth: 360 },
  texto: { textAlign: 'center' },
  pie: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: 12 },
  // Alto de dos renglones reservado: el botón no se mueve cuando aparece el estado.
  estado: { minHeight: 40, justifyContent: 'flex-end' },
})
