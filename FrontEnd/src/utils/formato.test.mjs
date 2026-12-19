// Fechas y números que se muestran en toda la web. Se corre con `npm test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { accesoCorto, duracionLegible, haceCuanto, hora, miles, num, periodo, puntoSerie } from './formato.js'

const local = (...p) => new Date(...p).toISOString()
const haceMs = (ms) => new Date(Date.now() - ms).toISOString()

test('periodo: el fin es exclusivo, así que no muestra el día siguiente', () => {
  assert.equal(periodo(local(2026, 10, 15), local(2026, 10, 22)), '15–21 nov 2026')
})
test('periodo: cruza de mes y de año sin perder datos', () => {
  assert.equal(periodo(local(2026, 9, 28), local(2026, 10, 4)), '28 oct – 3 nov 2026')
  assert.equal(periodo(local(2026, 11, 28), local(2027, 0, 4)), '28 dic 2026 – 3 ene 2027')
})
test('periodo: un fin anterior al inicio no da un rango al revés', () => {
  assert.equal(periodo(local(2026, 10, 15), local(2026, 10, 10)), '15–15 nov 2026')
})
test('duracionLegible: cambia de unidad justo en 1 h y en 1 día', () => {
  assert.deepEqual([0, 59, 60, 61, 1439, 1440, 1500].map(duracionLegible), ['0 min', '59 min', '1 h', '1 h 1 min', '23 h 59 min', '1 d', '1 d 1 h'])
  assert.equal(duracionLegible(null), '—')
  assert.equal(duracionLegible(-5), '0 min')
})
test('num: distingue el cero de un dato que falta', () => {
  assert.equal(num(0), '0.0')
  assert.equal(num('71.00', 0), '71')
  assert.equal(num(null), '—')
  assert.equal(num(''), '—')
})
test('haceCuanto y accesoCorto: de segundos a minutos, y sin fecha', () => {
  assert.equal(haceCuanto(null), 'Nunca')
  assert.equal(haceCuanto(haceMs(5 * 60e3)), 'hace 5 min')
  assert.equal(accesoCorto(haceMs(5 * 60e3)), '5 min')
  assert.equal(accesoCorto(haceMs(10e3)), 'Ahora')
})
test('haceCuanto: un reloj adelantado no da tiempos negativos', () => {
  assert.equal(haceCuanto(haceMs(-60e3)), 'Ahora')
})
test('hora con ceros a la izquierda, miles con espacio', () => {
  assert.equal(hora(local(2026, 0, 1, 7, 5)), '07:05')
  assert.equal(hora(null), '—')
  assert.equal(miles(1234567), '1 234 567')
})
test('puntoSerie: hoy rotula con la hora; 7 y 30 días, con la fecha', () => {
  const p = { periodo: local(2026, 11, 3, 14, 0), promedio: '21.50' }
  assert.deepEqual([puntoSerie(p).label, puntoSerie(p, '7').label, puntoSerie(p, '30').time], ['14:00', '3 dic', '3 dic'])
  assert.equal(puntoSerie(p).value, 21.5)
})
