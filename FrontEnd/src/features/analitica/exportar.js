import fuente400 from '../../design-system/fuentes/PlusJakartaSans-400.woff2?url'
import fuente500 from '../../design-system/fuentes/PlusJakartaSans-500.woff2?url'
import fuente600 from '../../design-system/fuentes/PlusJakartaSans-600.woff2?url'
import fuente700 from '../../design-system/fuentes/PlusJakartaSans-700.woff2?url'
import fuente800 from '../../design-system/fuentes/PlusJakartaSans-800.woff2?url'

const FUENTES = [
  [400, fuente400],
  [500, fuente500],
  [600, fuente600],
  [700, fuente700],
  [800, fuente800],
]

function base64(buffer) {
  const bytes = new Uint8Array(buffer)
  let binario = ''
  const trozo = 0x8000
  for (let i = 0; i < bytes.length; i += trozo) {
    binario += String.fromCharCode(...bytes.subarray(i, i + trozo))
  }
  return btoa(binario)
}

let fuentesCache = null
async function fuentesEnLinea() {
  fuentesCache ||= cargarFuentes()
  return fuentesCache
}

async function cargarFuentes() {
  const partes = await Promise.all(
    FUENTES.map(async ([peso, url]) => {
      const respuesta = await fetch(url)
      const datos = await respuesta.arrayBuffer()
      return `@font-face{font-family:"Plus Jakarta Sans";font-style:normal;font-weight:${peso};src:url(data:font/woff2;base64,${base64(datos)}) format("woff2")}`
    }),
  )
  return partes.join('')
}

// Valores por omisión de cada etiqueta, medidos en un documento sin hojas de estilo.
const omisiones = new Map()
let sandbox = null
function omisionDe(etiqueta, espacio) {
  const clave = `${espacio}|${etiqueta}`
  if (omisiones.has(clave)) return omisiones.get(clave)
  if (!sandbox) {
    sandbox = document.createElement('iframe')
    sandbox.setAttribute('aria-hidden', 'true')
    sandbox.style.cssText = 'position:fixed;left:-9999px;top:0;width:10px;height:10px;border:0;visibility:hidden'
    document.body.appendChild(sandbox)
    sandbox.contentDocument.open()
    sandbox.contentDocument.write('<!doctype html><html><body></body></html>')
    sandbox.contentDocument.close()
  }
  const doc = sandbox.contentDocument
  const el = espacio === 'svg' ? doc.createElementNS('http://www.w3.org/2000/svg', etiqueta) : doc.createElement(etiqueta)
  const contenedor = espacio === 'svg' ? doc.createElementNS('http://www.w3.org/2000/svg', 'svg') : doc.body
  if (espacio === 'svg') doc.body.appendChild(contenedor)
  contenedor.appendChild(el)
  const calculado = sandbox.contentWindow.getComputedStyle(el)
  const valores = {}
  for (let i = 0; i < calculado.length; i += 1) valores[calculado[i]] = calculado.getPropertyValue(calculado[i])
  ;(espacio === 'svg' ? contenedor : el).remove()
  omisiones.set(clave, valores)
  return valores
}

const OMITIR = new Set(['border-image-source', 'list-style-image', 'filter', '-webkit-filter'])

// Copia los estilos calculados a cada nodo clonado, para que el SVG con foreignObject no dependa de
// las hojas de estilo externas. Solo se escribe lo que hace falta: una propiedad que vale lo mismo
// que el valor por omisión de la etiqueta y que el del padre se omite (se hereda o es el inicial).
// Así el SVG pesa una fracción y el navegador lo arma y lo dibuja mucho más rápido.
function estilosEnLinea(origen, destino, padre = null) {
  if (origen.nodeType !== 1 || destino.nodeType !== 1) return
  const calculado = getComputedStyle(origen)
  const omision = omisionDe(origen.localName, origen.namespaceURI === 'http://www.w3.org/2000/svg' ? 'svg' : 'html')
  const propio = {}
  for (let i = 0; i < calculado.length; i += 1) {
    const propiedad = calculado[i]
    // Las variables ya vienen resueltas en cada valor calculado: no hace falta copiarlas.
    if (propiedad.startsWith('--')) continue
    if (propiedad.startsWith('animation') || propiedad.startsWith('transition')) continue
    // Los degradados (cuadrícula, puntos y renglones del fondo) sí se copian; las imágenes externas
    // se descartan porque el SVG no puede cargarlas.
    if (OMITIR.has(propiedad)) continue
    const valor = calculado.getPropertyValue(propiedad)
    propio[propiedad] = valor
    if (padre && valor === omision[propiedad] && valor === padre[propiedad]) continue
    if (valor.includes('url(') && !valor.includes('data:')) continue
    destino.style.setProperty(propiedad, valor)
  }
  destino.style.animation = 'none'
  destino.style.transition = 'none'
  const hijosOrigen = origen.children
  const hijosDestino = destino.children
  for (let i = 0; i < hijosOrigen.length; i += 1) {
    estilosEnLinea(hijosOrigen[i], hijosDestino[i], propio)
  }
}

