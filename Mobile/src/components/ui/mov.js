import { useEffect, useState } from 'react'
import { Animated, Easing } from 'react-native'
import { useAnimaciones } from '../../context/PreferenciasContext'
import { mov } from '../../theme'

// Tokens de movimiento (los mismos de la web: --mov-*, --ease-*). Solo se animan transform y opacity
// con el driver nativo; los colores pasan de uno a otro en `rapido`.
//  rapido: color, presionado y salida de menús · base: pastilla de pestañas y salidas de hoja
//  lento: entrada de hojas y avisos · entrada: lo que aparece (frena) · salida: lo que se va (acelera)
export const MOV = {
  ...mov,
  entrada: Easing.bezier(0.16, 1, 0.3, 1),
  salida: Easing.bezier(0.4, 0, 1, 1),
  // Curva estándar para lo que se mueve sin entrar ni salir (pastilla, interruptor).
  curva: Easing.bezier(0.2, 0, 0, 1),
}

// Valor animado que sigue a `destino`; sin animaciones salta directo.
export function useSigue(destino, duracion = MOV.base, nativo = false) {
  const animar = useAnimaciones()
  const [v] = useState(() => new Animated.Value(destino))
  useEffect(() => {
    if (!animar) {
      v.setValue(destino)
      return
    }
    Animated.timing(v, { toValue: destino, duration: duracion, easing: MOV.curva, useNativeDriver: nativo }).start()
  }, [destino, animar, duracion, nativo, v])
  return v
}

// Presionado: el control se encoge a `escala` (0,97 en botones) en `rapido`. Devuelve los manejadores
// para el Pressable y el estilo animado para `Animated.createAnimatedComponent(Pressable)`.
export function usePresion(escala = 0.97) {
  const animar = useAnimaciones()
  const [p] = useState(() => new Animated.Value(1))
  const ir = (a) => {
    if (!animar) {
      p.setValue(1)
      return
    }
    Animated.timing(p, { toValue: a, duration: MOV.rapido, easing: MOV.curva, useNativeDriver: true }).start()
  }
  return {
    manejadores: { onPressIn: () => ir(escala), onPressOut: () => ir(1) },
    estilo: { transform: [{ scale: p }] },
  }
}

// Reloj compartido del brillo de los esqueletos: un solo bucle para todos los que hay en pantalla
// (arranca con el primero y se detiene con el último). Sin animaciones no corre.
// Cada arranque crea un Animated.Value NUEVO: al desmontarse el último esqueleto, el driver nativo
// borra su nodo; reutilizar el valor viejo (setValue/loop sobre un nodo que ya no existe) cierra la
// app en Android («Animated node with tag … does not exist»). En web no hay driver nativo y no se ve.
let reloj = null
let bucle = null
let usos = 0
function tomarReloj() {
  usos += 1
  if (usos === 1 || !reloj) {
    reloj = new Animated.Value(0)
    bucle = Animated.loop(Animated.timing(reloj, { toValue: 1, duration: 1800, easing: Easing.linear, useNativeDriver: true }))
    bucle.start()
  }
  return reloj
}
function soltarReloj() {
  usos -= 1
  if (usos <= 0) {
    usos = 0
    bucle?.stop()
    bucle = null
    reloj = null
  }
}
export function useRelojBrillo() {
  const animar = useAnimaciones()
  const [valor, setValor] = useState(null)
  useEffect(() => {
    if (!animar) return undefined
    // Se suscribe a un sistema externo (el bucle nativo compartido): aquí sí va el setState.
    setValor(tomarReloj()) // eslint-disable-line react/set-state-in-effect
    return () => {
      setValor(null)
      soltarReloj()
    }
  }, [animar])
  // El valor es el mismo para todos los montados a la vez; si no se anima, null (sin brillo).
  return animar ? valor : null
}
