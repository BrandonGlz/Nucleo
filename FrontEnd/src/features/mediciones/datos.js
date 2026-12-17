import * as lecturasApi from '../../services/lecturas'
import { pagina } from '../../utils/convertir'

// Lecturas por página: 600 son unas 200 mediciones (temperatura, humedad y aire de cada momento).
export const TAMANO_PAGINA = 600
export const paginaLecturas = (disp, rango, page) =>
  lecturasApi.lista({ dispositivo: disp, desde: rango.desde, hasta: rango.hasta, page_size: TAMANO_PAGINA, page })

// La API pagina por momento (nunca parte uno entre páginas) y `next` puede saltarse una página
// que quedaría vacía: la siguiente es la que indica `next`, no la actual + 1.
export function paginaSiguiente(r) {
  if (!r?.next) return null
  try {
    return Number(new URL(r.next, window.location.origin).searchParams.get('page')) || null
  } catch {
    return null
  }
}

// La serie solo alimenta las cifras clave (máximo, mínimo y promedio del periodo); la tabla
// trae el histórico real del periodo por páginas («Cargar más»).
// `ultimaConocida` es la última lectura que ya trae useUltimasLecturas: si cae dentro del periodo,
// rangoConDatos se salta la consulta previa de la última lectura (un viaje menos por cambio).
// Los umbrales ya no se piden aquí: salen del catálogo compartido useUmbralesCat.
export async function cargarLecturas(disp, variable, periodo, rangoFijo = null, ultimaConocida = null) {
  const rango = rangoFijo ?? (await lecturasApi.rangoConDatos(disp, variable, periodo, ultimaConocida))
  const [serie, lect] = await Promise.all([
    lecturasApi.serie(disp, variable, rango),
    paginaLecturas(disp, rango, 1),
  ])
  const lecturas = pagina(lect)
  return {
    serie,
    rango,
    lecturas,
    total: lect?.count ?? lecturas.length,
    siguiente: paginaSiguiente(lect),
    ultima: rango.ultima,
  }
}
