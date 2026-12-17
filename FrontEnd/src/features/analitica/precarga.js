import { precargarAreas, precargarDispositivos } from '../../hooks/useCatalogos'
import { precargar as precargarDatos } from '../../hooks/useDatos'
import * as analiticaApi from '../../services/analitica'
import { pagina } from '../../utils/convertir'
import { claveConsulta, filtrosDelTablero } from './datos'

const TABLERO_EJECUTIVO = 'Ejecutivo'

// Prepara los tableros, los catálogos y la consulta del tablero por omisión.
export function precargar(usuario) {
  const tableros = precargarDatos(
    'analitica-tableros',
    () => analiticaApi.tableros({ archivados: false }).then(pagina),
    [false],
    { usuario },
  )
  const consulta = tableros.then((lista) => {
    if (!Array.isArray(lista)) return undefined
    const propios = lista.filter((t) => !t.es_plantilla)
    if (!propios.length) return undefined
    const tablero =
      propios.find((t) => t.predeterminado) ||
      propios.find((t) => t.nombre === TABLERO_EJECUTIVO) ||
      propios[0]
    const paginaTablero = tablero.conf?.paginas?.[0]
    if (!paginaTablero) return undefined
    const filtros = filtrosDelTablero(tablero)
    const tarjetas = paginaTablero.tarjetas || []
    const clave = claveConsulta({
      activo: true,
      clavePagina: `${tablero.num}:${paginaTablero.id}`,
      tarjetas,
      filtros,
      cruzado: null,
    })
    return precargarDatos(
      'analitica-consulta',
      () => analiticaApi.consultar({ tarjetas, filtros, cruzado: null }),
      [clave],
      { usuario },
    )
  })
  return Promise.all([
    precargarAreas(usuario),
    precargarDispositivos(usuario),
    tableros,
    consulta,
  ])
}
