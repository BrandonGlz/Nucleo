import { precargarDispositivos, precargarAreas, precargarUmbrales } from '../../hooks/useCatalogos'
import { precargarUltimasLecturas } from '../panel/ultimasLecturas'

// Precarga lo que usa DispositivosPage al abrir con sus filtros por omisión: los catálogos
// compartidos (dispositivos, áreas y umbrales) y las últimas lecturas del alcance, en paralelo.
export async function precargar(usuario) {
  await Promise.all([
    precargarDispositivos(usuario),
    precargarAreas(usuario),
    precargarUmbrales(usuario),
    precargarUltimasLecturas(usuario),
  ])
}
