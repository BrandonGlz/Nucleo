import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular'
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium'
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold'
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold'
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold'
import { useFonts } from 'expo-font'
import { View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { PreferenciasProvider, usePreferencias } from './src/context/PreferenciasContext'
import { SesionProvider } from './src/context/SesionContext'
import { TemaProvider } from './src/context/TemaContext'
import { AvisoMantenimiento } from './src/modules/mantenimiento/AvisoMantenimiento'
import { AppNavigator } from './src/navigation/AppNavigator'

export default function App() {
  const [fuentes] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  })
  if (!fuentes) return <View style={{ flex: 1, backgroundColor: '#121413' }} />
  return (
    <SafeAreaProvider>
      <PreferenciasProvider>
        <ConPreferencias />
      </PreferenciasProvider>
    </SafeAreaProvider>
  )
}

// Espera a leer las preferencias guardadas para no mostrar un instante el tema equivocado.
function ConPreferencias() {
  const { listas } = usePreferencias()
  if (!listas) return <View style={{ flex: 1, backgroundColor: '#121413' }} />
  return (
    <TemaProvider>
      <SesionProvider>
        <AppNavigator />
      </SesionProvider>
      {/* Fuera de la sesión: también sale en el acceso y mientras se valida la sesión guardada. */}
      <AvisoMantenimiento />
    </TemaProvider>
  )
}
