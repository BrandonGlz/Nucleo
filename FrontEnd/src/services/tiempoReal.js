import { WS_PANEL } from '../api'
import { latir } from '../utils/mantenimiento'
import { API_BASE_URL, EVENTO_SESION_CADUCADA } from './api/client'
import { USAR_MOCKS } from './config'

export const EVENTO = 'nucleo:evento'

// Canal en vivo de la API (/ws/panel/): alertas nuevas o resueltas y cambios de estado de los
// dispositivos, ya filtrados por el alcance del usuario. Cada evento se reenvía como
// `nucleo:evento` en window para que cualquier pantalla se actualice. Se reconecta solo.
export function escucharPanel() {
  if (USAR_MOCKS || typeof WebSocket === 'undefined') return () => {}
  const base = API_BASE_URL.replace(/^http/, 'ws').replace(/\/api\/v\d+$/, '')
  let socket = null
  let espera = 1000
  let reintento = null
  let ping = null
  let cerrado = false

  const abrir = () => {
    if (cerrado) return
    // Sin token en la URL: el navegador manda la cookie HttpOnly de la sesión.
    socket = new WebSocket(`${base}${WS_PANEL}`)
    socket.onopen = () => {
      espera = 1000
      ping = setInterval(() => socket.readyState === 1 && socket.send(JSON.stringify({ tipo: 'ping' })), 25000)
    }
    socket.onmessage = (e) => {
      try {
        const evento = JSON.parse(e.data)
        if (evento.tipo !== 'conectado' && evento.tipo !== 'pong') {
          window.dispatchEvent(new CustomEvent(EVENTO, { detail: evento }))
        }
      } catch {
        // Un mensaje que no es JSON se ignora.
      }
    }
    socket.onclose = (e) => {
      clearInterval(ping)
      if (cerrado) return
      // 4401: la sesión ya no existe (logout, baja, bloqueo o cambio de contraseña). Se sale
      // en ese instante por la misma puerta que un 401, sin esperar al siguiente sondeo.
      if (e.code === 4401) {
        window.dispatchEvent(new CustomEvent(EVENTO_SESION_CADUCADA))
        return
      }
      // Un corte inesperado puede ser el inicio de un mantenimiento: se pregunta ya.
      latir()
      reintento = setTimeout(abrir, espera)
      espera = Math.min(espera * 2, 30000)
    }
  }
  abrir()
  return () => {
    cerrado = true
    clearTimeout(reintento)
    clearInterval(ping)
    socket?.close()
  }
}
