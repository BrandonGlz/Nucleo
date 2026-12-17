import * as lecturasApi from '../../services/lecturas'
import * as usuariosApi from '../../services/usuarios'
import { pagina, puedeEditar } from '../../utils/convertir'

export const VARIABLES = ['TEMP', 'HUM', 'AIRE']

// Series del equipo. Usa como `ultimaConocida` la última lectura que ya trajo
// `ultimasLecturasAlcance`, para no preguntar otra vez la última de cada variable.
export async function cargarSeries(disp, lecturas) {
  const ultimaDe = (v) =>
    lecturas
      .filter((l) => l.variable === v)
      .map((l) => l.fecha_hora)
      .filter(Boolean)
      .sort()
      .at(-1) ?? null
  const series = await Promise.all(
    VARIABLES.map((v) => lecturasApi.serieConDatos(disp, v, 'hoy', ultimaDe(v))),
  )
  return {
    series: Object.fromEntries(VARIABLES.map((v, i) => [v, series[i]])),
  }
}

export async function cargarUsuarios(rol) {
  if (!puedeEditar(rol)) return { usuarios: [] }
  try {
    return { usuarios: pagina(await usuariosApi.lista()) }
  } catch {
    return { usuarios: [] }
  }
}
