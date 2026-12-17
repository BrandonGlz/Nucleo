import { pagina } from '../../utils/convertir'
import { precargar, useDatos } from '../../hooks/useDatos'
import * as dispositivosApi from '../../services/dispositivos'

// Últimas lecturas de cada variable de todos los equipos del alcance. La comparten Panel,
// Dispositivos, Histórico, Umbrales y Detalle con la misma clave: se piden una vez y al volver a cualquiera
// de ellas salen de la caché mientras se refrescan en segundo plano.
export async function cargarUltimasLecturas() {
  const r = await dispositivosApi.ultimasLecturasAlcance()
  return Array.isArray(r) ? r : pagina(r)
}

export function useUltimasLecturas({ cadaMs = 30000, enVivo = true } = {}) {
  return useDatos(cargarUltimasLecturas, [], { clave: 'ultimas-lecturas', cadaMs, enVivo })
}

export const precargarUltimasLecturas = (usuario) =>
  precargar('ultimas-lecturas', cargarUltimasLecturas, [], { usuario })

// Agrupa las últimas lecturas por dispositivo y las pega a la lista de dispositivos del catálogo,
// con la misma forma que esperaban las pantallas cuando venían dentro de useMonitoreo.
export function conLecturas(dispositivos, lecturas) {
  const porDispositivo = new Map()
  for (const lectura of lecturas ?? []) {
    const lista = porDispositivo.get(lectura.dispositivo) ?? []
    lista.push(lectura)
    porDispositivo.set(lectura.dispositivo, lista)
  }
  return dispositivos.map((d) => ({ ...d, lecturas: porDispositivo.get(d.num) ?? [] }))
}

// Fecha de la última lectura conocida de un dispositivo y una variable (para rangoConDatos).
export function ultimaLectura(lecturas, dispositivo, variable) {
  return (
    (lecturas ?? [])
      .filter((l) => l.dispositivo === Number(dispositivo) && l.variable === variable)
      .map((l) => l.fecha_hora)
      .filter(Boolean)
      .sort()
      .at(-1) ?? null
  )
}
