// Encargados de un dispositivo según el contrato: [{ num, nombre, foto_url, rol }].
// La app nueva no lee el campo legado `operador`; todo sale de `encargados`.

export const encargadosDe = (dispositivo) =>
  Array.isArray(dispositivo?.encargados) ? dispositivo.encargados.filter(Boolean) : []

export const esEncargadoDe = (dispositivo, usuarioNum) =>
  encargadosDe(dispositivo).some((persona) => persona?.num === usuarioNum)

export const nombresEncargados = (encargados) =>
  (Array.isArray(encargados) ? encargados : [])
    .map((persona) => persona?.nombre)
    .filter(Boolean)
    .join(', ')

// ADMIN cambia todos; SUPER solo los dispositivos de su área; ANALISTA y OPER solo ven.
export function puedeEditarEncargados(usuario, dispositivo) {
  if (!usuario || !dispositivo) return false
  if (usuario.rol === 'ADMIN') return true
  return usuario.rol === 'SUPER' && usuario.area != null && Number(usuario.area) === Number(dispositivo.area)
}

// Lista de dispositivos asignados de una persona: el primero y «+N» si tiene más.
export function resumenDispositivosAsignados(dispositivos) {
  const lista = (Array.isArray(dispositivos) ? dispositivos : []).filter(Boolean)
  if (!lista.length) return ''
  const primero = lista[0].nombre ?? lista[0].codigo_mqtt ?? ''
  return lista.length > 1 ? `${primero} +${lista.length - 1}` : primero
}
