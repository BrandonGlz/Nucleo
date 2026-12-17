// Pruebas de las claves de caché de useDatos: `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { CLAVES_DATOS, claveCache, esClaveValida } from './claveDatos.mjs'

test('dos consultas con el mismo texto de función y los mismos parámetros no comparten clave', () => {
  // En Hermes las funciones pierden su código fuente; la clave ya no depende de él.
  const a = claveCache('t1', CLAVES_DATOS.sesiones, [])
  const b = claveCache('t1', CLAVES_DATOS.tablerosLista, [])
  const c = claveCache('t1', CLAVES_DATOS.tableroCatalogos, [])
  assert.equal(new Set([a, b, c]).size, 3)
  assert.notEqual(claveCache('t1', CLAVES_DATOS.perfilExtra, [7]), claveCache('t1', CLAVES_DATOS.detalleAlerta, [7]))
})

test('la clave lleva el token: dos cuentas nunca comparten datos', () => {
  assert.notEqual(claveCache('t1', CLAVES_DATOS.sesiones, []), claveCache('t2', CLAVES_DATOS.sesiones, []))
})

test('sin clave válida no hay caché', () => {
  assert.equal(claveCache('t1', undefined, []), null)
  assert.equal(claveCache('t1', 'Con Espacios', []), null)
  assert.equal(esClaveValida('reportes-lista'), true)
})

test('las claves del catálogo son válidas y no se repiten', () => {
  const valores = Object.values(CLAVES_DATOS)
  assert.ok(valores.every(esClaveValida))
  assert.equal(new Set(valores).size, valores.length)
})

test('cada precarga declara una clave del catálogo', () => {
  const raiz = new URL('..', import.meta.url).pathname
  const archivos = []
  const recorrer = (dir) => {
    for (const n of readdirSync(dir)) {
      const ruta = join(dir, n)
      if (statSync(ruta).isDirectory()) recorrer(ruta)
      else if (/\.(js|jsx)$/.test(n)) archivos.push(ruta)
    }
  }
  recorrer(raiz)
  let total = 0
  for (const ruta of archivos) {
    const codigo = readFileSync(ruta, 'utf8')
    for (const m of codigo.matchAll(/precargar\(\s*[^,]*CLAVES_DATOS\.(\w+)/g)) {
      assert.ok(m[1] in CLAVES_DATOS, `${ruta}: clave desconocida ${m[1]}`)
      total += 1
    }
  }
  assert.ok(total >= 3, `se esperaban al menos 3 precargas declaradas y hay ${total}`)
})

test('cada llamada a useDatos declara una clave del catálogo y ninguna se usa dos veces', () => {
  const raiz = new URL('..', import.meta.url).pathname
  const archivos = []
  const recorrer = (dir) => {
    for (const n of readdirSync(dir)) {
      const ruta = join(dir, n)
      if (statSync(ruta).isDirectory()) recorrer(ruta)
      else if (/\.(js|jsx)$/.test(n) && !ruta.endsWith(join('hooks', 'useDatos.js'))) archivos.push(ruta)
    }
  }
  recorrer(raiz)
  const usadas = []
  for (const ruta of archivos) {
    const codigo = readFileSync(ruta, 'utf8')
    const llamadas = codigo.split('useDatos(').length - 1
    if (!llamadas) continue
    const claves = [...codigo.matchAll(/clave:\s*CLAVES_DATOS\.(\w+)/g)].map((m) => m[1])
    assert.equal(claves.length, llamadas, `${ruta}: ${llamadas} llamadas y ${claves.length} claves`)
    for (const c of claves) assert.ok(c in CLAVES_DATOS, `${ruta}: clave desconocida ${c}`)
    usadas.push(...claves)
  }
  assert.equal(new Set(usadas).size, usadas.length, `claves repetidas: ${usadas}`)
})
