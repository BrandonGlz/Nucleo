import { useCallback, useEffect, useState } from 'react'
import { busquedaReal } from '../navegacion/busqueda'
import { EVENTO } from '../services/tiempoReal'

const FORZABLES = ['cargando', 'vacio', 'error', 'sinConexion']
// ?estado=cargando|vacio|error|sinConexion fuerza un estado para revisar el diseño.
export const estadoForzado = () => {
  const e = new URLSearchParams(busquedaReal()).get('estado')
  return FORZABLES.includes(e) ? e : null
}

// Carga datos con una función async y expone { estado, datos, error, reintentar, recargar }.
// estado: 'cargando' | 'listo' | 'vacio' | 'error'. `esVacio(datos)` decide cuándo es 'vacio'
// y `cadaMs` vuelve a pedir los datos en segundo plano (lecturas «en vivo»). Con `enVivo`
// también se vuelven a pedir cuando llega un evento del canal en vivo.
export function useDatos(cargar, deps = [], { esVacio, cadaMs, enVivo } = {}) {
  const [res, setRes] = useState({ estado: 'cargando', datos: null, error: null })
  const [vuelta, setVuelta] = useState(0)
  const [silenciosa, setSilenciosa] = useState(false)

  useEffect(() => {
    const forzado = estadoForzado()
    if (forzado === 'cargando') return undefined
    let vivo = true
    let timer
    let pausa
    const traer = (silencioso) => {
      if (!silencioso) setRes((r) => ({ ...r, estado: 'cargando', error: null }))
      cargar()
        .then((datos) => {
          if (!vivo) return
          const vacio = forzado === 'vacio' || (esVacio ? esVacio(datos) : false)
          setRes({ estado: vacio ? 'vacio' : 'listo', datos, error: null })
        })
        .catch((error) => vivo && setRes({ estado: 'error', datos: null, error }))
    }
    if (forzado === 'error') {
      setRes({ estado: 'error', datos: null, error: new Error('Error forzado con ?estado=error') })
    } else {
      traer(silenciosa)
      if (cadaMs) timer = setInterval(() => traer(true), cadaMs)
    }
    // Varios eventos seguidos se juntan en una sola consulta.
    const alEvento = () => {
      clearTimeout(pausa)
      pausa = setTimeout(() => traer(true), 800)
    }
    if (enVivo) window.addEventListener(EVENTO, alEvento)
    return () => {
      vivo = false
      clearInterval(timer)
      clearTimeout(pausa)
      window.removeEventListener(EVENTO, alEvento)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, vuelta])

  const reintentar = useCallback(() => {
    setSilenciosa(false)
    setVuelta((v) => v + 1)
  }, [])
  // Vuelve a pedir los datos sin mostrar el esqueleto: lo actual queda hasta que llegan.
  const recargar = useCallback(() => {
    setSilenciosa(true)
    setVuelta((v) => v + 1)
  }, [])
  // Reemplaza los datos sin volver a pedirlos (después de guardar algo).
  const actualizar = useCallback((fn) => setRes((r) => ({ ...r, datos: fn(r.datos) })), [])
  return { ...res, reintentar, recargar, actualizar }
}
