import { useCallback, useEffect, useRef, useState } from 'react'

// Salida del lienzo: antes de cambiar de tablero o de página el lienzo se atenúa un instante y luego
// entra el nuevo (las tarjetas entran escalonadas por su clave de escena). Con «reducir movimiento»
// el cambio es inmediato. `cambiar(aplicar)` espera la salida y ejecuta `aplicar`.
const SALIDA_MS = 140
const reducido = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function useEscena() {
  const [saliendo, setSaliendo] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const cambiar = useCallback((aplicar) => {
    clearTimeout(timer.current)
    if (reducido()) {
      aplicar()
      return
    }
    setSaliendo(true)
    timer.current = setTimeout(() => {
      aplicar()
      setSaliendo(false)
    }, SALIDA_MS)
  }, [])
  return { saliendo, cambiar }
}
