// Utilidades del editor de tipos de área (separadas del componente para conservar el fast refresh).
import { RANGO_FISICO } from '../../utils/convertir'

export const VARIABLES_TIPO = ['TEMP', 'HUM', 'AIRE']
export const LIMITES_TIPO = ['peligro_min', 'advertencia_min', 'advertencia_max', 'peligro_max']

// Mismo componente y estilo que Umbrales; el mínimo de temperatura baja a −20 para cuartos fríos.
export const ESCALA_TIPO = { TEMP: [-20, 50, 0.5], HUM: [0, 100, 1], AIRE: [0, 3000, 50] }

export const UNIDAD_TIPO = { TEMP: '°C', HUM: '%HR', AIRE: 'ppm' }

// Número sin ceros de más («26.50» → «26.5», «1000.00» → «1000»).
export const numeroTipo = (valor) => String(Number(valor))

// Primer mensaje de un error de la API, aunque venga anidado por índice de rango.
export function primerErrorDe(datos) {
  if (!datos) return ''
  if (typeof datos === 'string') return datos
  if (Array.isArray(datos)) return datos.map(primerErrorDe).find(Boolean) ?? ''
  if (typeof datos === 'object') {
    for (const valor of Object.values(datos)) {
      const mensaje = primerErrorDe(valor)
      if (mensaje) return mensaje
    }
  }
  return ''
}

export function errorDeRango(variable, rango) {
  if (!rango || LIMITES_TIPO.some((k) => rango[k] === '' || rango[k] == null)) {
    return 'Completa los cuatro límites.'
  }
  const [peligroMin, advertenciaMin, advertenciaMax, peligroMax] = LIMITES_TIPO.map((k) =>
    Number(rango[k]),
  )
  if ([peligroMin, advertenciaMin, advertenciaMax, peligroMax].some((v) => !Number.isFinite(v))) {
    return 'Escribe números en los cuatro límites.'
  }
  if (
    !(
      peligroMin <= advertenciaMin &&
      advertenciaMin < advertenciaMax &&
      advertenciaMax <= peligroMax
    )
  ) {
    return 'Límites fuera de orden.'
  }
  const [minimo, maximo] = RANGO_FISICO[variable]
  if (peligroMin < minimo || peligroMax > maximo) {
    return `Los límites van de ${minimo} a ${maximo} ${UNIDAD_TIPO[variable]}.`
  }
  return ''
}
