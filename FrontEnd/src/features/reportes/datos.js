import { REPORTES } from '../../api'
import { precargarAreas, precargarDispositivos } from '../../hooks/useCatalogos'
import { USAR_MOCKS, pedir } from '../../services/config'
import * as reportesApi from '../../services/reportes'
import { pagina } from '../../utils/convertir'

export const FILTROS_VACIOS = {
  q: '',
  area: '',
  formato: '',
  origen: '',
  archivados: false,
  periodo: '',
  desde: '',
  hasta: '',
}

export const claveFiltros = (filtros) => JSON.stringify(filtros)

// Rango de fechas del filtro; `hasta` va un día después para que el día elegido entre completo.
export function rangoDeFiltro(filtros) {
  const hoy = new Date()
  const inicioMes = (fecha) => new Date(fecha.getFullYear(), fecha.getMonth(), 1)
  const sumarDias = (fecha, dias) => new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + dias)
  if (filtros.periodo === 'mes') return { desde: inicioMes(hoy).toISOString(), hasta: new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1).toISOString() }
  if (filtros.periodo === 'anterior') return { desde: new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1).toISOString(), hasta: inicioMes(hoy).toISOString() }
  if (filtros.periodo === 'trimestre') return { desde: new Date(hoy.getFullYear(), hoy.getMonth() - 2, 1).toISOString(), hasta: new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1).toISOString() }
  if (filtros.periodo === 'rango') {
    const desde = filtros.desde ? new Date(`${filtros.desde}T00:00:00`) : null
    const hasta = filtros.hasta ? sumarDias(new Date(`${filtros.hasta}T00:00:00`), 1) : null
    return { ...(desde && { desde: desde.toISOString() }), ...(hasta && { hasta: hasta.toISOString() }) }
  }
  return {}
}

// La API guarda las cifras por códigos; la hoja usa nombres de área y dispositivos del catálogo.
function adaptarReporte(r, areas, nombres) {
  if (Array.isArray(r.cifras?.variables)) return r
  const area = r.cifras?.alcance ?? (areas.find((a) => a.num === r.area)?.nombre ?? 'todas las áreas')
  return { ...r, cifras: reportesApi.cifrasHoja(r.cifras ?? {}, { area, nombres }) }
}

// La lista depende de los filtros; las áreas y los dispositivos salen de los catálogos compartidos
// (`cat-areas` y `cat-dispositivos`), así que cambiar un filtro solo pide `/reportes/`.
export async function cargarReportes(filtros, usuario) {
  const params = {
    q: filtros.q || undefined,
    area: filtros.area || undefined,
    formato: filtros.formato || undefined,
    origen: filtros.origen || undefined,
    archivados: filtros.archivados ? 1 : undefined,
    ...rangoDeFiltro(filtros),
  }
  if (USAR_MOCKS) return pagina(await reportesApi.lista(params, precargarAreas(usuario)))
  const [respuesta, areasRaw, dispositivosRaw] = await Promise.all([
    pedir(REPORTES, { params }),
    precargarAreas(usuario),
    precargarDispositivos(usuario),
  ])
  const areas = pagina(areasRaw)
  const nombres = Object.fromEntries(pagina(dispositivosRaw).map((d) => [d.codigo_mqtt, d.nombre]))
  return pagina(respuesta).map((r) => adaptarReporte(r, areas, nombres))
}

export async function cargarProgramaciones() {
  return pagina(await reportesApi.programaciones())
}
