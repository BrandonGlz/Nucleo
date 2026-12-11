import { useEffect } from 'react'
import { desdeUltimoLatido, latir } from '../utils/mantenimiento'

const SONDEO_MS = 15_000
const CONECTADO_MS = 59_000

// Un solo temporizador para /latido (lo contesta Caddy con 204, sin pasar por Django):
// - con la pestaña visible, cada 15 s y al volver a ella, para notar que el sitio entró en mantenimiento;
// - con la pestaña oculta, cada minuto y solo con sesión: la bitácora de Caddy cuenta así cuántas
//   personas hay conectadas.
export function useLatido(conSesion) {
  useEffect(() => {
    const visible = () => document.visibilityState === 'visible'
    const revisar = () => {
      if (visible() || (conSesion && desdeUltimoLatido() >= CONECTADO_MS)) latir()
    }
    const alCambiar = () => visible() && latir()
    revisar()
    const id = setInterval(revisar, SONDEO_MS)
    document.addEventListener('visibilitychange', alCambiar)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', alCambiar)
    }
  }, [conSesion])
}
