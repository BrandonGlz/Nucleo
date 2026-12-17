import * as lecturasApi from '../../services/lecturas'

export const VARIABLES_PANEL = ['TEMP', 'HUM', 'AIRE']

// `lecturas` son las últimas del dispositivo (ya traídas por las últimas lecturas del alcance):
// evitan preguntar la última de cada variable dentro de rangoConDatos.
export async function cargarHistorial(disp, periodo, lecturas = []) {
  const ultimaDe = (v) =>
    lecturas
      .filter((l) => l.variable === v)
      .map((l) => l.fecha_hora)
      .filter(Boolean)
      .sort()
      .at(-1) ?? null
  const series = await Promise.all(
    VARIABLES_PANEL.map((v) => lecturasApi.serieConDatos(disp, v, periodo, ultimaDe(v))),
  )
  return Object.fromEntries(VARIABLES_PANEL.map((v, i) => [v, series[i]]))
}
