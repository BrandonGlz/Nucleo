// Validación de los rangos de un tipo de área. Se corre con `npm test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { errorDeRango, numeroTipo, primerErrorDe } from './tiposArea.js'

const rango = (a, b, c, d) => ({ peligro_min: a, advertencia_min: b, advertencia_max: c, peligro_max: d })

test('errorDeRango: válido, incluso con peligro igual a advertencia', () => {
  assert.equal(errorDeRango('TEMP', rango('15', '18', '25', '28')), '')
  assert.equal(errorDeRango('TEMP', rango('18', '18', '25', '25')), '')
})
test('errorDeRango: el cero cuenta como valor y el vacío no', () => {
  assert.equal(errorDeRango('HUM', rango(0, 10, 60, 70)), '')
  assert.match(errorDeRango('HUM', rango('', 10, 60, 70)), /Completa/)
  assert.match(errorDeRango('HUM', null), /Completa/)
})
test('errorDeRango: orden, texto y límites físicos', () => {
  assert.match(errorDeRango('TEMP', rango(15, 25, 25, 28)), /fuera de orden/)
  assert.match(errorDeRango('TEMP', rango('x', 18, 25, 28)), /números/)
  assert.match(errorDeRango('HUM', rango(0, 10, 60, 101)), /de 0 a 100 %HR/)
})
test('errorDeRango: compara números, no textos («9» va antes que «10»)', () => {
  assert.equal(errorDeRango('TEMP', rango('9', '10', '25', '28')), '')
})
test('primerErrorDe: encuentra el mensaje aunque venga anidado', () => {
  assert.equal(primerErrorDe({ rangos: [{}, { peligro_min: ['Fuera de rango.'] }] }), 'Fuera de rango.')
  assert.equal(primerErrorDe(null), '')
})
test('numeroTipo quita ceros de más', () => {
  assert.deepEqual(['26.50', '1000.00', '0.00'].map(numeroTipo), ['26.5', '1000', '0'])
})
