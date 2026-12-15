// Paleta de Núcleo para las tarjetas de Analítica (mismas claves en BackEnd/apps/analitica/catalogo.py
// y en Mobile/src/modules/reportes/tableros/colores.js). Cada color tiene su tono fuerte (borde y
// gráficas), uno suave (fondo) y uno oscuro (letra); todos pensados para el lienzo claro.
export const PALETA = {
  verde: { nombre: 'Verde', fuerte: '#1E9A5E', suave: '#E8F6EE', tinta: '#0B5A35' },
  azul: { nombre: 'Azul', fuerte: '#2F6DB3', suave: '#E8F0FA', tinta: '#1D4777' },
  turquesa: { nombre: 'Turquesa', fuerte: '#0E8C96', suave: '#E3F4F5', tinta: '#075A61' },
  naranja: { nombre: 'Naranja', fuerte: '#D9822B', suave: '#FCF0E3', tinta: '#8A4A0E' },
  ambar: { nombre: 'Ámbar', fuerte: '#C99400', suave: '#FBF4DC', tinta: '#6E5200' },
  rojo: { nombre: 'Rojo', fuerte: '#C4291C', suave: '#FDEAE7', tinta: '#8A1C13' },
  rosa: { nombre: 'Rosa', fuerte: '#C2457A', suave: '#FBE9F1', tinta: '#7F2950' },
  morado: { nombre: 'Morado', fuerte: '#7B4DA8', suave: '#F2EBF9', tinta: '#4E2C70' },
  grafito: { nombre: 'Grafito', fuerte: '#4A4F4B', suave: '#F1F2EF', tinta: '#121413' },
}
export const CLAVES_PALETA = Object.keys(PALETA)

const POR_VARIABLE = { TEMP: 'naranja', HUM: 'azul', AIRE: 'turquesa' }
const POR_METRICA = {
  alertas: 'ambar',
  alertas_pendientes: 'rojo',
  cumplimiento: 'verde',
  disponibilidad: 'verde',
  lecturas: 'azul',
  tiempo_atencion: 'morado',
}
const POR_TIPO = {
  alertas_dona: 'ambar',
  tiempo_atencion: 'morado',
  disponibilidad: 'verde',
  texto: 'grafito',
  hallazgos: 'grafito',
}

// Color representativo cuando el usuario no eligió uno: la variable manda (temperatura naranja,
// humedad azul, aire turquesa); sin variable fija, la métrica o el tipo de tarjeta.
export function colorPorOmision(tarjeta) {
  const o = tarjeta?.opciones || {}
  if (POR_VARIABLE[o.variable]) return POR_VARIABLE[o.variable]
  if (tarjeta?.tipo === 'mapa_calor' && o.alertas) return 'ambar'
  if (POR_METRICA[o.indicador]) return POR_METRICA[o.indicador]
  if (POR_METRICA[o.metrica]) return POR_METRICA[o.metrica]
  return POR_TIPO[tarjeta?.tipo] || 'verde'
}

// Estilo final de una tarjeta: { borde, fondo, texto } con los colores ya resueltos.
export function estiloTarjeta(tarjeta) {
  const e = tarjeta?.colores || {}
  const borde = PALETA[e.borde] || PALETA[colorPorOmision(tarjeta)]
  return {
    borde,
    fondo: PALETA[e.fondo]?.suave || null,
    texto: PALETA[e.texto]?.tinta || null,
  }
}

// Variables CSS de la tarjeta: el borde y las gráficas toman el color representativo.
// Los tonos «suave» y «tinta» están pensados para el lienzo claro (PNG, PDF y correo); en pantalla,
// con el tema oscuro, `light-dark()` los cambia por un velo del color fuerte sobre la superficie y
// una tinta clara del mismo color (el lienzo exportado fija `color-scheme: light`).
export function variablesTarjeta(tarjeta) {
  const { borde, fondo, texto } = estiloTarjeta(tarjeta)
  const e = tarjeta?.colores || {}
  const vars = {
    '--tarjeta-color': borde.fuerte,
    '--tarjeta-suave': borde.suave,
    '--chart-line': borde.fuerte,
    '--chart-area': borde.fuerte,
    '--chart-bar': `color-mix(in srgb, ${borde.fuerte} 38%, var(--surface))`,
    '--chart-bar-active': borde.fuerte,
    '--chart-series-1': borde.fuerte,
    '--accent-secondary': borde.fuerte,
  }
  if (fondo) vars['--tarjeta-fondo'] = `light-dark(${fondo}, color-mix(in srgb, ${PALETA[e.fondo].fuerte} 20%, var(--surface)))`
  if (texto) {
    const tinta = `light-dark(${texto}, color-mix(in srgb, ${PALETA[e.texto].fuerte} 38%, #ffffff))`
    vars['--text-primary'] = tinta
    vars['--text-secondary'] = tinta
  }
  return vars
}
