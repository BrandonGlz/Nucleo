// Revisa que cada llamada a useDatos() lleve su `clave` de caché: válida y única en todo src/.
// Se corre con `npm test` (node --test); no depende de React ni va al build.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..')
const CLAVE_VALIDA = /^[a-z][a-z0-9-]{1,47}$/

function archivos(dir) {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return archivos(ruta)
    return /\.(jsx?|mjs)$/.test(nombre) && !/\.test\.mjs$/.test(nombre) ? [ruta] : []
  })
}

// Devuelve los argumentos de la llamada que abre en `abre` (el índice de «(»), con paréntesis balanceados.
function argumentos(texto, abre) {
  let nivel = 0
  let comilla = null
  for (let i = abre; i < texto.length; i++) {
    const c = texto[i]
    if (comilla) {
      if (c === '\\') i++
      else if (c === comilla) comilla = null
    } else if (c === "'" || c === '"' || c === '`') comilla = c
    else if ('([{'.includes(c)) nivel++
    else if (')]}'.includes(c) && --nivel === 0) return texto.slice(abre + 1, i)
  }
  return null
}

// Las llamadas a useDatos de todo el código (menos la definición del hook y las pruebas).
function llamadas() {
  const lista = []
  for (const ruta of archivos(SRC)) {
    const nombre = relative(SRC, ruta)
    if (nombre === join('hooks', 'useDatos.js')) continue
    const texto = readFileSync(ruta, 'utf8')
    for (const m of texto.matchAll(/(?<![\w.])useDatos\(/g)) {
      if (/import\s*\{[^}]*$/.test(texto.slice(Math.max(0, m.index - 200), m.index))) continue
      const args = argumentos(texto, m.index + m[0].length - 1)
      const linea = texto.slice(0, m.index).split('\n').length
      lista.push({ donde: `${nombre}:${linea}`, args, clave: args?.match(/\{[^{}]*?\bclave:\s*'([^']*)'/)?.[1] })
    }
  }
  return lista
}

test('hay llamadas a useDatos que revisar', () => {
  assert.ok(llamadas().length > 30)
})

test('cada useDatos() pasa una clave de caché válida', () => {
  for (const l of llamadas()) {
    assert.notEqual(l.args, null, `${l.donde}: paréntesis sin cerrar`)
    assert.ok(l.clave !== undefined, `${l.donde}: falta { clave: '...' }`)
    assert.match(l.clave, CLAVE_VALIDA, `${l.donde}: la clave «${l.clave}» no cumple ${CLAVE_VALIDA}`)
  }
})

test('no hay dos llamadas con la misma clave', () => {
  const vistas = new Map()
  for (const l of llamadas()) {
    assert.ok(!vistas.has(l.clave), `${l.donde}: la clave «${l.clave}» ya la usa ${vistas.get(l.clave)}`)
    vistas.set(l.clave, l.donde)
  }
})
