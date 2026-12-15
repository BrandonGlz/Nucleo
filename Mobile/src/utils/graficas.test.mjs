// Pruebas del cálculo de las gráficas de variable: `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  agrupar, calcularModelo, colorEscala, descripcionGrafica, HORA, lecturaCursor, limitesDe, marcasY, nivelDato,
  prepararPuntos, textoResumen, tramos,
} from './graficas.mjs'

const T0 = Date.UTC(2026, 11, 1, 0, 0, 0)
const punto = (h, prom, extra = {}) => ({ periodo: new Date(T0 + h * HORA).toISOString(), promedio: String(prom), minimo: String(prom - 1), maximo: String(prom + 1), muestras: 10, ...extra })
const serie = (horas, f = () => 20) => horas.map((h) => punto(h, f(h)))
const texto = (f, esDia) => (esDia ? `d${f.getDate()}` : `${f.getHours()}h`)
const umbral = { peligro_min: '10', advertencia_min: '16', advertencia_max: '26', peligro_max: '30' }

test('prepararPuntos descarta no numéricos y ordena', () => {
  const d = prepararPuntos([punto(2, 21), { periodo: 'x', promedio: '3' }, punto(1, 'NaN'), punto(0, 19)])
  assert.deepEqual(d.map((x) => x.prom), [19, 21])
  assert.equal(d[0].min, 18)
})

test('agrupar junta por tiempo y conserva extremos; no toca series cortas', () => {
  const d = prepararPuntos(serie([...Array(720).keys()], (h) => 20 + (h % 24)))
  const g = agrupar(d, 200, HORA)
  assert.ok(g.datos.length <= 200 && g.datos.length >= 100)
  assert.equal(g.intervalo, HORA * 4)
  assert.equal(Math.max(...g.datos.map((x) => x.max)), 44)
  assert.equal(agrupar(d.slice(0, 10), 200, HORA).datos.length, 10)
})

test('tramos corta en huecos de más de 1.5 intervalos', () => {
  const d = prepararPuntos(serie([0, 1, 2, 10, 11]))
  assert.deepEqual(tramos(d, HORA).map((s) => s.length), [3, 2])
})

test('resumen: promedio ponderado, mínimo y máximo reales; aire da pico', () => {
  const d = prepararPuntos([punto(0, 20, { muestras: 1 }), punto(1, 30, { muestras: 3 })])
  assert.equal(textoResumen('TEMP', d, '°C'), 'Prom 27.5 °C · mín 19.0 · máx 31.0')
  assert.equal(textoResumen('AIRE', d, 'ppm', 0), 'Prom 28 ppm · pico 31')
  assert.equal(textoResumen('HUM', [], '%HR'), 'Sin lecturas en este periodo')
})

test('marcasY da marcas redondas dentro del rango', () => {
  const { ticks } = marcasY(17.3, 24.9, 4)
  assert.ok(ticks.every((v) => v >= 17.3 && v <= 24.9))
  assert.ok(ticks.length >= 2 && ticks.length <= 5)
})

test('el eje se ajusta a los datos con margen y los datos caben', () => {
  const datos = prepararPuntos(serie([...Array(24).keys()], (h) => 20 + Math.sin(h / 4) * 2))
  const m = calcularModelo({ variable: 'TEMP', datos, intervalo: HORA, lim: limitesDe(umbral), ancho: 360, alto: 150, texto })
  assert.ok(m.mn < 18 && m.mx > 22)
  assert.ok(m.mx - m.mn < 8)
  for (const d of m.datos) assert.ok(d.x >= m.padL && d.x <= m.W - m.padR)
})

test('umbral fuera de vista va como píldora con flecha; dentro, línea', () => {
  const datos = prepararPuntos(serie([...Array(24).keys()], () => 20))
  const m = calcularModelo({ variable: 'TEMP', datos, intervalo: HORA, lim: limitesDe(umbral), ancho: 360, alto: 150, texto })
  assert.equal(m.lineas.length, 0)
  assert.deepEqual(m.pildoras.map((p) => p.texto).sort(), ['Peligro 10 ↓', 'Peligro 30 ↑'])
  const cerca = prepararPuntos(serie([...Array(24).keys()], (h) => 29 + (h % 3) * 0.4))
  const m2 = calcularModelo({ variable: 'TEMP', datos: cerca, intervalo: HORA, lim: limitesDe(umbral), ancho: 360, alto: 150, texto })
  assert.ok(m2.lineas.some((l) => l.tono === 'peligro'))
})

test('un hueco se comprime en un corte con su rótulo', () => {
  const datos = prepararPuntos(serie([...Array(6).keys(), ...Array(6).keys()].map((h, i) => (i < 6 ? h : h + 24 * 8))))
  const m = calcularModelo({ variable: 'HUM', datos, intervalo: HORA, lim: null, ancho: 360, alto: 150, texto })
  assert.equal(m.cortes.length, 1)
  assert.match(m.cortes[0].rotulo.texto, /^⋯ 8 días/)
  assert.ok(m.segs[1][0].x - m.segs[0].at(-1).x < 60)
  assert.equal(m.cortes[0].ms, 186 * HORA)
})

test('niveles por variable y texto del cursor', () => {
  const lim = limitesDe({ peligro_min: '0', advertencia_min: '0', advertencia_max: '800', peligro_max: '1200' })
  const d = { prom: 700, min: 600, max: 900 }
  assert.equal(nivelDato('AIRE', d, lim), 'warning')
  assert.equal(lecturaCursor('AIRE', d, lim, 'ppm', 0).texto, 'Pico 900 ppm · advertencia')
  assert.equal(nivelDato('TEMP', { prom: 21, min: 5, max: 40 }, limitesDe(umbral)), 'normal')
  assert.match(descripcionGrafica('TEMP', [{ prom: 31, min: 29, max: 32 }], limitesDe(umbral), '°C', 1), /último 31.0 °C \(peligro\)\. umbral 10–30 °C\./)
})

test('colorEscala ancla el color al valor del umbral', () => {
  const p = ['#000000', '#404040', '#808080', '#c0c0c0', '#ffffff']
  assert.equal(colorEscala(10, 10, 30, p), '#000000')
  assert.equal(colorEscala(20, 10, 30, p), '#808080')
  assert.equal(colorEscala(99, 10, 30, p), '#ffffff')
})
