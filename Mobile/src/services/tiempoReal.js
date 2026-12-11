import { WS_PANEL } from '../api'
import { API_BASE_URL } from './api/client'
import { USAR_MOCKS, avisarSinSesion, leerToken } from './config'
import { comprobarMantenimiento } from './mantenimiento'
import { alTerminarMantenimiento, mantenimientoActivo } from '../utils/mantenimiento.mjs'

// Canal en vivo de la API (/ws/panel/), como en la web: alertas nuevas, atendidas o descartadas y
// cambios de estado de los dispositivos, ya filtrados por el alcance del usuario. `alEvento` recibe
// cada evento ({tipo, datos}); se reconecta solo y se cierra con la función que devuelve.
export function escucharPanel(alEvento) {
  if (USAR_MOCKS || typeof WebSocket === 'undefined') return () => {}
  const base = API_BASE_URL.replace(/^http/, 'ws').replace(/\/api\/v\d+$/, '')
  let socket = null
  let espera = 1000
  let reintento = null
  let ping = null
  let cerrado = false

  const abrir = () => {
    const token = leerToken()
    // En mantenimiento no se insiste: el canal se abre de nuevo al terminar.
    if (!token || cerrado || mantenimientoActivo()) return
    let conectado = false
    // Se compara contra el token actual al cerrar: un socket viejo no debe sacar a una
    // sesión nueva, y un cierre normal o de red (1006) tampoco.
    const tokenDeSocket = token
    socket = new WebSocket(`${base}${WS_PANEL}?token=${encodeURIComponent(token)}`)
    socket.onopen = () => {
      espera = 1000
      conectado = true
      ping = setInterval(() => socket.readyState === 1 && socket.send(JSON.stringify({ tipo: 'ping' })), 25000)
    }
    socket.onmessage = (e) => {
      try {
        const evento = JSON.parse(e.data)
        if (evento.tipo !== 'conectado' && evento.tipo !== 'pong') alEvento(evento)
      } catch {
        // Un mensaje que no es JSON se ignora.
      }
    }
    socket.onclose = (e) => {
      clearInterval(ping)
      if (cerrado) return
      // 4401: la sesión ya no existe (logout, baja, bloqueo o cambio de contraseña). Se sale
      // al instante por la misma puerta que un 401, pero solo si este socket es de la sesión
      // actual; no se reintenta.
      if (e.code === 4401) {
        if (tokenDeSocket === leerToken()) avisarSinSesion('caducada')
        return
      }
      // Un canal que estaba abierto y se cae puede ser un deploy: se comprueba una vez.
      if (conectado) comprobarMantenimiento()
      reintento = setTimeout(abrir, espera)
      espera = Math.min(espera * 2, 30000)
    }
  }
  const soltar = () => {
    clearTimeout(reintento)
    clearInterval(ping)
    if (socket) socket.onclose = null
    socket?.close()
  }
  const dejarDeEsperar = alTerminarMantenimiento(() => {
    soltar()
    espera = 1000
    abrir()
  })
  abrir()
  return () => {
    cerrado = true
    dejarDeEsperar()
    soltar()
  }
}
