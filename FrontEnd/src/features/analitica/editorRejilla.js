import { LIMITES, TIPOS } from './catalogo'

export const clonar = (valor) => JSON.parse(JSON.stringify(valor))

// Posiciones y tamaños válidos: celdas enteras o medias celdas.
export const esMedio = (n) => Number.isFinite(n) && Number.isInteger(n * 2)

export function minimoDe(tipo) {
  return TIPOS[tipo]?.minimo || [1, 1]
}

// ¿Cabe una tarjeta en la rejilla sin salirse y sin encimarse con otra?
export function cabeTarjeta(tarjetas, id, x, y, w, h, tipo) {
  const [minW, minH] = minimoDe(tipo)
  if (x < 0 || y < 0 || x + w > LIMITES.columnas || y + h > LIMITES.filas) return false
  if (w < minW || h < minH) return false
  return !tarjetas.some((otra) => {
    if (otra.id === id) return false
    return x < otra.x + otra.w && x + w > otra.x && y < otra.y + otra.h && y + h > otra.y
  })
}

export function primerHueco(tarjetas, w, h, tipo) {
  for (let y = 0; y <= LIMITES.filas - h; y += 1) {
    for (let x = 0; x <= LIMITES.columnas - w; x += 1) {
      if (cabeTarjeta(tarjetas, null, x, y, w, h, tipo)) return { x, y }
    }
  }
  return null
}

export function nuevoIdTarjeta(conf) {
  const usados = new Set((conf?.paginas || []).flatMap((p) => (p.tarjetas || []).map((t) => t.id)))
  let n = 1
  while (usados.has(`t${n}`)) n += 1
  return `t${n}`
}

export function nuevoIdPagina(conf) {
  const usados = new Set((conf?.paginas || []).map((p) => p.id))
  let n = 1
  while (usados.has(`p${n}`)) n += 1
  return `p${n}`
}

export function opcionesIniciales(tipo) {
  const definicion = TIPOS[tipo]
  if (!definicion) return {}
  return Object.fromEntries(
    definicion.opciones.map((o) => [o.clave, Array.isArray(o.porOmision) ? [...o.porOmision] : o.porOmision]),
  )
}

// 7.6 · Coloca la tarjeta movida/redimensionada y empuja hacia abajo a las que se cruzan.
// Si la página está llena, la que no cabe abajo va al hueco libre más cercano (intercambio).
// Devuelve la lista completa con las posiciones nuevas, o null si de plano no hay lugar.
export function acomodar(tarjetas, id, x, y, w, h) {
  const movida = tarjetas.find((t) => t.id === id)
  if (!movida) return null
  const [minW, minH] = minimoDe(movida.tipo)
  if (
    !esMedio(x) || !esMedio(y) || !esMedio(w) || !esMedio(h) ||
    x < 0 || y < 0 || w < minW || h < minH ||
    x + w > LIMITES.columnas || y + h > LIMITES.filas
  ) return null
  // La ocupación se lleva en medias celdas: las tarjetas pueden quedar en posiciones de media celda.
  const ocupadas = new Set()
  const marcar = (tx, ty, tw, th, valor) => {
    for (let col = tx * 2; col < (tx + tw) * 2; col += 1) {
      for (let fil = ty * 2; fil < (ty + th) * 2; fil += 1) ocupadas.add(`${col},${fil}`)
    }
    return valor
  }
  const libre = (tx, ty, tw, th) => {
    for (let col = tx * 2; col < (tx + tw) * 2; col += 1) {
      for (let fil = ty * 2; fil < (ty + th) * 2; fil += 1) {
        if (ocupadas.has(`${col},${fil}`)) return false
      }
    }
    return true
  }
  const posiciones = new Map()
  const fijar = (t, tx, ty, tw, th) => {
    posiciones.set(t.id, { x: tx, y: ty, w: tw, h: th })
    marcar(tx, ty, tw, th)
  }
  fijar(movida, x, y, w, h)
  const otras = tarjetas
    .filter((t) => t.id !== id)
    .slice()
    .sort((a, b) => a.y - b.y || a.x - b.x)
  for (const t of otras) {
    const [mw, mh] = minimoDe(t.tipo)
    if (t.w < mw || t.h < mh || t.x < 0 || t.w < 1 || t.h < 1 || t.x + t.w > LIMITES.columnas || t.y < 0) return null
    let ny = t.y
    while (ny + t.h <= LIMITES.filas && !libre(t.x, ny, t.w, t.h)) ny += 0.5
    if (ny + t.h <= LIMITES.filas) {
      fijar(t, t.x, ny, t.w, t.h)
      continue
    }
    // Sin lugar abajo (página llena): va al hueco libre más cercano, p. ej. el que dejó la movida.
    let mejor = null
    for (let fy = 0; fy + t.h <= LIMITES.filas; fy += 0.5) {
      for (let fx = 0; fx + t.w <= LIMITES.columnas; fx += 0.5) {
        if (!libre(fx, fy, t.w, t.h)) continue
        const distancia = Math.abs(fx - t.x) + Math.abs(fy - t.y)
        if (!mejor || distancia < mejor.distancia) mejor = { fx, fy, distancia }
      }
    }
    if (!mejor) return null
    fijar(t, mejor.fx, mejor.fy, t.w, t.h)
  }
  return tarjetas.map((t) => ({ ...t, ...posiciones.get(t.id) }))
}
