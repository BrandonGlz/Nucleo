// Paleta de Núcleo para las tarjetas de los tableros: copia de FrontEnd/src/features/analitica/colores.js
// (mismas claves en BackEnd/apps/analitica/catalogo.py); si cambia allá, se cambia aquí. Cada color
// tiene su tono fuerte (borde y gráficas), uno suave (fondo) y uno oscuro (letra), para fondo claro.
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

// Mezcla dos #RRGGBB: `k` es la parte de `b` (0 a 1).
function mezclar(a, b, k) {
  const x = parseInt(a.slice(1), 16)
  const y = parseInt(b.slice(1), 16)
  const canal = (d) => Math.round(((x >> d) & 255) * (1 - k) + ((y >> d) & 255) * k)
  return `#${[16, 8, 0].map((d) => canal(d).toString(16).padStart(2, '0')).join('')}`
}

// La paleta está pensada para fondo claro. En el tema oscuro la tarjeta sigue al tema: el fondo es la
// superficie con un velo del color, la letra una versión clara del color y el tono fuerte (borde y
// gráficas) se aclara para no perderse sobre el fondo oscuro. La exportación a PDF/imagen no pasa por aquí.
function enTema(color, c, oscuro) {
  if (!color || !oscuro) return color
  return {
    ...color,
    fuerte: mezclar(color.fuerte, '#FFFFFF', 0.3),
    suave: mezclar(c.surface, color.fuerte, 0.22),
    tinta: mezclar(color.fuerte, '#FFFFFF', 0.78),
    velo: mezclar(c.surface, color.fuerte, 0.12),
  }
}

// Estilo final de una tarjeta: { borde, fondo, texto } con los colores ya resueltos para el tema
// (`c` son los colores del tema y `oscuro` si es el oscuro).
export function estiloTarjeta(tarjeta, c, oscuro) {
  const e = tarjeta?.colores || {}
  const borde = enTema(PALETA[e.borde] || PALETA[colorPorOmision(tarjeta)], c, oscuro)
  const fondo = enTema(PALETA[e.fondo], c, oscuro)
  const texto = enTema(PALETA[e.texto], c, oscuro)
  return {
    borde,
    fondo: fondo ? (oscuro ? fondo.velo : fondo.suave) : null,
    texto: texto?.tinta || null,
  }
}

// Borde fino de la tarjeta como en la web: 38 % del tono fuerte y el resto la línea del tema. En oscuro
// se deja más color para que el filo se distinga sobre la superficie oscura.
export function colorBordeTarjeta(borde, c, oscuro) {
  return mezclar(borde.fuerte, c.border, oscuro ? 0.5 : 0.62)
}

// Colores del tema que cambian dentro de la tarjeta: sus gráficas toman el color representativo.
export function coloresTema(tarjeta, c, oscuro) {
  const { borde, texto } = estiloTarjeta(tarjeta, c, oscuro)
  const cambios = {
    chartLine: borde.fuerte,
    chartArea: borde.fuerte,
    chartSeries: [borde.fuerte, ...(c.chartSeries || []).slice(1)],
  }
  if (texto) {
    cambios.textPrimary = texto
    cambios.textSecondary = texto
  }
  return cambios
}
