// Acomodo de tarjetas en el editor de tableros. Se corre con `npm test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LIMITES, TIPOS } from './catalogo.js'
import { acomodar, cabeTarjeta, nuevoIdTarjeta, opcionesIniciales, primerHueco } from './editorRejilla.js'

const tipo = Object.keys(TIPOS).find((t) => TIPOS[t].minimo[0] === 4 && TIPOS[t].minimo[1] === 4)
const tarjeta = (id, x, y, w = 4, h = 4) => ({ id, tipo, x, y, w, h })
const encimadas = (l) => l.some((a, i) => l.some((b, j) => i < j && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y))
const dentro = (l) => l.every((t) => t.x >= 0 && t.y >= 0 && t.x + t.w <= LIMITES.columnas && t.y + t.h <= LIMITES.filas)
const llena = () => Array.from({ length: (LIMITES.columnas / 4) * (LIMITES.filas / 4) }, (_, i) => tarjeta(`t${i + 1}`, (i * 4) % LIMITES.columnas, Math.floor((i * 4) / LIMITES.columnas) * 4))

test('mover sobre otra la empuja hacia abajo, sin encimar', () => {
  const r = acomodar([tarjeta('a', 0, 0), tarjeta('b', 8, 0)], 'a', 8, 0, 4, 4)
  assert.deepEqual(r.map(({ id, x, y }) => [id, x, y]), [['a', 8, 0], ['b', 8, 4]])
})
test('con la página llena intercambia y nunca encima ni saca una tarjeta', () => {
  const antes = llena()
  const r = acomodar(antes, 't1', 8, 4, 4, 4)
  assert.equal(r.length, antes.length)
  assert.ok(!encimadas(r) && dentro(r))
})
test('devuelve null si no hay lugar, se sale o es menor al mínimo', () => {
  assert.equal(acomodar(llena(), 't1', 0, 0, 8, 4), null)
  assert.equal(acomodar([tarjeta('a', 0, 0)], 'a', LIMITES.columnas - 2, 0, 4, 4), null)
  assert.equal(acomodar([tarjeta('a', 0, 0)], 'a', 0, 0, 2, 4), null)
  assert.equal(acomodar([tarjeta('a', 0, 0)], 'otra', 0, 0, 4, 4), null)
})
test('acepta medias celdas y rechaza otras fracciones', () => {
  assert.equal(acomodar([tarjeta('a', 0, 0)], 'a', 0.5, 0, 4, 4)[0].x, 0.5)
  assert.equal(acomodar([tarjeta('a', 0, 0)], 'a', 0.3, 0, 4, 4), null)
})
test('no modifica la lista que recibe', () => {
  const antes = [tarjeta('a', 0, 0), tarjeta('b', 8, 0)]
  const copia = structuredClone(antes)
  acomodar(antes, 'a', 8, 0, 4, 4)
  assert.deepEqual(antes, copia)
})
test('primerHueco: el primero libre, o null con la página llena', () => {
  assert.deepEqual(primerHueco([tarjeta('a', 0, 0)], 4, 4, tipo), { x: 4, y: 0 })
  assert.equal(primerHueco(llena(), 4, 4, tipo), null)
})
test('cabeTarjeta: pegada sí, encimada no, y no choca consigo misma', () => {
  const l = [tarjeta('a', 0, 0)]
  assert.equal(cabeTarjeta(l, 'b', 4, 0, 4, 4, tipo), true)
  assert.equal(cabeTarjeta(l, 'b', 3, 0, 4, 4, tipo), false)
  assert.equal(cabeTarjeta(l, 'a', 1, 0, 4, 4, tipo), true)
})
test('nuevoIdTarjeta busca en todas las páginas; opcionesIniciales no comparte listas', () => {
  assert.equal(nuevoIdTarjeta({ paginas: [{ tarjetas: [{ id: 't1' }] }, { tarjetas: [{ id: 't2' }] }] }), 't3')
  const con = Object.keys(TIPOS).find((t) => TIPOS[t].opciones.some((o) => Array.isArray(o.porOmision)))
  if (con) {
    const { clave } = TIPOS[con].opciones.find((o) => Array.isArray(o.porOmision))
    assert.notEqual(opcionesIniciales(con)[clave], opcionesIniciales(con)[clave])
  }
  assert.deepEqual(opcionesIniciales('no-existe'), {})
})
