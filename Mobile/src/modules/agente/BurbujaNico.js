import { useEffect, useState, useSyncExternalStore } from 'react'
import { AccessibilityInfo, Animated, Easing, Image, Keyboard, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAnimaciones } from '../../context/PreferenciasContext'
import { useSesion } from '../../context/SesionContext'
import { useTema } from '../../context/TemaContext'
import { pendientesDe, useOperador } from '../../hooks/useOperador'
import * as avisosApi from '../../services/avisos'
import { avisosActuales, cambiarAvisos, cambiarConteo, conteoActual, escucharAvisos, recargarConteo } from '../../services/avisosEnVivo'
import { puedeUsarAgente, VARIABLE } from '../../utils/convertir'
import { etiquetaBurbuja, motivoNico } from '../../utils/motivoNico.mjs'
import { T } from '../../components/ui'
import { useEstadoNico } from './estadoNico'

// Pregunta con la que se abre Nico al tocar la burbuja por alertas pendientes. Es la misma que usa
// la web (Extra de la Etapa 29).
export const PREGUNTA_ALERTAS = 'Resume mis alertas pendientes'

// Nombres de las pestañas de la barra inferior (modules/index.js). Aquí van fijos para no importar
// el registro de pantallas, que a su vez importa Pantalla (y Pantalla importa este archivo).
const PESTANAS = ['Inicio', 'Alertas', 'Historico', 'Agente', 'Perfil']
const DIAMETRO = 48
const AIRE = 12
// Segundos que el globo queda a la vista antes de ocultarse solo.
const GLOBO_MS = 6000
// Distancia del borde inferior a la burbuja: sobre la barra flotante (24 de margen + 68 de alto +
// 12 de aire) en las pestañas; 12 px sobre la zona segura en los detalles, que no tienen barra.
const sobreBarra = 24 + 68 + AIRE
const baseBurbuja = (enPestana, insetInferior) => (enPestana ? sobreBarra : AIRE) + insetInferior
const nombreVariable = (v) => VARIABLE[v]?.etiqueta ?? v

const suscribirAvisos = (f) => escucharAvisos(() => f())

// Por qué se muestra la burbuja: respuesta de Nico lista (o error: «Nico no pudo responder») o en curso, aviso de Nico sin leer o
// alertas pendientes (utils/motivoNico.mjs). Sin motivo, `motivo` es null y la burbuja no sale.
// `Pantalla` lo usa fuera del proveedor de datos (acceso): ahí no hay motivo.
export function useMotivoNico() {
  const { usuario } = useSesion()
  const datos = useOperador()?.datos
  const avisos = useSyncExternalStore(suscribirAvisos, avisosActuales)
  const { respuesta, turno, fallo } = useEstadoNico()
  const permitida = Boolean(usuario?.organizacion && puedeUsarAgente(usuario))
  const alertas = pendientesDe(datos)
  const avisosNico = avisos.filter((v) => v.tipo === 'NICO' && !v.leido)
  const motivo = permitida ? motivoNico({ respuesta, turno, fallo, avisosNico, alertas, nombreVariable }) : null
  return { motivo, pendientes: alertas.length, avisosNico }
}

// La burbuja está a la vista (con motivo). `Pantalla` la usa para dejar espacio al final solo
// mientras se ve.
export function useBurbujaVisible() {
  return Boolean(useMotivoNico().motivo)
}

// Espacio que debe quedar libre al final del contenido para que el último elemento se vea completo
// sobre la burbuja: su distancia al borde, su diámetro y 12 px de aire.
export function espacioBurbuja(enPestana, insetInferior) {
  return baseBurbuja(enPestana, insetInferior) + DIAMETRO + AIRE
}

// Los avisos de Nico que se abren desde la burbuja se dan por leídos (igual que en la campana).
function marcarNicoLeidos(nums) {
  if (!nums.length) return
  cambiarAvisos(avisosActuales().map((v) => (nums.includes(v.num) ? { ...v, leido: true } : v)))
  cambiarConteo(conteoActual() - nums.length)
  avisosApi.marcarLeidos(nums).then(recargarConteo).catch(recargarConteo)
}

