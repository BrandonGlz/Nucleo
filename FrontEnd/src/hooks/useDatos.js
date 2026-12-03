import { useCallback, useEffect, useState } from 'react'
import { useSesion } from '../context/SesionContext'
import { busquedaReal } from '../navegacion/busqueda'
import { EVENTO } from '../services/tiempoReal'

const FORZABLES = ['cargando', 'vacio', 'error', 'sinConexion']
// ?estado=cargando|vacio|error|sinConexion fuerza un estado para revisar el diseño.
export const estadoForzado = () => {
  const e = new URLSearchParams(busquedaReal()).get('estado')
  return FORZABLES.includes(e) ? e : null
}

// Lo último que respondió cada consulta, para pintarlo al instante al volver a una pantalla y
// refrescarlo en segundo plano (decisión del usuario, 2026-12-02). Vive en la memoria de la
// pestaña: se borra al cerrar sesión y nunca se comparte entre cuentas (la clave lleva al usuario).
const MAXIMO_ENTRADAS = 40
const cacheDatos = new Map()
// Una consulta igual ya en camino se comparte en lugar de pedirla dos veces.
const enCurso = new Map()
// Al cerrar sesión sube: lo que estaba en camino ya no puede volver a llenar la caché.
let generacion = 0

export function limpiarCacheDatos() {
  generacion++
  cacheDatos.clear()
  enCurso.clear()
}

// Cada llamada pone su `clave` (letras minúsculas, dígitos y guiones, p. ej. 'panel-historial'): así la
// caché no depende del texto de la función, que cambia al minificar. Sin una clave válida no se
// guarda nada (cada visita pide de nuevo).
export const CLAVE_VALIDA = /^[a-z][a-z0-9-]{1,47}$/

const claveDe = (usuario, clave, deps) => {
  let parametros = ''
  try {
    parametros = JSON.stringify(deps)
  } catch {
    parametros = String(deps)
  }
  return `${usuario?.num ?? 'anon'}|${clave}|${parametros}`
}

const guardar = (clave, datos, estado) => {
  if (cacheDatos.size >= MAXIMO_ENTRADAS && !cacheDatos.has(clave)) {
    cacheDatos.delete(cacheDatos.keys().next().value)
  }
  cacheDatos.set(clave, { datos, estado })
}

// Carga datos con una función async y expone { estado, datos, error, reintentar, recargar }.
// `clave` identifica la consulta en la caché (obligatoria, ver CLAVE_VALIDA). estado: 'cargando' | 'listo' | 'vacio' | 'error'. `esVacio(datos)` decide cuándo es 'vacio'
// y `cadaMs` vuelve a pedir los datos en segundo plano (lecturas «en vivo»). Con `enVivo`
// también se vuelven a pedir cuando llega un evento del canal en vivo.
export function useDatos(cargar, deps = [], { clave: nombre, esVacio, cadaMs, enVivo } = {}) {
  const { usuario } = useSesion() ?? {}
  const guardable = CLAVE_VALIDA.test(nombre ?? '')
  if (!guardable && import.meta.env.DEV) {
    console.warn(`useDatos: falta una clave válida (recibió «${nombre}»); esta consulta no se guarda en caché.`)
  }
  const clave = claveDe(usuario, guardable ? nombre : '', deps)
  const forzado = estadoForzado()
  const [res, setRes] = useState(() => {
    const guardado = forzado || !guardable ? null : cacheDatos.get(clave)
    return guardado
      ? { clave, estado: guardado.estado, datos: guardado.datos, error: null }
      : { clave, estado: 'cargando', datos: null, error: null }
  })
  const [vuelta, setVuelta] = useState(0)
  const [silenciosa, setSilenciosa] = useState(false)

  useEffect(() => {
    const forzado = estadoForzado()
    if (forzado === 'cargando') return undefined
    let vivo = true
    let timer
    let pausa
    const miGeneracion = generacion
    const traer = (silencioso) => {
      if (!silencioso) setRes({ clave, estado: 'cargando', datos: null, error: null })
      // La misma consulta en camino se comparte (dos pantallas o un doble montaje).
      let pedido = guardable ? enCurso.get(clave) : null
      if (!pedido) {
        pedido = Promise.resolve().then(cargar)
        if (guardable) {
          enCurso.set(clave, pedido)
          const borrar = () => enCurso.delete(clave)
          pedido.then(borrar, borrar)
        }
      }
      pedido
        .then((datos) => {
          if (!vivo || miGeneracion !== generacion) return
          const vacio = forzado === 'vacio' || (esVacio ? esVacio(datos) : false)
          const estado = vacio ? 'vacio' : 'listo'
          if (guardable) guardar(clave, datos, estado)
          setRes({ clave, estado, datos, error: null })
        })
        .catch((error) => {
          if (!vivo || miGeneracion !== generacion) return
          // Un refresco fallido no deja datos viejos a la vista al volver a la pantalla.
          cacheDatos.delete(clave)
          setRes({ clave, estado: 'error', datos: null, error })
        })
    }
    if (forzado === 'error') {
      setRes({ clave, estado: 'error', datos: null, error: new Error('Error forzado con ?estado=error') })
    } else {
      // Con algo guardado se pinta de inmediato y se refresca sin esqueleto.
      traer(silenciosa || (guardable && Boolean(cacheDatos.get(clave))))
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
  }, [...deps, vuelta, clave, guardable])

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
  const actualizar = useCallback(
    (fn) =>
      setRes((r) => {
        if (r.clave !== clave) return r
        const datos = fn(r.datos)
        const guardado = guardable ? cacheDatos.get(clave) : null
        if (guardado) cacheDatos.set(clave, { ...guardado, datos })
        return { ...r, datos }
      }),
    [clave, guardable],
  )

  // Si los parámetros cambiaron y esa consulta ya estuvo guardada, se muestra al instante.
  const guardado = forzado || !guardable || res.clave === clave ? null : cacheDatos.get(clave)
  const actual = res.clave === clave
    ? res
    : guardado
      ? { clave, estado: guardado.estado, datos: guardado.datos, error: null }
      : { clave, estado: 'cargando', datos: null, error: null }
  return { ...actual, reintentar, recargar, actualizar }
}
