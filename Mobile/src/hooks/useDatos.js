import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { NavigationContext } from '@react-navigation/native'
import { claveCache, esClaveValida } from '../utils/claveDatos.mjs'
import { ESTADO_FORZADO } from '../services/mock/handlers'
import { leerToken, USAR_MOCKS } from '../services/config'
import { alTerminarMantenimiento, mantenimientoActivo } from '../utils/mantenimiento.mjs'

const forzado = USAR_MOCKS && ['cargando', 'error'].includes(ESTADO_FORZADO) ? ESTADO_FORZADO : null

// Últimos datos de cada consulta, en memoria y por sesión: al volver a una pantalla (o a una
// pestaña) se pinta al instante lo que había y se refresca en segundo plano. La clave es la que
// declara cada llamada (`{ clave: CLAVES_DATOS.sesiones }`) y lleva el token, así que al cambiar
// de cuenta nunca se ve el dato de la anterior; borrarCacheDatos() la vacía al cerrar sesión, con
// un 401 o con el cierre 4401 (desde SesionContext). Sin clave válida no se guarda nada.
const CACHE_MAX = 40
const REFRESCO_AL_VOLVER_MS = 30000
const cache = new Map()

export function borrarCacheDatos() {
  cache.clear()
}

function recordar(clave, estado, datos) {
  if (!clave) return
  // Se reinserta para que el orden del Map sea el de uso y el límite saque lo más viejo.
  cache.delete(clave)
  cache.set(clave, { estado, datos })
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
}

function inicial(clave) {
  const guardado = clave ? cache.get(clave) : null
  return guardado
    ? { estado: guardado.estado, datos: guardado.datos, error: null }
    : { estado: 'cargando', datos: null, error: null }
}

// Carga datos con una función async y expone { estado, datos, error, reintentar, refrescar }.
// estado: 'cargando' | 'listo' | 'vacio' | 'error'. `esVacio(datos)` decide cuándo es 'vacio'
// y `cadaMs` vuelve a pedir los datos en segundo plano (lecturas «en vivo») mientras `activo` sea
// true. `refrescar()` los vuelve a pedir sin mostrar la carga (lo usa el canal en vivo).
// `clave` es obligatoria para guardar en caché: una por consulta, de `CLAVES_DATOS`.
// Con EXPO_PUBLIC_MOCK_ESTADO=cargando o =error la pantalla se queda en ese estado.
export function useDatos(cargar, deps = [], { clave, esVacio, cadaMs, activo = true } = {}) {
  const claveGuardada = claveCache(leerToken(), clave, deps)
  const avisado = useRef(false)
  if (process.env.NODE_ENV !== 'production' && !esClaveValida(clave) && !avisado.current) {
    avisado.current = true
    console.warn('useDatos sin clave de caché válida: esta consulta no se guarda. Usa { clave: CLAVES_DATOS.x }.')
  }
  const [res, setRes] = useState(() => inicial(claveGuardada))
  const claveActual = useRef(claveGuardada)
  // Los parámetros cambiaron (otro dispositivo, otro periodo…): se toma lo que haya en la caché
  // de esa consulta antes de pintar, sin pasar por un esqueleto si ya se había cargado.
  if (claveActual.current !== claveGuardada) {
    claveActual.current = claveGuardada
    setRes(inicial(claveGuardada))
  }
  const [vuelta, setVuelta] = useState(0)
  const silencioso = useRef(() => {})
  const ultimo = useRef(0)
  const enCamino = useRef(0)

  useEffect(() => {
    if (forzado === 'cargando') return undefined
    let vivo = true
    const traer = (callado) => {
      ultimo.current = Date.now()
      enCamino.current++
      if (!callado) setRes((r) => ({ ...r, estado: 'cargando', error: null }))
      cargar()
        .then((datos) => {
          if (!vivo) return
          const estado = esVacio?.(datos) ? 'vacio' : 'listo'
          recordar(claveGuardada, estado, datos)
          // Consultas de fondo que traen lo mismo no vuelven a pintar las pantallas.
          setRes((r) => (callado && r.estado === estado && mismo(r.datos, datos) ? r : { estado, datos, error: null }))
        })
        .catch((error) => {
          // Con datos ya en pantalla, un refresco fallido no los borra: se sigue mostrando lo último.
          if (vivo && !callado) setRes({ estado: 'error', datos: null, error })
        })
        .finally(() => {
          enCamino.current--
        })
    }
    if (forzado === 'error') {
      setRes({ estado: 'error', datos: null, error: new Error('Error forzado con EXPO_PUBLIC_MOCK_ESTADO=error') })
    } else {
      // Con algo guardado se pinta de inmediato y se refresca en segundo plano, sin esqueleto.
      traer(Boolean(claveGuardada && cache.get(claveGuardada)))
      // En mantenimiento las peticiones esperan (utils/mantenimiento): no se acumulan más.
      silencioso.current = () => {
        if (!mantenimientoActivo()) traer(true)
      }
    }
    return () => {
      vivo = false
      silencioso.current = () => {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, claveGuardada, vuelta])

  // Al volver a la pantalla se refresca en segundo plano, pero no si se acaba de pedir (evita
  // una consulta idéntica al cambiar de pestaña varias veces seguidas).
  const navegacion = useContext(NavigationContext)
  useEffect(() => {
    if (!navegacion) return undefined
    return navegacion.addListener('focus', () => {
      if (Date.now() - ultimo.current >= REFRESCO_AL_VOLVER_MS) silencioso.current()
    })
  }, [navegacion])

  // Al terminar un mantenimiento se refresca lo que está a la vista; lo demás, al volver a ello. Una
  // consulta que quedó en espera se repite sola y no se pide dos veces.
  useEffect(
    () =>
      alTerminarMantenimiento(() => {
        if (enCamino.current) return
        if (!navegacion || navegacion.isFocused()) silencioso.current()
        else ultimo.current = 0
      }),
    [navegacion],
  )

  // Sondeo aparte de la carga: pausarlo o cambiar su frecuencia no vuelve a mostrar la carga.
  useEffect(() => {
    if (!cadaMs || !activo) return undefined
    const timer = setInterval(() => silencioso.current(), cadaMs)
    return () => clearInterval(timer)
  }, [cadaMs, activo])

  const reintentar = useCallback(() => setVuelta((v) => v + 1), [])
  const refrescar = useCallback(() => silencioso.current(), [])
  return useMemo(() => ({ ...res, reintentar, refrescar }), [res, reintentar, refrescar])
}

function mismo(a, b) {
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}
