// Los estilos y colores de la app deben ser válidos en React Native, no solo en la web. Expo web
// acepta `light-dark()`, `color-mix()`, `var(--…)` u `oklch()` porque los pasa al navegador; en
// Android el motor nativo los rechaza y la app se cierra al dibujar la pantalla. Esta prueba falla
// si cualquiera aparece en el código de `src` (los comentarios se ignoran).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const ESTE = fileURLToPath(import.meta.url)

// Construidos por partes para que este archivo no se detecte a sí mismo (además, se salta).
const PROHIBIDOS = [
  { nombre: 'light-dark()', patron: new RegExp('light' + '-dark\\(') },
  { nombre: 'color-mix()', patron: new RegExp('color' + '-mix\\(') },
  { nombre: 'var(--…)', patron: new RegExp('var' + '\\(\\s*--') },
  { nombre: 'oklch()', patron: new RegExp('ok' + 'lch\\(') },
  { nombre: 'oklab()', patron: new RegExp('ok' + 'lab\\(') },
  // rgb(r g b / a) y hsl(h s l / a) con barra: solo la web los entiende; en RN va rgba(r, g, b, a).
  { nombre: 'rgb()/hsl() con «/»', patron: /\b(?:rgba?|hsla?)\(\s*[^)]*\/[^)]*\)/ },
]

// Quita comentarios `//` y `/* */` respetando cadenas y plantillas (una URL dentro de comillas no
// es un comentario). Conserva los saltos de línea para que los números de línea coincidan.
export function sinComentarios(codigo) {
  let salida = ''
  let i = 0
  const n = codigo.length
  while (i < n) {
    const c = codigo[i]
    const d = codigo[i + 1]
    if (c === '/' && d === '/') {
      while (i < n && codigo[i] !== '\n') i += 1
    } else if (c === '/' && d === '*') {
      i += 2
      while (i < n && !(codigo[i] === '*' && codigo[i + 1] === '/')) {
        if (codigo[i] === '\n') salida += '\n'
        i += 1
      }
      i += 2
    } else if (c === '"' || c === "'" || c === '`') {
      salida += c
      i += 1
      while (i < n && codigo[i] !== c) {
        if (codigo[i] === '\\') {
          salida += codigo[i]
          i += 1
        }
        salida += codigo[i] ?? ''
        i += 1
      }
      salida += codigo[i] ?? ''
      i += 1
    } else {
      salida += c
      i += 1
    }
  }
  return salida
}

function archivos(carpeta) {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(carpeta, entrada.name)
    if (entrada.isDirectory()) return entrada.name === 'node_modules' ? [] : archivos(ruta)
    return /\.(js|jsx|mjs|ts|tsx)$/.test(entrada.name) && ruta !== ESTE ? [ruta] : []
  })
}

function hallazgos(codigo) {
  const encontrados = []
  sinComentarios(codigo)
    .split('\n')
    .forEach((linea, i) => {
      for (const { nombre, patron } of PROHIBIDOS) if (patron.test(linea)) encontrados.push({ linea: i + 1, nombre, texto: linea.trim() })
    })
  return encontrados
}

test('sinComentarios quita comentarios y respeta las cadenas', () => {
  const codigo = ["const a = 'https://x.dev/a' // luego", '/* varios', 'renglones */ const b = 1', 'const c = `${a} // no es comentario`'].join('\n')
  const limpio = sinComentarios(codigo)
  assert.ok(limpio.includes("'https://x.dev/a'"))
  assert.ok(!limpio.includes('luego'))
  assert.ok(!limpio.includes('varios'))
  assert.ok(limpio.includes('const b = 1'))
  assert.ok(limpio.includes('// no es comentario'))
  assert.equal(limpio.split('\n').length, codigo.split('\n').length)
})

test('el detector encuentra los estilos solo-web y deja pasar los comentarios', () => {
  const malo = ["const a = { color: 'light" + "-dark(#fff, #000)' }", "const b = 'color" + "-mix(in srgb, red, blue)'", "const c = 'var(" + "--acento)'", "const d = 'ok" + "lch(0.7 0.1 150)'", "const e = 'rgb(0 0 0 / 50%)'"]
  for (const linea of malo) assert.equal(hallazgos(linea).length, 1, linea)
  const bueno = ["// light" + "-dark(#fff, #000) solo en un comentario", "/* var(" + "--acento) tampoco */", "const f = 'rgba(0, 0, 0, 0.5)'", "const g = '#2BC47A'"]
  for (const linea of bueno) assert.equal(hallazgos(linea).length, 0, linea)
})

test('ningún archivo de src usa estilos o colores que solo existen en la web', () => {
  const lista = archivos(RAIZ)
  assert.ok(lista.length > 50, 'no se encontraron los archivos de src')
  const problemas = lista.flatMap((ruta) =>
    hallazgos(readFileSync(ruta, 'utf8')).map((h) => `${relative(RAIZ, ruta)}:${h.linea} ${h.nombre} → ${h.texto}`),
  )
  assert.deepEqual(problemas, [], `Estilos válidos solo en web (en Android cierran la app). Usa hex o rgba():\n${problemas.join('\n')}`)
})
