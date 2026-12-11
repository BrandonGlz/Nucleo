import { HEALTH } from '../../api'
import { conMantenimiento, registrarRespuesta } from '../../utils/mantenimiento.mjs'

const configuredBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim()

export const API_BASE_URL = (
  configuredBaseUrl || 'http://localhost:8000/api/v1'
).replace(/\/+$/, '')

export class ApiError extends Error {
  // `datos`: cuerpo JSON del error, si lo hay (p. ej. {detail, inactivo} de Nico AI).
  constructor(message, status, datos = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.datos = datos
  }
}

export async function apiRequest(path, options = {}) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const config = {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.headers ?? {}),
    },
  }

  let response

  try {
    // En mantenimiento (503 con X-Mantenimiento) se abre el aviso y la petición espera a que termine.
    response = await conMantenimiento(() => fetch(`${API_BASE_URL}${normalizedPath}`, config), config.signal)
  } catch (error) {
    if (error.name === 'AbortError') {
      throw error
    }
    throw new Error('No se pudo conectar con la API de Núcleo.')
  }

  // /health/ contesta normal durante el mantenimiento: no demuestra que no lo haya.
  if (normalizedPath !== HEALTH) registrarRespuesta()

  if (!response.ok) {
    let datos = null
    try {
      datos = await response.json()
    } catch {
      // Sin cuerpo JSON.
    }
    throw new ApiError(`La API respondió con el estado ${response.status}.`, response.status, datos)
  }

  if (response.status === 204) {
    return null
  }

  try {
    return await response.json()
  } catch {
    throw new ApiError('La API devolvió una respuesta no válida.', response.status)
  }
}
