import * as lecturasApi from './lecturas'
import * as organizacionesApi from './organizaciones'
import * as usuariosApi from './usuarios'
import { pagina } from '../utils/convertir'
import { RANGOS } from '../utils/graficas.mjs'

// Consultas que comparten las pantallas y la precarga de entrada. Las claves de `useDatos` y sus
// dependencias salen de aquí para que la precarga llene exactamente la misma entrada de caché.

export const depsPanelSerie = (dispositivo) => [dispositivo?.num, dispositivo?.ultima_conexion]

// Series de las tres variables para el Panel (24 h por omisión), con la última lectura de cada una.
export function cargarSeriesPanel(dispositivo, lecturas = []) {
  const ultima = (variable) => lecturas.find((l) => l.variable === variable)?.fecha_hora
  return Promise.all(
    ['TEMP', 'HUM', 'AIRE'].map((variable) =>
      lecturasApi.serieConDatos(dispositivo.num, variable, { ultima: ultima(variable) }),
    ),
  )
}

export const depsHistoricoSerie = (dispositivo, variable, rangoId, fijo) => [
  dispositivo?.num,
  variable,
  rangoId,
  fijo?.desde,
  fijo?.hasta,
]

// Serie del Histórico: 24 h / 7 días / 30 días, o el rango fijo que trajo Nico.
export function cargarSerieHistorico(dispositivo, variable, rangoId, fijo, lectura) {
  if (!dispositivo) return new Promise(() => {})
  if (fijo) {
    return lecturasApi
      .serie(dispositivo.num, variable, { intervalo: fijo.intervalo, desde: fijo.desde, hasta: fijo.hasta })
      .then((puntos) => ({ puntos, ultima: null }))
  }
  const rango = RANGOS.find((x) => x.id === rangoId) ?? RANGOS[0]
  return lecturasApi.serieConDatos(dispositivo.num, variable, {
    ms: rango.ms,
    intervalo: rango.intervalo,
    ultima: lectura?.fecha_hora,
  })
}

// Datos extra de Mi perfil: organización, área propia y, para el supervisor, los operadores de su área.
export function cargarPerfilExtra(usuario) {
  return Promise.all([
    usuario.organizacion ? organizacionesApi.propia(usuario.organizacion) : null,
    usuario.area ? organizacionesApi.area(usuario.area).catch(() => null) : null,
    usuario.rol !== 'SUPER' || !usuario.organizacion
      ? []
      : usuariosApi
          .lista()
          .then(pagina)
          .catch(() => []),
  ])
}
