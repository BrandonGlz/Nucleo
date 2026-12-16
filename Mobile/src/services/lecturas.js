import { cacheDirectory, downloadAsync } from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import { LECTURAS, LECTURAS_EXPORTAR, LECTURAS_SERIE } from '../api'
import { API_BASE_URL } from './api/client'
import { pagina } from '../utils/convertir'
import { conMantenimiento } from '../utils/mantenimiento.mjs'
import { USAR_MOCKS, leerToken, pedir } from './config'
import * as mock from './mock/handlers'

const DIA = 24 * 3600 * 1000

// Serie agregada de una variable. intervalo: 'hora' (últimas 24 h) o 'minuto' (alrededor de una alerta).
export async function serie(dispositivo, variable, { intervalo = 'hora', desde, hasta } = {}) {
  const params = { dispositivo, variable, intervalo, desde, hasta }
  if (USAR_MOCKS) return mock.serie(params)
  return pedir(LECTURAS_SERIE, { params })
}

// Última lectura guardada de una variable, sin límite de fecha (null si nunca hubo). Trae el texto de
// `/lecturas/` tal cual: { variable_codigo, unidad, valor, fecha_hora, recibida_en, sensor_num }.
export async function ultimaLectura(dispositivo, variable) {
  if (USAR_MOCKS) return mock.ultimaLectura(dispositivo, variable)
  const [leida] = pagina(await pedir(LECTURAS, { params: { dispositivo, variable, estabilizada: true, page_size: 1 } }))
  return leida ?? null
}

// El periodo más reciente con datos, como en la web: `ms` (24 h por omisión) que termina ahora o, si el
// dispositivo dejó de enviar lecturas antes de que empiece ese periodo, el que termina en su última
// lectura guardada. Devuelve { puntos, ultima }; `ultima` solo viene cuando se recorrió el rango (para
// avisar «hasta el 3 dic»). El Panel y el Histórico comparten esta regla para verse igual.
export async function serieConDatos(dispositivo, variable, { ultima, ms = DIA, intervalo = 'hora' } = {}) {
  const desde = new Date(Date.now() - ms).toISOString()
  if (USAR_MOCKS) return { puntos: await serie(dispositivo, variable, { intervalo, desde }), ultima: null }
  // Quien ya tiene la última lectura (useOperador) la pasa aquí y evita una consulta en serie:
  // antes cada variable pedía primero la última lectura y después su serie.
  let cuando = ultima && !Number.isNaN(new Date(ultima).getTime()) ? ultima : null
  if (!cuando) {
    const leida = await ultimaLectura(dispositivo, variable)
    cuando = leida?.fecha_hora ?? null
  }
  if (!cuando || new Date(cuando) >= new Date(desde)) {
    return { puntos: await serie(dispositivo, variable, { intervalo, desde }), ultima: null }
  }
  const fin = new Date(cuando).getTime()
  const puntos = await serie(dispositivo, variable, {
    intervalo,
    desde: new Date(fin - ms).toISOString(),
    hasta: new Date(fin + 1000).toISOString(),
  })
  return { puntos, ultima: cuando }
}

// CSV de lecturas (el mismo de la web): se descarga con el token de la sesión y se abre el menú
// del teléfono para guardarlo o compartirlo.
export async function compartirCsv(dispositivo, variable, desde) {
  if (USAR_MOCKS) throw new Error('Sin CSV en modo simulado.')
  const query = `?dispositivo=${dispositivo}&variable=${variable}&desde=${encodeURIComponent(desde)}`
  const destino = `${cacheDirectory}lecturas-${variable.toLowerCase()}-${dispositivo}.csv`
  const r = await conMantenimiento(() =>
    downloadAsync(`${API_BASE_URL}${LECTURAS_EXPORTAR}${query}`, destino, {
      headers: { Authorization: `Token ${leerToken()}` },
    }),
  )
  if (r.status !== 200) throw new Error(`La API respondió con el estado ${r.status}.`)
  await Sharing.shareAsync(r.uri, { mimeType: 'text/csv', dialogTitle: 'Lecturas en CSV' })
}