// Burbuja flotante con la cara de Nico. Solo aparece con motivo: respuesta lista > respuesta en
// curso > aviso de Nico sin leer > alertas pendientes. Al aparecer por un motivo nuevo muestra un
// globo corto con él, que se oculta solo a los 6 s o al tocarlo. Tocar la burbuja o el globo abre
// el chat: la respuesta pendiente, el aviso o el resumen de alertas. Va sobre la barra inferior en
// las pestañas y a 12 px de la zona segura en los detalles; se oculta en la pantalla de Nico, con
// el teclado abierto y sin sesión. Entra y sale con una escala corta (sin ella con «Reducir
// animaciones»). Misma regla y textos que la web (FrontEnd/src/components/BurbujaNico.jsx).
export function BurbujaNico({ ruta, onAbrir }) {
  const { c } = useTema()
  const { motivo, pendientes, avisosNico } = useMotivoNico()
  const inset = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const animar = useAnimaciones()
  const [teclado, setTeclado] = useState(false)
  const visible = Boolean(motivo) && ruta !== 'Agente' && !teclado
  // El último motivo con el que se dibujó: durante la salida se sigue mostrando el mismo.
  const [actual, setActual] = useState(motivo)
  if (motivo && (motivo.clave !== actual?.clave || motivo.texto !== actual?.texto)) setActual(motivo)
  // Montada mientras se ve y durante su animación de salida (sin animaciones, se quita al momento).
  const [montada, setMontada] = useState(visible)
  if (visible && !montada) setMontada(true)
  if (!visible && montada && !animar) setMontada(false)
  const [p] = useState(() => new Animated.Value(0))
  // Globo: el motivo que anuncia; `anunciadas` guarda las claves que ya tuvieron globo.
  const [globo, setGlobo] = useState(null)
  const [anunciadas, setAnunciadas] = useState(() => new Set())
  const [pg] = useState(() => new Animated.Value(0))

  useEffect(() => {
    const abre = Keyboard.addListener('keyboardDidShow', () => setTeclado(true))
    const cierra = Keyboard.addListener('keyboardDidHide', () => setTeclado(false))
    return () => {
      abre.remove()
      cierra.remove()
    }
  }, [])

  // Entrada y salida: escala y opacidad (200 ms); al terminar de salir se desmonta.
  useEffect(() => {
    if (!montada) return undefined
    if (!animar) {
      p.setValue(1)
      return undefined
    }
    const anim = Animated.timing(p, { toValue: visible ? 1 : 0, duration: 200, easing: Easing.bezier(0.2, 0, 0, 1), useNativeDriver: true })
    anim.start(({ finished }) => finished && !visible && setMontada(false))
    return () => anim.stop()
  }, [visible, montada, animar, p])

  // Un motivo nuevo (que no había tenido globo) lo muestra mientras la burbuja se ve. Si cambia el
  // motivo o la burbuja se oculta, el globo deja de dibujarse.
  // El globo solo sale en las pestañas: en los detalles suele haber botones de acción (Atender,
  // Descartar) y no debe quedar encima. Queda sin anunciar y sale al volver a una pestaña.
  const clave = visible && PESTANAS.includes(ruta) ? motivo?.clave : null
  if (clave && !anunciadas.has(clave)) {
    setAnunciadas(new Set(anunciadas).add(clave))
    setGlobo({ clave, texto: motivo.texto })
  }
  const globoVivo = globo && globo.clave === clave ? globo : null

  // El globo entra, se queda 6 s y sale. En iPhone se anuncia aparte (Android usa la región viva).
  useEffect(() => {
    if (!globoVivo) return undefined
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(globoVivo.texto)
    const curva = Easing.bezier(0.2, 0, 0, 1)
    if (animar) Animated.timing(pg, { toValue: 1, duration: 200, easing: curva, useNativeDriver: true }).start()
    else pg.setValue(1)
    const t = setTimeout(() => {
      if (!animar) return setGlobo(null)
      Animated.timing(pg, { toValue: 0, duration: 200, easing: curva, useNativeDriver: true }).start(() => setGlobo(null))
    }, GLOBO_MS)
    return () => {
      clearTimeout(t)
      pg.setValue(0)
    }
  }, [globoVivo, animar, pg])

  if (!montada) return null
  const abrir = () => {
    setGlobo(null)
    if (actual?.tipo === 'nico') marcarNicoLeidos(avisosNico.map((v) => v.num))
    onAbrir(actual?.tipo === 'alertas' ? PREGUNTA_ALERTAS : null)
  }
  const etiqueta = etiquetaBurbuja(actual, pendientes)
  const pista =
    actual?.tipo === 'alertas'
      ? 'Abre a Nico y resume tus alertas pendientes.'
      : actual?.tipo === 'nico'
        ? 'Abre el chat de Nico AI y marca su aviso como leído.'
        : 'Abre el chat de Nico AI con su respuesta.'
  // La capa ocupa el ancho (16 px por lado) para que el globo quede dentro de ella: en Android un
  // toque fuera de los límites del padre no llega. Lo vacío deja pasar los toques (box-none).
  const anchoGlobo = Math.max(140, width - 16 - DIAMETRO - 10 - 16)

  return (
    <View pointerEvents="box-none" style={[s.capa, { bottom: baseBurbuja(PESTANAS.includes(ruta), inset.bottom) }]}>
      {globoVivo && (
        <Animated.View
          style={[
            s.globoCapa,
            { maxWidth: anchoGlobo },
            { opacity: pg, transform: [{ translateX: pg.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${globoVivo.texto}. Abrir Nico AI`}
            accessibilityLiveRegion="polite"
            onPress={abrir}
            hitSlop={6}
            style={({ pressed }) => [s.globo, { backgroundColor: c.surfaceElevated, borderColor: c.border }, pressed && { opacity: 0.82 }]}
          >
            <T peso={600} size={13} lh={18} numberOfLines={2}>
              {globoVivo.texto}
            </T>
          </Pressable>
        </Animated.View>
      )}
      <Animated.View
        pointerEvents={visible ? 'auto' : 'none'}
        style={{ opacity: p, transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={etiqueta}
          accessibilityHint={pista}
          onPress={abrir}
          hitSlop={8}
          style={({ pressed }) => [s.toque, pressed && { opacity: 0.82 }]}
        >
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
    </View>
  )
}

const s = StyleSheet.create({
  capa: { position: 'absolute', left: 16, right: 16, height: DIAMETRO, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', zIndex: 20, elevation: 20 },
  globoCapa: { flexShrink: 1, marginRight: 10 },
  globo: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderBottomRightRadius: 6,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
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
