import * as dispositivosApi from '../services/dispositivos'
import * as organizacionesApi from '../services/organizaciones'
import * as umbralesApi from '../services/umbrales'
import { pagina } from '../utils/convertir'
import { useDatos } from './useDatos'

// Todo lo que necesitan Panel y Dispositivos: dispositivos con sus últimas lecturas, umbrales y
// áreas. Las alertas no se piden aquí: ya las trae `AvisosProvider` (`useAvisos().alertas`).
// Se vuelve a pedir cada 30 s para mostrar las lecturas «en vivo» y al llegar una alerta o un
// cambio de estado por el canal en vivo.
export async function cargarMonitoreo() {
  // Las últimas lecturas de todo el alcance no dependen de la lista de dispositivos: van en el mismo
  // viaje (antes esperaban a que llegara la lista, un viaje más antes de poder pedir las gráficas).
  const [disp, umb, areas, lecturas] = await Promise.all([
    dispositivosApi.lista(),
    umbralesApi.lista(),
    organizacionesApi.areas(),
    dispositivosApi.ultimasLecturasAlcance(),
  ])
  const dispositivos = pagina(disp)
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
  }
}

export const useMonitoreo = (opciones = {}) =>
  useDatos(cargarMonitoreo, [], { clave: 'monitoreo', cadaMs: 30000, enVivo: true, ...opciones })
