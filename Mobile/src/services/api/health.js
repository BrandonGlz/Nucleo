import { HEALTH } from '../../api'
import { USAR_MOCKS } from '../config'
import { apiRequest } from './client'

// En modo simulado no hay backend: se responde como GET /health/ para que el diagnóstico
// muestre un estado real y no se quede «Comprobando…» esperando una IP que no existe.
const esperar = (ms) => new Promise((listo) => setTimeout(listo, ms))

export async function getHealth({ signal } = {}) {
  if (USAR_MOCKS) {
    await esperar(450)
    if (signal?.aborted) {
      const error = new Error('Aborted')
      error.name = 'AbortError'
      throw error
    }
    return {
      status: 'ok',
      service: 'nucleo-backend (simulado)',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
    }
  }
  return apiRequest(HEALTH, { signal })
}
