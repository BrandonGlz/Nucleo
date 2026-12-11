// Pruebas del estado de mantenimiento: `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  alTerminarMantenimiento,
  cambiarFase,
  conMantenimiento,
  escucharMantenimiento,
  esMantenimiento,
  estadoMantenimiento,
  iniciarMantenimiento,
  mantenimientoActivo,
  terminarMantenimiento,
  vueltaMantenimiento,
} from './mantenimiento.mjs'

const r = (status, headers = {}) => ({ status, headers: new Headers(headers) })
const pausa = () => new Promise((listo) => setTimeout(listo, 5))

test('solo el 503 con la cabecera es mantenimiento, sin distinguir mayúsculas', () => {
  assert.equal(esMantenimiento(r(503, { 'X-Mantenimiento': '1' })), true)
  assert.equal(esMantenimiento({ status: 503, headers: { 'x-mantenimiento': '1' } }), true)
  assert.equal(esMantenimiento({ status: 503, headers: { 'X-MANTENIMIENTO': '1' } }), true)
  assert.equal(esMantenimiento(r(503)), false)
  assert.equal(esMantenimiento(r(502, { 'X-Mantenimiento': '1' })), false)
  assert.equal(esMantenimiento(undefined), false)
})

test('varias peticiones abren un solo aviso, esperan y se repiten al terminar', async () => {
  let avisos = 0
  let fines = 0
  let arriba = false
  const dejar = [escucharMantenimiento(() => avisos++), alTerminarMantenimiento(() => fines++)]
  const enviar = async () => (arriba ? r(200) : r(503, { 'x-mantenimiento': '1' }))
  let listas = 0
  const todas = [1, 2, 3].map(() => conMantenimiento(enviar).then((x) => ((listas += 1), x)))
  await pausa()
  assert.equal(mantenimientoActivo(), true)
  assert.equal(avisos, 1)
  assert.equal(listas, 0)
  arriba = true
  terminarMantenimiento()
  assert.deepEqual((await Promise.all(todas)).map((x) => x.status), [200, 200, 200])
  assert.equal(fines, 1)
  dejar.forEach((f) => f())
})

test('una respuesta tardía del mantenimiento anterior no lo reabre', () => {
  const antes = vueltaMantenimiento()
  iniciarMantenimiento(antes)
  terminarMantenimiento()
  iniciarMantenimiento(antes)
  assert.equal(mantenimientoActivo(), false)
})

test('la fase solo cambia con el aviso abierto y cada aviso empieza de cero', () => {
  cambiarFase('sigue')
  assert.equal(estadoMantenimiento().fase, 'aviso')
  iniciarMantenimiento()
  cambiarFase('sigue')
  assert.equal(estadoMantenimiento().fase, 'sigue')
  terminarMantenimiento()
  iniciarMantenimiento()
  assert.equal(estadoMantenimiento().fase, 'aviso')
  terminarMantenimiento()
})

test('cancelar una petición en espera la rechaza con AbortError', async () => {
  iniciarMantenimiento()
  const control = new AbortController()
  const espera = conMantenimiento(async () => r(200), control.signal)
  control.abort()
  await assert.rejects(espera, { name: 'AbortError' })
  terminarMantenimiento()
})
