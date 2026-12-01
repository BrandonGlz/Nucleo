import { AGENTE, AGENTE_CALIFICAR, AGENTE_ESTADO, AGENTE_SUGERENCIAS, NICO_CALIFICAR, NICO_CHAT, NICO_CHAT_SUGERENCIAS, NICO_ESTADO } from '../api'
import { pedir } from './config'
import * as mock from './mock/handlers'

// Constante local (no importada de config): así el build la resuelve al podar y no incluye
// services/mock cuando VITE_USE_MOCKS no es true.
const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

// La web usa el agente de su organización; la consola de Nico AI (nicoai.bynucleo.com) el de
// cualquier dispositivo. `usarConsola()` cambia las rutas para toda la página.
let rutas = { preguntar: AGENTE, calificar: AGENTE_CALIFICAR, estado: AGENTE_ESTADO, sugerencias: AGENTE_SUGERENCIAS }
export function usarConsola() {
  rutas = { preguntar: NICO_CHAT, calificar: NICO_CALIFICAR, estado: NICO_ESTADO, sugerencias: NICO_CHAT_SUGERENCIAS }
}

// Hay un agente por dispositivo: la pregunta va al del dispositivo elegido.
// `anterior`: la pregunta previa de la conversación, para seguimientos («¿y la gráfica?»).
// `alcance`: DISPOSITIVO, AREA u ORGANIZACION; en AREA se manda el número del área.
export async function preguntar(pregunta, dispositivo, anterior = '', precarga = false, alcance = 'DISPOSITIVO', area = null) {
  if (USAR_MOCKS) return mock.preguntarAgente(anterior ? `${anterior} ${pregunta}` : pregunta, dispositivo, { alcance, area })
  return pedir(rutas.preguntar, {
    metodo: 'POST',
    cuerpo: { pregunta, dispositivo, anterior, precarga, alcance, area },
  })
}

// Reacción a una respuesta registrada en el servidor (la mejora de Nico AI se basa en ellas).
export async function calificar(registro, voto) {
  if (USAR_MOCKS) return { aprendida: false }
  return pedir(rutas.calificar, { metodo: 'POST', cuerpo: { registro, voto } })
}

// Agentes activos (su ESP32 puente está conectado) y `disponibles`: los que este usuario puede
// usar ahora (el administrador, aunque el ESP32 esté sin conexión; `exige_puente` es falso).
export async function estado({ alcance = 'DISPOSITIVO', area = null } = {}) {
  if (USAR_MOCKS) return mock.estadoAgente({ alcance, area })
  const params = alcance === 'AREA' ? { area } : alcance === 'ORGANIZACION' ? { organizacion: 1 } : undefined
  return pedir(rutas.estado, { params })
}

// Sugerencias para filtrar mientras se escribe (se piden una vez por dispositivo).
export async function sugerenciasEscritura(dispositivo) {
  if (USAR_MOCKS) return mock.sugerenciasAgente(dispositivo)
  return pedir(rutas.sugerencias, { params: { dispositivo } })
}
