import { ANALITICA_CONSULTA, ANALITICA_CONSULTA_CSV, ANALITICA_HALLAZGOS, TABLEROS_ANALITICA, TABLERO_ANALITICA, TABLERO_ENVIAR, TABLERO_DESTINATARIOS, TABLERO_ENVIOS, TABLERO_PREDETERMINAR, TABLERO_RESTAURAR, TABLERO_RESTAURAR_ARCHIVO, TABLERO_VERSIONES } from '../api'
import { API_BASE_URL, OPCIONES_SESION, apiRequest } from './api/client'
import { fetchApi } from '../utils/mantenimiento'
import { pedir } from './config'
import * as mock from './mock/analitica'
import { guardarArchivo } from './seguridad'

// Constante local (no importada de config): así el build la resuelve al podar y no incluye
// services/mock cuando VITE_USE_MOCKS no es true.
const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

// Tableros de Analítica: plantillas del sistema y tableros activos de la organización.
export async function tableros({ archivados = false } = {}) {
  if (USAR_MOCKS) return mock.tableros({ archivados })
  return pedir(TABLEROS_ANALITICA, { params: archivados ? { archivados: 1 } : {} })
}

export async function versionesTablero(num) {
  if (USAR_MOCKS) return mock.versionesTablero(num)
  return pedir(TABLERO_VERSIONES(num))
}

export async function crearTablero({ nombre, desde } = {}) {
  if (USAR_MOCKS) return mock.crearTablero({ nombre, desde })
  return pedir(TABLEROS_ANALITICA, { metodo: 'POST', cuerpo: { nombre, desde } })
}

export async function actualizarTablero(num, cambios) {
  if (USAR_MOCKS) return mock.actualizarTablero(num, cambios)
  return pedir(TABLERO_ANALITICA(num), { metodo: 'PATCH', cuerpo: cambios })
}

export async function eliminarTablero(num) {
  if (USAR_MOCKS) return mock.eliminarTablero(num)
  return pedir(TABLERO_ANALITICA(num), { metodo: 'DELETE' })
}

export async function predeterminarTablero(num) {
  if (USAR_MOCKS) return mock.predeterminarTablero(num)
  return pedir(TABLERO_PREDETERMINAR(num), { metodo: 'POST' })
}

export async function restaurarTablero(num, numero) {
  if (USAR_MOCKS) return mock.restaurarTablero(num, numero)
  return pedir(TABLERO_RESTAURAR(num), { metodo: 'POST', cuerpo: { numero } })
}

export async function restaurarArchivo(num) {
  if (USAR_MOCKS) return mock.restaurarArchivo(num)
  return pedir(TABLERO_RESTAURAR_ARCHIVO(num), { metodo: 'POST' })
}

export async function destinatariosTablero() {
  if (USAR_MOCKS) return mock.destinatariosTablero()
  return pedir(TABLERO_DESTINATARIOS)
}

export async function enviosTablero(num) {
  if (USAR_MOCKS) return mock.enviosTablero(num)
  return pedir(TABLERO_ENVIOS(num))
}

export async function enviarTablero(num, formulario) {
  if (USAR_MOCKS) return mock.enviarTablero(num, formulario)
  // FormData: el navegador pone el límite multipart; no se fija Content-Type.
  return apiRequest(TABLERO_ENVIAR(num), { method: 'POST', body: formulario })
}

// Calcula las tarjetas de una página en vivo. Recibe las tarjetas (no el tablero) para que el
// editor pueda consultar lo que aún no se guarda y para cancelar con AbortController.
export async function consultar({ tarjetas, filtros, cruzado = null, signal, sinCache = false }) {
  const cuerpo = { tarjetas, filtros, cruzado, ...(sinCache ? { sin_cache: true } : {}) }
  if (USAR_MOCKS) return mock.consulta(cuerpo, { signal })
  return pedir(ANALITICA_CONSULTA, { metodo: 'POST', cuerpo, signal })
}

// Descarga el CSV de una tarjeta; la API ya neutraliza fórmulas y pone el nombre del archivo.
export async function descargarCsvTarjeta({ tarjeta, filtros, cruzado = null }) {
  if (USAR_MOCKS) {
    const { contenido, nombre } = mock.csvTarjeta({ tarjeta, filtros, cruzado })
    guardarArchivo(new Blob([contenido], { type: 'text/csv;charset=utf-8' }), nombre)
    return
  }
  const respuesta = await fetchApi(`${API_BASE_URL}${ANALITICA_CONSULTA_CSV}`, {
    ...OPCIONES_SESION,
    method: 'POST',
    headers: { ...OPCIONES_SESION.headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tarjeta, filtros, cruzado }),
  })
  if (!respuesta.ok) throw new Error(`La API respondió con el estado ${respuesta.status}.`)
  const nombre =
    /filename="([^"]+)"/.exec(respuesta.headers.get('Content-Disposition') || '')?.[1] ||
    'analitica.csv'
  guardarArchivo(await respuesta.blob(), nombre)
}

// Hallazgos de Nico AI para la página actual (la tarjeta se pide bajo demanda).
export async function hallazgos({ tarjetas, filtros, cruzado = null }) {
  if (USAR_MOCKS) return mock.hallazgos({ tarjetas, filtros, cruzado })
  return pedir(ANALITICA_HALLAZGOS, { metodo: 'POST', cuerpo: { tarjetas, filtros, cruzado } })
}
