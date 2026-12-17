import { useEffect, useState } from 'react'
import { Keyboard, useWindowDimensions, View } from 'react-native'
import { DarkTheme, DefaultTheme, NavigationContainer, createNavigationContainerRef } from '@react-navigation/native'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TabBar } from '../components/ui'
import { useAnimaciones } from '../context/PreferenciasContext'
import { useSesion } from '../context/SesionContext'
import { useTema } from '../context/TemaContext'
import { OperadorProvider, pendientesDe, useOperador } from '../hooks/useOperador'
import { PrecargaDatos } from '../hooks/usePrecarga'
import { AvisoActualizacion } from '../modules/actualizacion/AvisoActualizacion'
import { BurbujaNico } from '../modules/agente/BurbujaNico'
import { alTocar } from '../services/notificaciones'
import { acceso, modulos, publicas } from '../modules'

const Stack = createNativeStackNavigator()
const Tab = createBottomTabNavigator()
const permitido = (usuario) => (m) => !m.permiso || m.permiso(usuario)
const pestanasDe = (usuario) => modulos.filter((m) => m.pestana && permitido(usuario)(m))
const apiladasDe = (usuario) => modulos.filter((m) => !m.pestana && permitido(usuario)(m))

// Barra flotante a 16 px de los lados y 24 px del borde inferior, con el contador de alertas pendientes.
function BarraInferior({ state, navigation }) {
  const inset = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { usuario } = useSesion()
  const pestanas = pestanasDe(usuario)
  const { datos } = useOperador()
  const pendientes = pendientesDe(datos).length
  // Con el teclado abierto la barra se oculta para no tapar lo que se escribe (Nico AI).
  const [teclado, setTeclado] = useState(false)
  useEffect(() => {
    const abre = Keyboard.addListener('keyboardDidShow', () => setTeclado(true))
    const cierra = Keyboard.addListener('keyboardDidHide', () => setTeclado(false))
    return () => {
      abre.remove()
      cierra.remove()
    }
  }, [])
  if (teclado) return null
  // En 320 px las cinco pestañas con su etiqueta necesitan casi todo el ancho: el margen baja a 8.
  const margen = width < 360 ? 8 : 16
  return (
    <View style={{ position: 'absolute', left: margen, right: margen, bottom: 24 + inset.bottom }}>
      <TabBar
        items={pestanas.map((m) => ({ id: m.nombre, label: m.titulo, icon: m.pestana, count: m.nombre === 'Alertas' ? pendientes : 0 }))}
        active={state.routes[state.index].name}
        onChange={(nombre) => navigation.navigate(nombre)}
      />
    </View>
  )
}

function Principal() {
  const { usuario } = useSesion()
  const pestanas = pestanasDe(usuario)
  const animar = useAnimaciones()
  // Al cambiar de pestaña el contenido se desliza un poco y aparece (en lugar de cambiar de golpe).
  return (
    <Tab.Navigator
      tabBar={(props) => <BarraInferior {...props} />}
      screenOptions={{ headerShown: false, animation: animar ? 'shift' : 'none' }}
    >
      {pestanas.map(({ nombre, Pantalla }) => (
        <Tab.Screen key={nombre} name={nombre} component={Pantalla} />
      ))}
    </Tab.Navigator>
  )
}

const navegacion = createNavigationContainerRef()

// Sin sesión: Acceso y la solicitud de cuenta. Con sesión: las pestañas y, encima, las pantallas de detalle.
export function AppNavigator() {
  const { usuario } = useSesion()
  const [rutaActual, setRutaActual] = useState(null)
  // Tocar una notificación de alerta (push o del canal en vivo) abre su detalle.
  useEffect(() => {
    if (!usuario) return undefined
    return alTocar((num) => navegacion.isReady() && navegacion.navigate('DetalleAlerta', { num }))
  }, [usuario])
  // La burbuja de Nico se oculta en su propia pantalla: se sigue la ruta activa del navegador.
  useEffect(() => {
    if (!usuario) return undefined
    const actualizar = () => {
      if (navegacion.isReady()) setRutaActual(navegacion.getCurrentRoute()?.name ?? null)
    }
    actualizar()
    return navegacion.addListener('state', actualizar)
  }, [usuario])
  const { c, oscuro } = useTema()
  const base = oscuro ? DarkTheme : DefaultTheme
  const tema = { ...base, colors: { ...base.colors, background: c.background, card: c.surface, text: c.textPrimary, border: c.border, primary: c.accent } }
  const animar = useAnimaciones()
  // Abre el chat de Nico (pestaña dentro de Principal) con la pregunta de alertas o sin pregunta.
  const abrirNico = (pregunta) => {
    if (!navegacion.isReady()) return
    navegacion.navigate('Principal', {
      screen: 'Agente',
      params: pregunta ? { pregunta, resumen: true, ts: Date.now() } : undefined,
    })
  }
  // Los detalles entran desde la derecha y salen hacia ella (también con el gesto o el botón atrás).
  const pilas = (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#121413' },
        animation: animar ? 'slide_from_right' : 'none',
        animationDuration: 280,
      }}
    >
      {usuario ? (
        <>
          <Stack.Screen name="Principal" component={Principal} />
          {apiladasDe(usuario).map(({ nombre, Pantalla }) => (
            <Stack.Screen key={nombre} name={nombre} component={Pantalla} />
          ))}
        </>
      ) : (
        <>
          <Stack.Screen name={acceso.nombre} component={acceso.Pantalla} />
          {publicas.map(({ nombre, Pantalla }) => (
            <Stack.Screen key={nombre} name={nombre} component={Pantalla} />
          ))}
        </>
      )}
    </Stack.Navigator>
  )
  return (
    <>
      {usuario ? (
        <OperadorProvider usuario={usuario}>
          <PrecargaDatos />
          <NavigationContainer ref={navegacion} theme={tema}>
            {pilas}
          </NavigationContainer>
          {/* Fuera del navegador para verse en todas las pantallas; dentro del proveedor para
              compartir el contador de alertas con la barra y la campana. */}
          <BurbujaNico ruta={rutaActual} onAbrir={abrirNico} />
        </OperadorProvider>
      ) : (
        <NavigationContainer ref={navegacion} theme={tema}>
          {pilas}
        </NavigationContainer>
      )}
      {/* Aviso de APK nueva: vive fuera del navegador para verse en cualquier pantalla. Sin sesión
          (acceso) solo sale la obligatoria: una versión vieja puede no lograr ni entrar. */}
      <AvisoActualizacion soloObligatoria={!usuario} />
    </>
  )
}
