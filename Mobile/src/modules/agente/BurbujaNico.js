import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Image, Keyboard, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAnimaciones } from '../../context/PreferenciasContext'
import { useSesion } from '../../context/SesionContext'
import { useTema } from '../../context/TemaContext'
import { pendientesDe, useOperador } from '../../hooks/useOperador'
import { puedeUsarAgente } from '../../utils/convertir'
import { T } from '../../components/ui'

// Pregunta con la que se abre Nico al tocar la burbuja cuando hay alertas pendientes. Es la misma
// que usa la web (Extra de la Etapa 29).
export const PREGUNTA_ALERTAS = 'Resume mis alertas pendientes'

// Nombres de las pestañas de la barra inferior (modules/index.js). Aquí van fijos para no importar
// el registro de pantallas, que a su vez importa Pantalla (y Pantalla importa este archivo).
const PESTANAS = ['Inicio', 'Alertas', 'Historico', 'Agente', 'Perfil']
const DIAMETRO = 48
const AIRE = 12
// Distancia del borde inferior a la burbuja: sobre la barra flotante (24 de margen + 68 de alto +
// 12 de aire) en las pestañas; 12 px sobre la zona segura en los detalles, que no tienen barra.
const sobreBarra = 24 + 68 + AIRE
const baseBurbuja = (enPestana, insetInferior) => (enPestana ? sobreBarra : AIRE) + insetInferior

// Misma regla que la burbuja (sin la ruta): con organización y acceso a Nico. `Pantalla` la usa para
// dejar espacio al final solo a quien la ve.
export function useBurbujaVisible() {
  const { usuario } = useSesion()
  return Boolean(usuario?.organizacion && puedeUsarAgente(usuario))
}

// Espacio que debe quedar libre al final del contenido para que el último elemento se vea completo
// sobre la burbuja: su distancia al borde, su diámetro y 12 px de aire.
export function espacioBurbuja(enPestana, insetInferior) {
  return baseBurbuja(enPestana, insetInferior) + DIAMETRO + AIRE
}

// Burbuja flotante con la cara de Nico, siempre a la mano como el botón de Meta AI en WhatsApp.
// Va por encima de la barra inferior en las pestañas y a 12 px de la zona segura en los detalles;
// se oculta en la propia pantalla de Nico, con el teclado abierto (igual que la barra) y sin
// sesión. Al tocarla abre el chat; con alertas pendientes envía la pregunta para que Nico las resuma.
// Misma presencia que la de la web (FrontEnd/src/components/BurbujaNico.jsx): borde de 1 px,
// fondo elevado, contador de peso 700 con «99+» y un anillo que se expande al llegar una alerta.
export function BurbujaNico({ ruta, onAbrir }) {
  const { c } = useTema()
  const permitida = useBurbujaVisible()
  const { datos, estado } = useOperador()
  const inset = useSafeAreaInsets()
  const animar = useAnimaciones()
  const pendientes = pendientesDe(datos).length
  const [teclado, setTeclado] = useState(false)
  const visible = permitida && ruta !== 'Agente'
  // En reposo el anillo está en 1 (opacidad 0, invisible); solo baja a 0 y vuelve a subir al pulsar.
  const [anillo] = useState(() => new Animated.Value(1))
  const antes = useRef(null)

  useEffect(() => {
    const abre = Keyboard.addListener('keyboardDidShow', () => setTeclado(true))
    const cierra = Keyboard.addListener('keyboardDidHide', () => setTeclado(false))
    return () => {
      abre.remove()
      cierra.remove()
    }
  }, [])

  // Un anillo que se expande solo cuando llega una alerta nueva (1,6 s, una vez), no al abrir la
  // pantalla; con «Reducir animaciones» no se mueve. La primera carga se toma como base.
  useEffect(() => {
    if (estado !== 'listo') return
    if (antes.current === null) {
      antes.current = pendientes
      return
    }
    const subio = pendientes > antes.current
    antes.current = pendientes
    if (!subio || !animar || !visible) return
    anillo.setValue(0)
    Animated.timing(anillo, { toValue: 1, duration: 1600, easing: Easing.bezier(0.2, 0, 0, 1), useNativeDriver: true }).start()
  }, [pendientes, estado, animar, visible, anillo])

  if (!visible || teclado) return null
  const etiqueta = pendientes
    ? `Nico AI, ${pendientes} ${pendientes === 1 ? 'alerta pendiente' : 'alertas pendientes'}`
    : 'Nico AI'

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        s.capa,
        { right: 16, bottom: baseBurbuja(PESTANAS.includes(ruta), inset.bottom) },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={etiqueta}
        accessibilityHint={pendientes ? 'Abre a Nico y resume tus alertas pendientes.' : 'Abre el chat de Nico AI.'}
        onPress={() => onAbrir(pendientes ? PREGUNTA_ALERTAS : null)}
        hitSlop={8}
        style={({ pressed }) => [s.toque, pressed && { opacity: 0.82 }]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            s.anillo,
            {
              borderColor: c.accent,
              opacity: anillo.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
              transform: [{ scale: anillo.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }],
            },
          ]}
        />
        <View style={[s.burbuja, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
          <Image
            source={require('../../../assets/nico-cara.png')}
            style={s.cara}
            resizeMode="cover"
            accessible={false}
            accessibilityIgnoresInvertColors
          />
        </View>
        {pendientes > 0 && (
          <View style={[s.contador, { backgroundColor: c.danger, borderColor: c.surfaceElevated }]}>
            <T size={11} peso={700} color={c.dangerContrast}>
              {pendientes > 99 ? '99+' : pendientes}
            </T>
          </View>
        )}
      </Pressable>
    </Animated.View>
  )
}

const s = StyleSheet.create({
  capa: { position: 'absolute', zIndex: 20, elevation: 20 },
  toque: {
    width: 48,
    height: 48,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  burbuja: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  anillo: { position: 'absolute', top: -2, left: -2, right: -2, bottom: -2, borderWidth: 2, borderRadius: 26 },
  cara: { width: '100%', height: '100%', borderRadius: 24 },
  contador: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
