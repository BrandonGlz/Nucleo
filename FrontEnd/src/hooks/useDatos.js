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
const MAXIMO_ENTRADAS = 150
// Una entrada recién precargada se usa tal cual en el primer montaje (sin repetir la petición que
// acaba de hacerse); pasado este margen vuelve el refresco silencioso de siempre.
const VENTANA_PRECARGA_MS = 5000
const FRESCURA_MARCA_MS = 30000
const cacheDatos = new Map()
// Una consulta igual ya en camino se comparte en lugar de pedirla dos veces.
const enCurso = new Map()
// Cada invalidación de una clave sube su versión: una respuesta en camino de antes ya no la llena.
const versiones = new Map()
// useDatos montados: escuchan las invalidaciones para recargar en silencio.
const oyentes = new Set()
// Al cerrar sesión sube: lo que estaba en camino ya no puede volver a llenar la caché.
let generacion = 0

export function limpiarCacheDatos() {
  generacion++
  cacheDatos.clear()
  enCurso.clear()
  versiones.clear()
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

// La parte `clave` de una entrada de caché (usuario|clave|deps).
const claveCorta = (completa) => {
  const inicio = completa.indexOf('|')
  if (inicio < 0) return ''
  const fin = completa.indexOf('|', inicio + 1)
  return fin < 0 ? completa.slice(inicio + 1) : completa.slice(inicio + 1, fin)
}

const versionDe = (clave) => versiones.get(clave) ?? 0

// Cargas con esqueleto en curso (no las silenciosas): useAperturaQuieta no da por asentado un módulo
// mientras quede alguna, aunque todavía no haya un esqueleto a la vista.
const cargasVisibles = new Set()
export const hayCargasVisibles = () => cargasVisibles.size > 0

const guardar = (clave, datos, estado, { precargada = false } = {}) => {
  if (cacheDatos.size >= MAXIMO_ENTRADAS && !cacheDatos.has(clave)) {
    cacheDatos.delete(cacheDatos.keys().next().value)
  }
  const ahora = Date.now()
  cacheDatos.set(clave, {
    datos,
    estado,
    guardadoEn: ahora,
    ...(precargada ? { precargadoEn: ahora } : {}),
  })
}

// Pide una clave; si ya estaba en camino comparte la misma promesa.
const pedirUnaVez = (clave, guardable, cargar) => {
  let pedido = guardable ? enCurso.get(clave) : null
  if (!pedido) {
    pedido = Promise.resolve().then(cargar)
    if (guardable) {
      enCurso.set(clave, pedido)
      const borrar = () => {
        if (enCurso.get(clave) === pedido) enCurso.delete(clave)
      }
      pedido.then(borrar, borrar)
    }
  }
  return pedido
}

// Llena la caché por adelantado (p. ej. al pasar el mouse por el menú). Nunca rechaza: si la
// petición falla se traga el error. Respeta la generación: tras cerrar sesión no guarda nada.
export function precargar(clave, cargar, deps = [], { usuario, esVacio } = {}) {
  const guardable = CLAVE_VALIDA.test(clave ?? '')
  if (!guardable && import.meta.env.DEV) {
    console.warn(`precargar: falta una clave válida (recibió «${clave}»); esta consulta no se guarda en caché.`)
  }
  const completa = claveDe(usuario, guardable ? clave : '', deps)
  if (guardable && cacheDatos.has(completa)) {
    const entrada = cacheDatos.get(completa)
    // Si el dato es reciente, el montaje siguiente puede confiar en él sin repetir la petición.
    if (!entrada.guardadoEn || Date.now() - entrada.guardadoEn <= FRESCURA_MARCA_MS) {
      cacheDatos.set(completa, { ...entrada, precargadoEn: Date.now() })
    }
    return Promise.resolve(entrada.datos)
  }
  const miGeneracion = generacion
  const miVersion = versionDe(completa)
  return pedirUnaVez(completa, guardable, cargar)
    .then((datos) => {
      if (miGeneracion !== generacion || miVersion !== versionDe(completa)) return undefined
      // Si otro consumidor (un useDatos montado) ya la guardó, se conserva su estado real.
      if (guardable && !cacheDatos.has(completa)) {
        const vacio = esVacio ? esVacio(datos) : false
        guardar(completa, datos, vacio ? 'vacio' : 'listo', { precargada: true })
      }
      return datos
    })
    .catch(() => undefined)
}

// Borra las entradas cuya parte `clave` empieza con el prefijo y avisa a los useDatos montados
// con esas claves para que recarguen en silencio. Lo que estaba en camino se descarta.
export function invalidar(prefijo) {
  if (!prefijo) return
  const afectadas = new Set()
  for (const clave of cacheDatos.keys()) {
    if (claveCorta(clave).startsWith(prefijo)) afectadas.add(clave)
  }
  for (const clave of enCurso.keys()) {
    if (claveCorta(clave).startsWith(prefijo)) afectadas.add(clave)
  }
  for (const clave of afectadas) {
    cacheDatos.delete(clave)
    enCurso.delete(clave)
    versiones.set(clave, versionDe(clave) + 1)
  }
  for (const oyente of [...oyentes]) oyente(prefijo)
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
    const propias = new Set()
    const traer = (silencioso) => {
      const marca = {}
      if (!silencioso) {
        setRes({ clave, estado: 'cargando', datos: null, error: null })
        cargasVisibles.add(marca)
        propias.add(marca)
      }
      const terminar = () => {
        cargasVisibles.delete(marca)
        propias.delete(marca)
      }
      // La misma consulta en camino se comparte (dos pantallas o un doble montaje).
      const miVersion = versionDe(clave)
      const pedido = pedirUnaVez(clave, guardable, cargar)
      pedido
        .then((datos) => {
          terminar()
          if (!vivo || miGeneracion !== generacion || miVersion !== versionDe(clave)) return
          const vacio = forzado === 'vacio' || (esVacio ? esVacio(datos) : false)
          const estado = vacio ? 'vacio' : 'listo'
          if (guardable) guardar(clave, datos, estado)
          setRes({ clave, estado, datos, error: null })
        })
        .catch((error) => {
          terminar()
          if (!vivo || miGeneracion !== generacion || miVersion !== versionDe(clave)) return
          // Un refresco fallido no deja datos viejos a la vista al volver a la pantalla.
          cacheDatos.delete(clave)
          setRes({ clave, estado: 'error', datos: null, error })
        })
    }
    if (forzado === 'error') {
      setRes({ clave, estado: 'error', datos: null, error: new Error('Error forzado con ?estado=error') })
    } else {
      const guardado = guardable ? cacheDatos.get(clave) : null
      const recien = !forzado && !silenciosa &&
        Boolean(guardado?.precargadoEn) && Date.now() - guardado.precargadoEn <= VENTANA_PRECARGA_MS
      // Recién precargada (p. ej. al pasar el mouse por el menú): se usa tal cual, sin repetir la
      // petición; al volver más tarde, o si se recarga a mano, se refresca en silencio como siempre.
      if (!recien) {
        traer(silenciosa || Boolean(guardado))
      } else if (res.clave !== clave || res.estado !== guardado.estado || res.datos !== guardado.datos) {
        // La caché se llenó entre el primer render y el efecto: se pinta sin pedir otra vez.
        setRes({ clave, estado: guardado.estado, datos: guardado.datos, error: null })
      }
      if (cadaMs) timer = setInterval(() => traer(true), cadaMs)
    }
    // Varios eventos seguidos se juntan en una sola consulta.
    const alEvento = () => {
      clearTimeout(pausa)
      pausa = setTimeout(() => traer(true), 800)
    }
    if (enVivo) window.addEventListener(EVENTO, alEvento)
    const alInvalidar = (prefijo) => {
      if (guardable && (nombre ?? '').startsWith(prefijo)) traer(true)
    }
    if (guardable) oyentes.add(alInvalidar)
    return () => {
      vivo = false
      for (const marca of propias) cargasVisibles.delete(marca)
      clearInterval(timer)
      clearTimeout(pausa)
      if (enVivo) window.removeEventListener(EVENTO, alEvento)
      if (guardable) oyentes.delete(alInvalidar)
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