// Genera el PNG de un nodo (lienzo o página con su cabecera) sin descargarlo.
export async function generarPng(nodo) {
  if (!nodo) throw new Error('No hay un lienzo para exportar.')
  await document.fonts?.ready
  const ancho = Math.round(nodo.getBoundingClientRect().width)
  const alto = Math.round(nodo.getBoundingClientRect().height)
  if (!ancho || !alto) throw new Error('El lienzo todavía no está listo para exportar.')
  const clon = nodo.cloneNode(true)
  estilosEnLinea(nodo, clon)
  clon.querySelectorAll('.nc-tooltip, .ui-menu-acciones, .nc-skel').forEach((el) => el.remove())
  clon.style.width = `${ancho}px`
  clon.style.height = `${alto}px`
  clon.style.margin = '0'
  // El marco de la hoja sigue el tema de la app (oscuro o claro); solo el lienzo se fija en claro.
  clon.style.background = getComputedStyle(document.documentElement).getPropertyValue('--background').trim() || '#EAECE6'
  const estilos = await fuentesEnLinea()
  const envoltorio = document.createElement('div')
  envoltorio.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml')
  envoltorio.style.width = `${ancho}px`
  envoltorio.style.height = `${alto}px`
  envoltorio.style.overflow = 'hidden'
  envoltorio.appendChild(clon)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}"><style>${estilos}</style><foreignObject x="0" y="0" width="${ancho}" height="${alto}">${new XMLSerializer().serializeToString(envoltorio)}</foreignObject></svg>`
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  const imagen = new Image()
  imagen.decoding = 'async'
  await new Promise((resolver, rechazar) => {
    imagen.onload = resolver
    imagen.onerror = () => rechazar(new Error('No se pudo dibujar el lienzo para PNG.'))
    imagen.src = url
  })
  const canvas = document.createElement('canvas')
  canvas.width = ancho * 2
  canvas.height = alto * 2
  const contexto = canvas.getContext('2d')
  contexto.scale(2, 2)
  contexto.drawImage(imagen, 0, 0, ancho, alto)
  return new Promise((resolver, rechazar) => {
    canvas.toBlob((resultado) => (resultado ? resolver(resultado) : rechazar(new Error('El navegador no pudo generar el PNG.'))), 'image/png')
  })
}

// PDF con las mismas imágenes del PNG, una por hoja horizontal: así el PDF se ve igual que la
// pantalla (la impresión directa no puede medir las tarjetas). Se imprime desde un iframe oculto.
export async function imprimirImagenes(blobs, titulo = 'Analítica') {
  const urls = blobs.map((blob) => URL.createObjectURL(blob))
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  document.body.appendChild(iframe)
  const doc = iframe.contentDocument
  const seguro = String(titulo).replace(/[<>&"]/g, '')
  doc.open()
  doc.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${seguro}</title><style>
    @page { size: landscape; margin: 6mm; }
    html, body { margin: 0; padding: 0; background: #fff; }
    img { display: block; width: 100%; height: auto; max-height: calc(100vh - 1px); object-fit: contain; margin: 0 auto;
      break-after: page; page-break-after: always; }
    img:last-child { break-after: auto; page-break-after: auto; }
  </style></head><body>${urls.map((url) => `<img src="${url}" alt="">`).join('')}</body></html>`)
  doc.close()
  await Promise.all([...doc.images].map((img) => (img.complete ? null : new Promise((listo) => { img.onload = listo; img.onerror = listo }))))
  iframe.contentWindow.focus()
  iframe.contentWindow.print()
  setTimeout(() => {
    iframe.remove()
    urls.forEach((url) => URL.revokeObjectURL(url))
  }, 60000)
}

export function nombrePng(tablero, pagina) {
  const limpiar = (texto) => String(texto || 'analitica').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `analitica_${limpiar(tablero)}_${limpiar(pagina)}.png`
}
