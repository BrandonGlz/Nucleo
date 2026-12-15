import {
  CONSOLA_FLASHEO,
  CONSOLA_FLASHEO_ARCHIVOS,
  CONSOLA_FLASHEO_CONFIGURACION,
  CONSOLA_FLASHEO_MICROPYTHON,
  FLASHEO,
  FLASHEO_ARCHIVOS,
  FLASHEO_CONFIGURACION,
  FLASHEO_MICROPYTHON,
} from '../api'
import { API_BASE_URL, OPCIONES_SESION } from './api/client'
import { fetchApi } from '../utils/mantenimiento'
import { USAR_MOCKS, pedir } from './config'

// Carga de firmware por USB. La consola de administración (todas las organizaciones) y la web
// principal (ADMIN, solo sus dispositivos) usan las mismas llamadas con rutas distintas.
// Con VITE_USE_MOCKS=true solo responde el inventario (sin backend no hay imágenes que grabar).
const MOCK = {
  version: '1.0.0',
  micropython: [
    { chip: 'ESP32', archivo: 'ESP32_GENERIC-20260824-v1.29.0.bin', direccion: 0x1000, tamano: 1790544 },
    { chip: 'ESP32-S3', archivo: 'ESP32_GENERIC_S3-SPIRAM_OCT-20260824-v1.29.0.bin', direccion: 0, tamano: 1786704 },
  ],
  archivos: 22,
  puente_ia: true,
}

const servicio = (rutas) => ({
  inventario: () => (USAR_MOCKS ? Promise.resolve(MOCK) : pedir(rutas.inventario, { params: {} })),
  archivos: () => pedir(rutas.archivos, { params: {} }),
  configuracion: (datos) => pedir(rutas.configuracion, { metodo: 'POST', cuerpo: datos }),
  async micropython(chip) {
    const r = await fetchApi(`${API_BASE_URL}${rutas.micropython(chip)}`, {
      credentials: OPCIONES_SESION.credentials,
      headers: OPCIONES_SESION.headers,
    })
    if (!r.ok) throw new Error(`No se pudo descargar MicroPython para ${chip} (${r.status}).`)
    return new Uint8Array(await r.arrayBuffer())
  },
})

const consola = servicio({
  inventario: CONSOLA_FLASHEO,
  archivos: CONSOLA_FLASHEO_ARCHIVOS,
  configuracion: CONSOLA_FLASHEO_CONFIGURACION,
  micropython: CONSOLA_FLASHEO_MICROPYTHON,
})

// Consola de administración (superusuario).
export const { inventario, archivos, configuracion, micropython } = consola
// Web principal: ADMIN de una organización.
export const organizacion = servicio({
  inventario: FLASHEO,
  archivos: FLASHEO_ARCHIVOS,
  configuracion: FLASHEO_CONFIGURACION,
  micropython: FLASHEO_MICROPYTHON,
})
