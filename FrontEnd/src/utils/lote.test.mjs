// Mensajes de las acciones sobre varias filas. Se corre con `npm test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { contar, enumerar, mensajeError, textoOmitidos } from './lote.js'

test('contar: singular solo con uno', () => {
  assert.deepEqual([0, 1, 2].map((n) => contar(n, 'usuario', 'usuarios')), ['0 usuarios', '1 usuario', '2 usuarios'])
})
test('enumerar: vacío, uno, justo el tope y más del tope', () => {
  assert.deepEqual([[], ['Ana'], ['Ana', 'Luis'], ['Ana', 'Luis', 'Eva'], ['Ana', 'Luis', 'Eva', 'Leo']].map((l) => enumerar(l)),
    ['', 'Ana', 'Ana y Luis', 'Ana, Luis y Eva', 'Ana, Luis, Eva y 1 más'])
})
test('textoOmitidos: explica el motivo y no deja doble punto', () => {
  assert.equal(textoOmitidos([]), '')
  assert.equal(textoOmitidos([{ nombre: 'Ana', motivo: 'La cuenta ya está activa.' }]), ' Sin cambio: Ana (la cuenta ya está activa).')
})
test('mensajeError: toma el primer texto de la API o el de omisión', () => {
  assert.equal(mensajeError({ datos: { area: ['No existe.'] } }, 'Error'), 'No existe.')
  assert.equal(mensajeError({ datos: { code: 3 } }, 'Error'), 'Error')
  assert.equal(mensajeError(undefined, 'Error'), 'Error')
})
