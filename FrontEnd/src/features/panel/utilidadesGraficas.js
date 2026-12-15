import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

// Cursor compartido por las tres gráficas del Panel: guarda la hora (ms) del intervalo señalado y
// cada gráfica dibuja su intervalo más cercano. Con el dedo, el recuadro se retira 2.5 s después.
export function useCursorPanel() {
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

const numero = (v, d) => Number(v).toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d })

// Resumen del periodo para el subtítulo: promedio ponderado por muestras, mínimo y máximo reales
// (de los mínimos y máximos de cada intervalo). El aire da su pico en vez de mín/máx.
export function resumenSerie(variable, puntos, unidad, decimales = 1) {
  if (!puntos?.length) return 'Sin lecturas en este periodo'
  let suma = 0
  let peso = 0
  let min = Infinity
  let max = -Infinity
  for (const p of puntos) {
    const n = Number(p.muestras) || 1
    suma += Number(p.promedio) * n
    peso += n
    min = Math.min(min, Number(p.minimo ?? p.promedio))
    max = Math.max(max, Number(p.maximo ?? p.promedio))
  }
  const d = variable === 'AIRE' ? 0 : decimales
  const prom = `Prom ${numero(suma / peso, d)} ${unidad}`
  return variable === 'AIRE' ? `${prom} · pico ${numero(max, 0)}` : `${prom} · mín ${numero(min, d)} · máx ${numero(max, d)}`
}
