// Claves explícitas de la caché de useDatos. No se deriva nada del código de la función:
// Hermes minificado puede dejar todas las funciones con el mismo texto (regla 32), así que la
// clave la pone cada llamada y aquí se comprueba que sea válida y única.
export const CLAVES_DATOS = Object.freeze({
  operador: 'operador',
  panelSerie: 'panel-serie',
  panelSemana: 'panel-semana',
  medicionesSerie: 'mediciones-serie',
  detalleAlerta: 'detalle-alerta',
  perfilExtra: 'perfil-extra',
  sesiones: 'sesiones',
  historicoSerie: 'historico-serie',
  tablerosLista: 'tableros-lista',
  tableroCatalogos: 'tablero-catalogos',
  reportesLista: 'reportes-lista',
  usuarios: 'usuarios',
})

const CLAVE_VALIDA = /^[a-z][a-z0-9-]{1,47}$/

export function esClaveValida(clave) {
  return typeof clave === 'string' && CLAVE_VALIDA.test(clave)
}

// `null` significa «esta consulta no se guarda»: sin clave válida no hay caché (y se avisa en
// desarrollo desde useDatos). La clave incluye el token para que dos cuentas nunca compartan datos.
export function claveCache(token, clave, deps) {
  if (!esClaveValida(clave)) return null
  let parametros
  try {
    parametros = JSON.stringify(deps)
  } catch {
    parametros = String(deps)
  }
  return `v1|${token || 'sin-sesion'}|${clave}|${parametros}`
}
