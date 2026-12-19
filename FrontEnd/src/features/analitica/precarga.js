import { precargarAreas, precargarDispositivos } from '../../hooks/useCatalogos'
import { precargar as precargarDatos } from '../../hooks/useDatos'
import * as analiticaApi from '../../services/analitica'
import { pagina } from '../../utils/convertir'
import { claveConsulta, filtrosDelTablero } from './datos'

// Prepara la cuadrícula de tableros (lo que pide el módulo al abrir) y los catálogos de sus filtros.
export function precargar(usuario) {
  return Promise.all([
    precargarAreas(usuario),
    precargarDispositivos(usuario),
    precargarDatos(
      'analitica-tableros',
      () => analiticaApi.tableros({ archivados: false }).then(pagina),
      [false],
      { usuario },
    ),
  ])
}

// Adelanta la consulta de la primera página de un tablero (al acercar el puntero o el foco a su tarjeta).
export function precargarTablero(tablero, usuario) {
  const primera = tablero.conf?.paginas?.[0]
  if (!primera?.tarjetas?.length) return
  const filtros = filtrosDelTablero(tablero)
  const { tarjetas } = primera
  const clave = claveConsulta({ activo: true, clavePagina: `${tablero.num}:${primera.id}`, tarjetas, filtros, cruzado: null })
  precargarDatos('analitica-consulta', () => analiticaApi.consultar({ tarjetas, filtros, cruzado: null }), [clave], { usuario })
}
