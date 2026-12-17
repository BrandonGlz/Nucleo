// Pruebas de encargados de dispositivo: `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  encargadosDe,
  esEncargadoDe,
  nombresEncargados,
  puedeEditarEncargados,
  resumenDispositivosAsignados,
} from './encargados.mjs'

const dispositivo = {
  num: 1,
  area: 10,
  encargados: [
    { num: 6, nombre: 'Luis Ortega', foto_url: null, rol: 'OPER' },
    { num: 3, nombre: 'Mariana Cruz', foto_url: '/fotos/3.webp', rol: 'SUPER' },
  ],
}
const usuario = (rol, area) => ({ rol, area })

test('encargadosDe lee solo encargados y no el operador legado', () => {
  assert.deepEqual(encargadosDe(dispositivo).map((e) => e.num), [6, 3])
  assert.deepEqual(encargadosDe({ num: 1, operador: 6, operador_nombre: 'Luis Ortega' }), [])
  assert.deepEqual(encargadosDe(null), [])
  assert.equal(esEncargadoDe(dispositivo, 6), true)
  assert.equal(esEncargadoDe(dispositivo, 7), false)
  assert.equal(nombresEncargados(dispositivo.encargados), 'Luis Ortega, Mariana Cruz')
})

test('permisos de encargados por rol y área', () => {
  assert.equal(puedeEditarEncargados(usuario('ADMIN', null), dispositivo), true)
  assert.equal(puedeEditarEncargados(usuario('SUPER', 10), dispositivo), true)
  assert.equal(puedeEditarEncargados(usuario('SUPER', 11), dispositivo), false)
  assert.equal(puedeEditarEncargados(usuario('ANALISTA', 10), dispositivo), false)
  assert.equal(puedeEditarEncargados(usuario('OPER', 10), dispositivo), false)
  assert.equal(puedeEditarEncargados(null, dispositivo), false)
})

test('resumen de dispositivos asignados: primero y +N', () => {
  assert.equal(resumenDispositivosAsignados([]), '')
  assert.equal(resumenDispositivosAsignados([{ nombre: 'Núcleo T-01' }]), 'Núcleo T-01')
  assert.equal(
    resumenDispositivosAsignados([{ nombre: 'Núcleo T-01' }, { nombre: 'Núcleo T-02' }, { nombre: 'Núcleo T-03' }]),
    'Núcleo T-01 +2',
  )
})
