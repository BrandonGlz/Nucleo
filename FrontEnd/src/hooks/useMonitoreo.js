import * as alertasApi from '../services/alertas'
import * as dispositivosApi from '../services/dispositivos'
import * as organizacionesApi from '../services/organizaciones'
import * as umbralesApi from '../services/umbrales'
import { pagina } from '../utils/convertir'
import { useDatos } from './useDatos'

// Todo lo que necesitan Panel y Dispositivos: dispositivos con sus últimas lecturas, umbrales,
// áreas y alertas. Se vuelve a pedir cada 30 s para mostrar las lecturas «en vivo» y al
// llegar una alerta o un cambio de estado por el canal en vivo.
export async function cargarMonitoreo() {
  const [disp, umb, areas, alertas] = await Promise.all([
    dispositivosApi.lista(),
    umbralesApi.lista(),
    organizacionesApi.areas(),
    alertasApi.lista(),
  ])
  const dispositivos = pagina(disp)
  // Una sola consulta para todos los equipos del alcance: antes se pedía uno por uno cada 30 s.
  const lecturas = await dispositivosApi.ultimasLecturasAlcance()
  const porDispositivo = new Map()
  for (const lectura of lecturas) {
    const lista = porDispositivo.get(lectura.dispositivo) ?? []
    lista.push(lectura)
    porDispositivo.set(lectura.dispositivo, lista)
  }
  return {
    dispositivos: dispositivos.map((d) => ({ ...d, lecturas: porDispositivo.get(d.num) ?? [] })),
    umbrales: pagina(umb),
    areas: pagina(areas),
    alertas: pagina(alertas),
  }
}

export const useMonitoreo = (opciones = {}) =>
  useDatos(cargarMonitoreo, [], { cadaMs: 30000, enVivo: true, ...opciones })
