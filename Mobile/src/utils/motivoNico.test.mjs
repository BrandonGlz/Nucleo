// Pruebas del motivo de la burbuja de Nico: `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { etiquetaBurbuja, motivoNico, siguienteRespuesta, sinPrefijoNico } from './motivoNico.mjs'

const nombres = { TEMP: 'Temperatura', HUM: 'Humedad', AIRE: 'Calidad del aire' }
const nombreVariable = (v) => nombres[v] ?? v
const alerta = (num, extra = {}) => ({ num, estado: 'PENDIENTE', nivel: 'ADVERTENCIA', variable: 'TEMP', dispositivo_nombre: 'Núcleo T-02', ...extra })
const aviso = (num, titulo) => ({ num, tipo: 'NICO', leido: false, titulo })

test('sin motivo no hay burbuja', () => {
  assert.equal(motivoNico({}), null)
  assert.equal(motivoNico({ respuesta: 'ninguna', avisosNico: [], alertas: [] }), null)
})

test('prioridad: respuesta lista > en curso > aviso de Nico > alertas', () => {
  const todo = { avisosNico: [aviso(4, 'Nico AI de Núcleo A-01 se quedó sin conexión')], alertas: [alerta(1)], nombreVariable }
  assert.equal(motivoNico({ ...todo, respuesta: 'lista', turno: 2 }).tipo, 'lista')
  assert.equal(motivoNico({ ...todo, respuesta: 'curso', turno: 2 }).tipo, 'curso')
  assert.equal(motivoNico(todo).tipo, 'nico')
  assert.equal(motivoNico({ alertas: [alerta(1)], nombreVariable }).tipo, 'alertas')
})

test('textos cortos y específicos', () => {
  assert.equal(motivoNico({ respuesta: 'lista' }).texto, 'Nueva respuesta de Nico lista')
  assert.equal(motivoNico({ respuesta: 'curso' }).texto, 'Nico está respondiendo…')
  assert.equal(motivoNico({ respuesta: 'lista', fallo: true }).texto, 'Nico no pudo responder')
  assert.equal(motivoNico({ alertas: [alerta(1)], nombreVariable }).texto, 'Alerta pendiente: Núcleo T-02 · temperatura')
  assert.equal(
    motivoNico({ alertas: [alerta(1, { nivel: 'PELIGRO' }), alerta(2), alerta(3)], nombreVariable }).texto,
    '3 alertas pendientes · 1 crítica',
  )
  assert.equal(motivoNico({ alertas: [alerta(1), alerta(2)], nombreVariable }).texto, '2 alertas pendientes')
  assert.equal(
    motivoNico({ avisosNico: [aviso(4, 'Nico AI de Núcleo A-01 se quedó sin conexión')] }).texto,
    'Nico: Núcleo A-01 se quedó sin conexión',
  )
  assert.equal(
    motivoNico({ avisosNico: [aviso(4, 'Nico AI de A se quedó sin conexión'), aviso(9, 'Nico AI de B está disponible otra vez')] }).texto,
    'Nico: B está disponible otra vez · 1 más',
  )
  assert.equal(sinPrefijoNico('Otro aviso'), 'Otro aviso')
})

test('la clave solo cambia con un motivo nuevo', () => {
  const a = motivoNico({ alertas: [alerta(5), alerta(3)] })
  const b = motivoNico({ alertas: [alerta(3), alerta(5)] })
  assert.equal(a.clave, b.clave)
  assert.notEqual(motivoNico({ alertas: [alerta(5), alerta(8)] }).clave, a.clave)
  assert.notEqual(motivoNico({ respuesta: 'curso', turno: 1 }).clave, motivoNico({ respuesta: 'curso', turno: 2 }).clave)
})

test('etiqueta del lector de pantalla con lo pendiente', () => {
  assert.equal(etiquetaBurbuja(motivoNico({ respuesta: 'lista' }), 3), 'Nico AI: Nueva respuesta de Nico lista. 3 alertas pendientes')
  assert.equal(etiquetaBurbuja(motivoNico({ alertas: [alerta(1), alerta(2)] }), 2), 'Nico AI: 2 alertas pendientes')
  assert.equal(etiquetaBurbuja(null, 0), 'Nico AI')
})

test('estado de la respuesta: en curso, lista sin ver y vista', () => {
  const inicio = { respuesta: 'ninguna', turno: 0 }
  const curso = siguienteRespuesta(inicio, { pensando: true, visto: true })
  assert.deepEqual(curso, { respuesta: 'curso', turno: 1, fallo: false })
  // Llega con el chat a la vista: no queda nada pendiente.
  assert.equal(siguienteRespuesta(curso, { pensando: false, visto: true }).respuesta, 'ninguna')
  // Llega fuera del chat: queda lista hasta que se ve.
  const lista = siguienteRespuesta(curso, { pensando: false, visto: false })
  assert.equal(lista.respuesta, 'lista')
  assert.equal(siguienteRespuesta(lista, { pensando: false, visto: false }).respuesta, 'lista')
  assert.equal(siguienteRespuesta(lista, { pensando: false, visto: true }).respuesta, 'ninguna')
  assert.equal(siguienteRespuesta(inicio, { pensando: false, visto: false }), inicio)
})

test('respuesta con error: el globo dice que Nico no pudo responder y abre el chat igual', () => {
  const curso = siguienteRespuesta({ respuesta: 'ninguna', turno: 3 }, { pensando: true, visto: false })
  const error = siguienteRespuesta(curso, { pensando: false, visto: false, fallo: true })
  assert.deepEqual(error, { respuesta: 'lista', turno: 4, fallo: true })
  const m = motivoNico({ ...error, alertas: [alerta(1)], nombreVariable })
  assert.equal(m.tipo, 'lista')
  assert.equal(m.texto, 'Nico no pudo responder')
  assert.equal(etiquetaBurbuja(m, 1), 'Nico AI: Nico no pudo responder. 1 alerta pendiente')
  // Con el chat a la vista no queda nada pendiente, y la siguiente pregunta borra el error.
  assert.equal(siguienteRespuesta(curso, { pensando: false, visto: true, fallo: true }).respuesta, 'ninguna')
  assert.equal(siguienteRespuesta(error, { pensando: true, visto: false }).fallo, false)
})
