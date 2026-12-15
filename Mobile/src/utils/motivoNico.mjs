// Motivo por el que se muestra la burbuja de Nico y el texto de su globo. La burbuja solo aparece
// cuando hay algo que atender; con varios motivos manda el primero de PRIORIDAD. La web aplica la
// misma regla en FrontEnd/src/components/BurbujaNico.jsx (mismos textos y prioridad).

// respuesta lista > respuesta en curso > aviso de Nico sin leer > alertas pendientes
export const PRIORIDAD = ['lista', 'curso', 'nico', 'alertas']

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
const mayor = (filas) => filas.reduce((m, f) => Math.max(m, Number(f.num) || 0), 0)

// «Nico AI de Núcleo A-01 se quedó sin conexión» → «Núcleo A-01 se quedó sin conexión»: el globo
// ya empieza con «Nico:».
export const sinPrefijoNico = (titulo) => String(titulo ?? '').replace(/^Nico AI( de)?\s+/i, '').trim()

// `respuesta`: 'curso' (Nico responde), 'lista' (llegó y no se ha visto) o 'ninguna'; `turno`
// distingue una pregunta de la siguiente y `fallo` dice que lo que llegó fue un error (Nico no
// pudo contestar). `avisosNico`: avisos NICO sin leer. `alertas`: alertas
// pendientes en el alcance. `nombreVariable(codigo)`: «Temperatura» para «TEMP».
// Devuelve null (sin burbuja) o { tipo, clave, texto }: `clave` cambia solo con un motivo nuevo, y
// es lo que decide si el globo vuelve a salir.
export function motivoNico({ respuesta = 'ninguna', turno = 0, fallo = false, avisosNico = [], alertas = [], nombreVariable = (v) => v } = {}) {
  if (respuesta === 'lista')
    return { tipo: 'lista', clave: `lista:${turno}`, texto: fallo ? 'Nico no pudo responder' : 'Nueva respuesta de Nico lista' }
  if (respuesta === 'curso') return { tipo: 'curso', clave: `curso:${turno}`, texto: 'Nico está respondiendo…' }
  if (avisosNico.length) {
    const reciente = [...avisosNico].sort((a, b) => (Number(b.num) || 0) - (Number(a.num) || 0))[0]
    const otros = avisosNico.length - 1
    return {
      tipo: 'nico',
      clave: `nico:${mayor(avisosNico)}`,
      texto: `Nico: ${sinPrefijoNico(reciente.titulo) || 'tienes un aviso nuevo'}${otros ? ` · ${otros} más` : ''}`,
    }
  }
  if (alertas.length) {
    let texto
    if (alertas.length === 1) {
      const a = alertas[0]
      const variable = String(nombreVariable(a.variable) ?? a.variable ?? '').toLowerCase()
      texto = `Alerta pendiente: ${[a.dispositivo_nombre, variable].filter(Boolean).join(' · ')}`
    } else {
      const criticas = alertas.filter((a) => a.nivel === 'PELIGRO').length
      texto = `${plural(alertas.length, 'alerta pendiente', 'alertas pendientes')}${criticas ? ` · ${plural(criticas, 'crítica', 'críticas')}` : ''}`
    }
    return { tipo: 'alertas', clave: `alertas:${mayor(alertas)}`, texto }
  }
  return null
}

// Etiqueta de la burbuja para el lector de pantalla: el motivo y, si no es ese, lo pendiente.
export function etiquetaBurbuja(motivo, pendientes) {
  const base = motivo ? `Nico AI: ${motivo.texto}` : 'Nico AI'
  if (!pendientes || motivo?.tipo === 'alertas') return base
  return `${base}. ${plural(pendientes, 'alerta pendiente', 'alertas pendientes')}`
}

// Transición del estado de la respuesta cuando Nico empieza o termina de responder. `visto`: el
// chat está a la vista (la respuesta no queda pendiente de ver); `fallo`: terminó con un error.
export function siguienteRespuesta(actual, { pensando, visto, fallo = false }) {
  if (pensando) return { respuesta: 'curso', turno: actual.turno + 1, fallo: false }
  if (actual.respuesta === 'curso') return { ...actual, respuesta: visto ? 'ninguna' : 'lista', fallo }
  if (actual.respuesta === 'lista' && visto) return { ...actual, respuesta: 'ninguna' }
  return actual
}
