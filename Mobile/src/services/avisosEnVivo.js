import * as alertasApi from './alertas'
import * as avisosApi from './avisos'
import { pagina } from '../utils/convertir'

// Estado compartido de la campana para toda la app: avisos del sistema, conteo de no leídos del
// servidor y notificaciones de alerta de la cuenta. Panel y Notificaciones leen lo mismo; marcar
// como leído en una pantalla se refleja en la otra sin volver a pedirlo.
let avisos = []
let conteo = 0
let listaCargada = false
let conteoCargado = false
let notifs = { usuario: null, firma: '', filas: [], cargada: false }
const oyentes = new Set()
const estado = () => ({ avisos, conteo, listaCargada, conteoCargado, notifs })
const avisar = () => oyentes.forEach((f) => f(estado()))

export const avisosActuales = () => avisos
export const conteoActual = () => conteo
export const estadoAvisos = () => estado()

export function escucharAvisos(f) {
  oyentes.add(f)
  return () => oyentes.delete(f)
}

export function cambiarAvisos(nuevos) {
  avisos = nuevos
  avisar()
}

export function cambiarConteo(valor) {
  conteo = Math.max(0, Number(valor) || 0)
  avisar()
}

let pidiendoLista = null
let pidiendoConteo = null
let pidiendoNotifs = null
let ultimaLista = 0
// Cambia al olvidar los avisos: una consulta que salió con la cuenta anterior no los repone.
let generacion = 0

// Lista y conteo juntos: el contador de la campana es el de la API y no depende de los 50 que se
// muestran. Si hay más de 50 sin leer, se pide la lista completa (todos los avisos, no solo tantos
// como sin leer: los leídos más nuevos ocuparían lugares) para que «Sin leer» no oculte ninguno.
export function recargarAvisos() {
  if (pidiendoLista) return pidiendoLista
  // Panel y Notificaciones comparten la lista: no se vuelve a pedir al abrir la segunda si la
  // primera acaba de cargarla. El canal en vivo mantiene al día lo que llega después.
  if (Date.now() - ultimaLista < 5000) return Promise.resolve()
  const deEsta = generacion
  const consulta = Promise.all([avisosApi.lista(), avisosApi.conteo()])
    .then(async ([r, c]) => {
      if (deEsta !== generacion) return
      const total = c?.no_leidos ?? 0
      conteo = Math.max(0, Number(total) || 0)
      avisos = pagina(r)
      listaCargada = true
      conteoCargado = true
      avisar()
      if (total > 50) {
        const completo = await avisosApi.lista({ page_size: Math.min(1000, Math.max(total, r?.count ?? 0)) })
        if (deEsta === generacion) {
          avisos = pagina(completo)
          avisar()
        }
      }
      if (deEsta === generacion) ultimaLista = Date.now()
    })
    .catch(() => {
      // Si falla, la campana no se queda en el esqueleto para siempre: se muestra lo que haya
      // (las alertas siguen llegando por `operador`) y el siguiente intento la completa.
      if (deEsta !== generacion || (listaCargada && conteoCargado)) return
      listaCargada = true
      conteoCargado = true
      avisar()
    })
    .finally(() => {
      if (pidiendoLista === consulta) pidiendoLista = null
    })
  pidiendoLista = consulta
  return consulta
}

export function recargarConteo() {
  if (pidiendoConteo) return pidiendoConteo
  const deEsta = generacion
  const consulta = avisosApi
    .conteo()
    .then((c) => {
      if (deEsta !== generacion) return
      conteoCargado = true
      cambiarConteo(c?.no_leidos ?? 0)
    })
    .catch(() => {})
    .finally(() => {
      if (pidiendoConteo === consulta) pidiendoConteo = null
    })
  pidiendoConteo = consulta
  return consulta
}

// Notificaciones de alerta: el ADMIN no las usa (ve todas las alertas) y no se piden por él.
// Para los demás se guardan una vez por cuenta y conjunto de alertas.
export function cargarNotifs(usuarioNum, organizacion, admin, firma) {
  if (!organizacion || admin) {
    if (notifs.usuario !== (usuarioNum ?? null) || notifs.filas.length || !notifs.cargada) {
      notifs = { usuario: usuarioNum ?? null, firma: '', filas: [], cargada: true }
      avisar()
    }
    return Promise.resolve()
  }
  if (notifs.usuario === usuarioNum && notifs.firma === firma && notifs.cargada) return Promise.resolve()
  if (pidiendoNotifs) return pidiendoNotifs
  const deEsta = generacion
  const consulta = alertasApi
    .notificaciones()
    .then((r) => {
      if (deEsta !== generacion) return
      notifs = { usuario: usuarioNum, firma, filas: pagina(r), cargada: true }
      avisar()
    })
    .catch(() => {
      // Si la consulta falla no se queda en el esqueleto: se muestra lo que haya de las alertas.
      if (deEsta === generacion && notifs.usuario !== usuarioNum) {
        notifs = { usuario: usuarioNum, firma, filas: [], cargada: true }
        avisar()
      }
    })
    .finally(() => {
      if (pidiendoNotifs === consulta) pidiendoNotifs = null
    })
  pidiendoNotifs = consulta
  return consulta
}

// Aviso que llega por el canal en vivo: se agrega arriba y el contador se mueve en el acto. Si
// reemplaza a uno ya cargado no se cuenta dos veces.
export function agregarAviso(aviso) {
  if (!aviso?.num) return
  const previo = avisos.find((v) => v.num === aviso.num)
  const eraSinLeer = Boolean(previo && !previo.leido)
  cambiarAvisos([aviso, ...avisos.filter((v) => v.num !== aviso.num)])
  if (!aviso.leido && !eraSinLeer) cambiarConteo(conteo + 1)
  else if (aviso.leido && eraSinLeer) cambiarConteo(conteo - 1)
}

// Al cerrar la sesión (o cambiar de cuenta) los datos de esa cuenta se olvidan.
export const olvidarAvisos = () => {
  generacion++
  pidiendoLista = null
  pidiendoConteo = null
  pidiendoNotifs = null
  ultimaLista = 0
  avisos = []
  conteo = 0
  listaCargada = false
  conteoCargado = false
  notifs = { usuario: null, firma: '', filas: [], cargada: false }
  avisar()
}
