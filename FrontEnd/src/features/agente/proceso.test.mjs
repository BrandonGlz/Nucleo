// Qué entiende Nico que se le pide, para los pasos que muestra mientras responde. Se corre con `npm test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { esComparativa, esGrafica, esReporte, planDe } from './proceso.js'

test('una gráfica o comparativa no se confunde con un reporte', () => {
  assert.deepEqual([esGrafica, esComparativa, esReporte].map((f) => f('Hazme una gráfica de la semana')), [true, false, false])
  assert.deepEqual([esGrafica, esComparativa, esReporte].map((f) => f('Compara esta semana contra la pasada')), [false, true, false])
  assert.deepEqual([esGrafica, esComparativa, esReporte].map((f) => f('Genera el informe mensual')), [false, false, true])
})
test('entiende con y sin acentos, y en mayúsculas', () => {
  assert.equal(esGrafica('GRÁFICA de humedad'), true)
  assert.equal(esGrafica('grafica de humedad'), true)
})
test('una pregunta normal no es un reporte', () => {
  assert.equal(esReporte('¿Qué temperatura hay?'), false)
})
test('el plan nombra la variable y el periodo que se pidieron', () => {
  assert.match(planDe('Gráfica de humedad de ayer').pasos[0], /humedad de ayer/)
})
test('una pregunta corta de seguimiento conserva la variable anterior', () => {
  const pasos = planDe('¿y las alertas?', 'A-01', 'temperatura de hoy').pasos.join(' ')
  assert.match(pasos, /alertas de A-01/)
  assert.match(planDe('gráfica', 'A-01', 'humedad de hoy').pasos[0], /humedad/)
})
test('siempre hay pasos y un tiempo de 1 a 3 s, aun con texto vacío o al azar', () => {
  for (const t of ['', 'hola', 'asdfghjkl qwrtypsd', 'reporte de la semana']) {
    const { ms, pasos } = planDe(t)
    assert.ok(pasos.length > 0 && ms >= 1000 && ms <= 3000, `${t}: ${ms} ms`)
  }
})
