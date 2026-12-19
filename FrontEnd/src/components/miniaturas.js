// Lo común de las tarjetas con miniatura (TarjetaMiniatura.jsx, Glifo.jsx) que no es un componente.

export const ETIQUETAS = {
  propio: { tone: 'success', icon: 'user', texto: 'Propio' },
  sistema: { tone: 'neutral', icon: 'lock', texto: 'Sistema' },
  archivado: { tone: 'neutral', icon: 'circle-x', texto: 'Archivado' },
}
// De quién es el elemento: se usa en la tarjeta y para que la búsqueda encuentre lo que la tarjeta muestra.
export const claseDe = ({ esPlantilla, activo = true }) => (activo === false ? 'archivado' : esPlantilla ? 'sistema' : 'propio')
const normalizar = (texto) => String(texto ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
export const coincide = (busqueda, clase, ...textos) =>
  normalizar([ETIQUETAS[clase].texto, ...textos].join(' ')).includes(normalizar(busqueda).trim())

// Azar estable por semilla: la misma miniatura en cada visita.
export const azar = (semilla) => {
  let s = 0
  for (const ch of String(semilla)) s = (s * 31 + ch.charCodeAt(0)) >>> 0
  return () => {
    s = (s * 1103515245 + 12345) >>> 0
    return s / 4294967296
  }
}
