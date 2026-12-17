import { precargarAreas, precargarDispositivos, precargarFormatosReporte } from '../../hooks/useCatalogos'
import { precargar as precargarDatos } from '../../hooks/useDatos'
import { cargarProgramaciones, cargarReportes, claveFiltros, FILTROS_VACIOS } from './datos'

// Prepara lo mismo que pide ReportesPage al abrir con sus filtros vacíos.
export function precargar(usuario) {
  const filtrosIniciales = { ...FILTROS_VACIOS, q: '' }
  return Promise.all([
    precargarAreas(usuario),
    precargarDispositivos(usuario),
    precargarFormatosReporte(usuario),
    precargarDatos(
      'reportes',
      () => cargarReportes(filtrosIniciales, usuario),
      [claveFiltros(filtrosIniciales)],
      { usuario },
    ),
    precargarDatos('reportes-programaciones', () => cargarProgramaciones(), [], { usuario }),
  ])
}
