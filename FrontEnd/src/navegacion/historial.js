import { UNSAFE_createBrowserHistory, createPath, parsePath } from 'react-router-dom'
import { alCambiarNombres, nombreDe } from './nombres'

// Historial del navegador con direcciones limpias: la barra muestra el módulo y, si la pantalla es de
// un dispositivo o un tablero, su nombre legible (/dispositivos/nucleo-a-01, /analitica/operacion).
// Nunca números internos, filtros, periodos ni tokens. La ruta completa (/dispositivos/12,
// /analitica?tablero=6&periodo=30d) se guarda en `history.state.masked` (máscara de React Router):
// las páginas siguen leyendo useParams/useSearchParams y recargar o «Atrás» la recuperan. Un enlace
// de fuera (correo, aviso) entra con su URL y al cargar se reescribe. Las direcciones con nombre se
// pueden compartir: ResolverEnlace las traduce a la ruta interna.

// Módulos cuyas direcciones llevan el nombre de un objeto, y de dónde sale su número.
const CON_NOMBRE = {
  dispositivos: { tipo: 'dispositivos', num: (segs) => (/^\d+$/.test(segs[1] || '') ? segs[1] : null) },
  umbrales: { tipo: 'dispositivos', num: (segs, q) => q.get('dispositivo') },
  mediciones: { tipo: 'dispositivos', num: (segs, q) => q.get('dispositivo') },
  analitica: { tipo: 'tableros', num: (segs, q) => q.get('tablero') },
}

const aRuta = (to) => (typeof to === 'string' ? parsePath(to) : to)

// Dirección visible de una ruta real. `pedir` = false no busca nombres (antes de iniciar sesión).
export function direccionVisible({ pathname = '/', search = '' }, { pedir = true } = {}) {
  const segs = pathname.split('/').filter(Boolean)
  if (!segs.length) return '/'
  const modulo = `/${segs[0]}`
  const regla = CON_NOMBRE[segs[0]]
  if (!regla) return modulo
  // Ya trae un nombre legible (enlace compartido): se deja tal cual.
  if (segs[1] && !/^\d+$/.test(segs[1])) return `${modulo}/${segs[1]}`
  const num = regla.num(segs, new URLSearchParams(search))
  const nombre = num && pedir ? nombreDe(regla.tipo, num) : null
  return nombre ? `${modulo}/${nombre}` : modulo
}

function conMascara(ruta, opciones) {
  const { pathname = '/', search = '', hash = '' } = ruta
  const visible = direccionVisible(ruta, opciones)
  if (visible === pathname && !search && !hash) return undefined
  return { pathname: visible, search: '', hash: '' }
}

function enmascararEntrada() {
  const estado = window.history.state || {}
  if (estado.masked) return
  const { pathname, search, hash } = window.location
  const mascara = conMascara({ pathname, search, hash }, { pedir: false })
  if (!mascara) return
  window.history.replaceState({ ...estado, masked: { pathname, search, hash } }, '', createPath(mascara))
}

// Cuando llegan los nombres, la entrada actual cambia su dirección visible (sin navegar). El marco
// (con sesión) también la llama al cambiar de ruta, para la entrada que llegó de fuera.
export function actualizarVisible() {
  const estado = window.history.state
  if (!estado?.masked) return
  const visible = direccionVisible(estado.masked)
  if (visible !== window.location.pathname) window.history.replaceState(estado, '', visible)
}

export function crearHistorial() {
  enmascararEntrada()
  alCambiarNombres(actualizarVisible)
  const base = UNSAFE_createBrowserHistory({ v5Compat: true })
  const ubicacion = (to, state) => {
    const ruta = aRuta(to)
    const real = {
      pathname: ruta.pathname ?? base.location.pathname,
      search: ruta.search ?? '',
      hash: ruta.hash ?? '',
    }
    return {
      ...real,
      state: state ?? null,
      key: Math.random().toString(36).slice(2, 10),
      mask: conMascara(real),
    }
  }
  return {
    get action() {
      return base.action
    },
    get location() {
      return base.location
    },
    listen: (fn) => base.listen(fn),
    // Los <a href> muestran la misma dirección limpia; abrirlos en otra pestaña funciona igual.
    createHref: (to) => direccionVisible(aRuta(to)),
    createURL: (to) => base.createURL(to),
    encodeLocation: (to) => base.encodeLocation(to),
    push: (to, state) => base.push(ubicacion(to, state), state),
    replace: (to, state) => base.replace(ubicacion(to, state), state),
    go: (n) => base.go(n),
  }
}
