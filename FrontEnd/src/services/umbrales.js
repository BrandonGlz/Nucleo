import { UMBRAL, UMBRAL_VOLVER_AL_TIPO, UMBRALES } from '../api'
import { pedir } from './config'
import * as mock from './mock/handlers'

// Constante local (no importada de config): así el build la resuelve al podar y no incluye
// services/mock cuando VITE_USE_MOCKS no es true.
const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

export async function lista(dispositivo) {
  if (USAR_MOCKS) return mock.umbrales({ dispositivo })
  return pedir(UMBRALES, { params: { dispositivo } })
}
export async function guardar(num, limites) {
  if (USAR_MOCKS) return mock.guardarUmbral(num, limites)
  return pedir(UMBRAL(num), { metodo: 'PATCH', cuerpo: limites })
}
export async function volverAlTipo(num) {
  if (USAR_MOCKS) return mock.volverUmbralAlTipo(num)
  return pedir(UMBRAL_VOLVER_AL_TIPO(num), { metodo: 'POST' })
}
