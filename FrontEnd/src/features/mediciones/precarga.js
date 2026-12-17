import { precargarAreas, precargarDispositivos, precargarUmbrales } from '../../hooks/useCatalogos'
import { precargar as precargarDatos } from '../../hooks/useDatos'
import { pagina } from '../../utils/convertir'
import { precargarUltimasLecturas, ultimaLectura } from '../panel/ultimasLecturas'
import { cargarLecturas } from './datos'

// Precarga lo que usa Histórico al abrir con su estado por omisión: el primer dispositivo del
// alcance, la variable «HUM» y el periodo «hoy». Primero los catálogos y las últimas lecturas en
// paralelo; con ellos se piden las lecturas con las mismas clave y deps que MedicionesPage.
export async function precargar(usuario) {
  const [resDisp, , , resUlt] = await Promise.all([
    precargarDispositivos(usuario),
    precargarAreas(usuario),
    precargarUmbrales(usuario),
    precargarUltimasLecturas(usuario),
  ])
  const disp = String(pagina(resDisp)[0]?.num ?? '')
  if (!disp) return
  const ultima = ultimaLectura(resUlt, disp, 'HUM')
  await precargarDatos(
    'mediciones-lecturas',
    () => cargarLecturas(disp, 'HUM', 'hoy', null, ultima),
    [disp, 'HUM', 'hoy', null],
    { usuario },
  )
}
