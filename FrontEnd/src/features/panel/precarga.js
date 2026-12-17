import { precargarDispositivos, precargarAreas, precargarUmbrales } from '../../hooks/useCatalogos'
import { precargar as precargarDatos } from '../../hooks/useDatos'
import { enLinea, pagina } from '../../utils/convertir'
import { cargarHistorial } from './datos'
import { conLecturas, precargarUltimasLecturas } from './ultimasLecturas'

// Precarga lo necesario para abrir el Panel sin esqueleto: los cuatro datos del encabezado y el
// panel (dispositivos, áreas, umbrales y últimas lecturas del alcance) en paralelo y, con el
// dispositivo que elige la pantalla por omisión (el primero en línea o el primero del alcance) y
// el periodo «Hoy», las series con las mismas clave y deps que usa PanelPage.
export async function precargar(usuario) {
  const [resDisp, , , resUlt] = await Promise.all([
    precargarDispositivos(usuario),
    precargarAreas(usuario),
    precargarUmbrales(usuario),
    precargarUltimasLecturas(usuario),
  ])
  const dispositivos = conLecturas(pagina(resDisp), resUlt)
  const porOmision = dispositivos.find(enLinea) ?? dispositivos[0]
  const disp = String(porOmision?.num ?? '')
  if (!disp) return
  await precargarDatos(
    'panel-historial',
    () => cargarHistorial(disp, 'hoy', porOmision.lecturas),
    [disp, 'hoy'],
    { usuario },
  )
}
