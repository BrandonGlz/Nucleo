import { useSyncExternalStore } from 'react'
import { siguienteRespuesta } from '../../utils/motivoNico.mjs'

// Estado de la respuesta de Nico para la burbuja, que vive fuera de la pantalla del chat: si Nico
// está respondiendo ('curso') o si la respuesta llegó con el chat fuera de la vista ('lista').
// AgenteScreen lo alimenta (sigue montada al cambiar de pestaña, así que la respuesta llega igual).
// `fallo`: lo que llegó fue un error (el globo dice «Nico no pudo responder»).
let estado = { respuesta: 'ninguna', turno: 0, fallo: false }
let visto = false
const oyentes = new Set()

function cambiar(nuevo) {
  if (nuevo === estado) return
  estado = nuevo
  oyentes.forEach((f) => f())
}

// Nico empezó (true) o terminó (false) de responder; `fallo`: terminó con un error.
export const nicoPensando = (pensando, fallo = false) => cambiar(siguienteRespuesta(estado, { pensando, visto, fallo }))

// El chat entró o salió de la vista: al entrar, la respuesta lista ya se vio.
export function nicoAlaVista(si) {
  visto = si
  if (si && estado.respuesta === 'lista') cambiar({ ...estado, respuesta: 'ninguna' })
}

// Al salir de la sesión (la pantalla del chat se desmonta) no queda nada pendiente.
export function olvidarNico() {
  visto = false
  cambiar({ respuesta: 'ninguna', turno: estado.turno, fallo: false })
}

const suscribir = (f) => {
  oyentes.add(f)
  return () => oyentes.delete(f)
}
export const useEstadoNico = () => useSyncExternalStore(suscribir, () => estado)
