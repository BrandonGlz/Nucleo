// Textos de las acciones sobre varias filas.
export const contar = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`

// «Ana», «Ana y Luis», «Ana, Luis y 3 más»: nunca más de `tope` nombres.
export function enumerar(nombres, tope = 3) {
  const vistos = nombres.slice(0, tope)
  const resto = nombres.length - vistos.length
  if (resto > 0) return `${vistos.join(', ')} y ${resto} más`
  if (vistos.length < 2) return vistos.join('')
  return `${vistos.slice(0, -1).join(', ')} y ${vistos.at(-1)}`
}

// Lo que quedó fuera de un lote, con su motivo: «Sin cambio: Ana (la cuenta ya está activa).»
export function textoOmitidos(omitidos, introduccion = 'Sin cambio') {
  if (!omitidos.length) return ''
  const motivo = (m) => m.charAt(0).toLowerCase() + m.slice(1).replace(/\.$/, '')
  return ` ${introduccion}: ${enumerar(omitidos.map((o) => `${o.nombre} (${motivo(o.motivo)})`))}.`
}

// Primer mensaje de un error 400 de la API, o el texto por omisión.
export const mensajeError = (error, omision) =>
  Object.values(error?.datos ?? {}).flat().find((m) => typeof m === 'string') ?? omision
