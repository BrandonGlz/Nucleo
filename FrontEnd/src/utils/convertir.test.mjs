// Niveles y estados que deciden el color de una lectura o un dispositivo. Se corre con `npm test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { limiteAlerta, nivelLectura, pagina, puedeEditar, rangoUmbral, statusDispositivo, tituloAlerta, valorAlerta } from './convertir.js'

const umbral = { dispositivo: 1, variable: 'TEMP', peligro_min: '15.00', advertencia_min: '18.00', advertencia_max: '25.00', peligro_max: '28.00' }
const equipo = (estado) => ({ num: 1, estado_dispositivo: estado })
const lectura = (valor) => [{ variable: 'TEMP', valor }]

test('nivelLectura: tocar el límite todavía no lo rebasa', () => {
  assert.deepEqual(['15', '18', '25', '28'].map((v) => nivelLectura(v, umbral)), ['warning', 'normal', 'normal', 'warning'])
  assert.deepEqual(['14.99', '28.01'].map((v) => nivelLectura(v, umbral)), ['critical', 'critical'])
})
test('nivelLectura: compara números y no textos', () => {
  assert.equal(nivelLectura('9', umbral), 'critical')
  assert.equal(nivelLectura('100', umbral), 'critical')
})
test('nivelLectura: sin umbral o sin lectura no inventa una alerta', () => {
  assert.equal(nivelLectura('99', null), 'normal')
  assert.equal(nivelLectura(null, umbral), 'normal')
})
test('statusDispositivo: sin conexión gana a cualquier lectura', () => {
  assert.equal(statusDispositivo(equipo('SINCONEX'), lectura('99'), [umbral]).status, 'offline')
})
test('statusDispositivo: muestra lo peor y no usa el umbral de otro equipo', () => {
  assert.equal(statusDispositivo(equipo('LINEA'), [...lectura('20'), ...lectura('40')], [umbral]).status, 'critical')
  assert.equal(statusDispositivo(equipo('LINEA'), lectura('40'), [{ ...umbral, dispositivo: 2 }]).status, 'normal')
})
test('statusDispositivo: calentando avisa, salvo que haya peligro', () => {
  assert.deepEqual(statusDispositivo(equipo('CALENT'), lectura('20'), [umbral]), { status: 'warning', label: 'Calentando' })
  assert.equal(statusDispositivo(equipo('CALENT'), lectura('40'), [umbral]).status, 'critical')
})
test('textos de una alerta: límite, valor y título', () => {
  const a = { variable: 'AIRE', nivel: 'PELIGRO', tipo: 'POR_ENCIMA', peligro_max: '1500.00', peligro_min: '0', unidad: 'ppm', lectura_valor: '1620.40' }
  assert.deepEqual([tituloAlerta(a), limiteAlerta(a), valorAlerta(a)], ['Calidad del aire fuera de rango', 'máx 1500 ppm', '1620 ppm'])
  assert.equal(limiteAlerta({ ...a, tipo: 'POR_DEBAJO' }), 'mín 0 ppm')
})
test('rangoUmbral, pagina y puedeEditar', () => {
  assert.equal(rangoUmbral(umbral, '°C'), '15–28 °C')
  assert.equal(rangoUmbral(null), '—')
  assert.deepEqual([pagina([1]), pagina({ results: [2] }), pagina(undefined)], [[1], [2], []])
  assert.deepEqual(['ADMIN', 'SUPER', 'ANALISTA', 'OPER', 'ADMINPLAT'].map(puedeEditar), [true, true, false, false, false])
})
