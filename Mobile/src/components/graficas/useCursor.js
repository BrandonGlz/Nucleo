import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

// Cursor compartido por las gráficas de una pantalla: guarda la hora (ms) del intervalo señalado y
// cada gráfica dibuja su intervalo más cercano. Con el dedo, el recuadro se retira 2.5 s después.
export function useCursor() {
  const [t, setT] = useState(null)
  const reloj = useRef(null)
  useEffect(() => () => clearTimeout(reloj.current), [])
  const poner = useCallback((v) => {
    clearTimeout(reloj.current)
    setT(v)
  }, [])
  const soltar = useCallback(() => {
    clearTimeout(reloj.current)
    reloj.current = setTimeout(() => setT(null), 2500)
  }, [])
  const quitar = useCallback(() => {
    clearTimeout(reloj.current)
    setT(null)
  }, [])
  return useMemo(() => ({ t, poner, soltar, quitar }), [t, poner, soltar, quitar])
}
