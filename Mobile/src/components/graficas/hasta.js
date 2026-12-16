import { esAyer, esHoy, fechaCorta } from '../../utils/formato'

// Rótulo del periodo que termina en la última lectura guardada («hasta ayer», «hasta el 3 dic»), igual en
// el Panel y el Histórico. Vacío cuando el periodo termina ahora.
export const textoHasta = (iso) => (!iso ? '' : esHoy(iso) ? 'hasta hoy' : esAyer(iso) ? 'hasta ayer' : `hasta el ${fechaCorta(iso)}`)
