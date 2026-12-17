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
// Una consulta igual que ya va en camino se comparte en lugar de pedirla dos veces (p. ej. la
// precarga y la pantalla que se monta justo después).
const enCurso = new Map()
// Cada invalidación sube la versión de la clave: una respuesta en camino de antes ya no llena la
// caché ni pisa el estado de la pantalla.
const versiones = new Map()
// Pantallas montadas: escuchan las invalidaciones para recargar en silencio.
const oyentes = new Set()
// Al cerrar sesión sube: lo que estaba en camino ya no puede volver a llenar la caché.
let generacion = 0

export function borrarCacheDatos() {
  generacion++
  cache.clear()
  enCurso.clear()
  versiones.clear()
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

// La parte `clave` de una entrada de caché (v1|token|clave|deps).
function claveCorta(completa) {
  const a = completa.indexOf('|')
  if (a < 0) return ''
  const b = completa.indexOf('|', a + 1)
  if (b < 0) return ''
  const c = completa.indexOf('|', b + 1)
  return c < 0 ? completa.slice(b + 1) : completa.slice(b + 1, c)
}

const versionDe = (clave) => (clave ? versiones.get(clave) ?? 0 : 0)

function pedirUnaVez(clave, guardable, cargar) {
  let pedido = guardable && clave ? enCurso.get(clave) : null
  if (!pedido) {
    pedido = Promise.resolve().then(cargar)
    if (guardable && clave) {
      enCurso.set(clave, pedido)
      const borrar = () => {
        if (enCurso.get(clave) === pedido) enCurso.delete(clave)
      }
      pedido.then(borrar, borrar)
    }
  }
  return pedido
}

// Llena la caché por adelantado (p. ej. los datos de las pestañas principales al entrar). Nunca
// rechaza: si la petición falla se traga el error. Respeta la generación y la versión: tras cerrar
// sesión o invalidar no guarda nada.
export function precargar(clave, cargar, deps = [], { esVacio } = {}) {
  if (forzado) return Promise.resolve(undefined)
  const guardable = esClaveValida(clave)
  if (process.env.NODE_ENV !== 'production' && !guardable) {
    console.warn(`precargar sin clave de caché válida (recibió «${clave}»): esta consulta no se guarda.`)
  }
  const completa = guardable ? claveCache(leerToken(), clave, deps) : null
  if (guardable && cache.has(completa)) return Promise.resolve(cache.get(completa).datos)
  const miGeneracion = generacion
  const miVersion = versionDe(completa)
  return pedirUnaVez(completa, guardable, cargar)
    .then((datos) => {
      if (miGeneracion !== generacion || (guardable && miVersion !== versionDe(completa))) return undefined
      // Si otro consumidor (un useDatos montado) ya la guardó, se conserva su estado real.
      if (guardable && !cache.has(completa)) {
        const estado = esVacio ? (esVacio(datos) ? 'vacio' : 'listo') : 'listo'
        recordar(completa, estado, datos)
      }
      return datos
    })
    .catch(() => undefined)
}

// Borra las entradas cuya parte `clave` empieza con el prefijo y avisa a los useDatos montados con
// esas claves para que recarguen en silencio. Lo que estaba en camino se descarta.
export function invalidar(prefijo) {
  if (!prefijo) return
  const afectadas = new Set()
  for (const clave of cache.keys()) {
    if (claveCorta(clave).startsWith(prefijo)) afectadas.add(clave)
  }
  for (const clave of enCurso.keys()) {
    if (claveCorta(clave).startsWith(prefijo)) afectadas.add(clave)
  }
  for (const clave of afectadas) {
    cache.delete(clave)
    enCurso.delete(clave)
    versiones.set(clave, versionDe(clave) + 1)
  }
  for (const oyente of [...oyentes]) oyente(prefijo)
}

// Carga datos con una función async y expone { estado, datos, error, reintentar, refrescar }.
// estado: 'cargando' | 'listo' | 'vacio' | 'error'. `esVacio(datos)` decide cuándo es 'vacio'
// y `cadaMs` vuelve a pedir los datos en segundo plano (lecturas «en vivo») mientras `activo` sea
// true. `refrescar()` los vuelve a pedir sin mostrar la carga (lo usa el canal en vivo).
// `clave` es obligatoria para guardar en caché: una por consulta, de `CLAVES_DATOS`.
// Con EXPO_PUBLIC_MOCK_ESTADO=cargando o =error la pantalla se queda en ese estado.
export function useDatos(cargar, deps = [], { clave, esVacio, cadaMs, activo = true } = {}) {
  const claveGuardada = claveCache(leerToken(), clave, deps)
  const guardable = Boolean(claveGuardada)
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
    const miGeneracion = generacion
    const traer = (callado) => {
      ultimo.current = Date.now()
      enCamino.current++
      const miVersion = versionDe(claveGuardada)
      if (!callado) setRes((r) => ({ ...r, estado: 'cargando', error: null }))
      pedirUnaVez(claveGuardada, guardable, cargar)
        .then((datos) => {
          if (!vivo || miGeneracion !== generacion || miVersion !== versionDe(claveGuardada)) return
          const estado = esVacio?.(datos) ? 'vacio' : 'listo'
          recordar(claveGuardada, estado, datos)
          // Consultas de fondo que traen lo mismo no vuelven a pintar las pantallas.
          setRes((r) => (callado && r.estado === estado && mismo(r.datos, datos) ? r : { estado, datos, error: null }))
        })
        .catch((error) => {
          if (!vivo || miGeneracion !== generacion || miVersion !== versionDe(claveGuardada)) return
          // Con datos ya en pantalla, un refresco fallido no los borra: se sigue mostrando lo último.
          if (!callado) setRes({ estado: 'error', datos: null, error })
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
    const alInvalidar = (prefijo) => {
      if (guardable && (clave ?? '').startsWith(prefijo)) silencioso.current()
    }
    if (guardable) oyentes.add(alInvalidar)
    return () => {
      vivo = false
      if (guardable) oyentes.delete(alInvalidar)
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
