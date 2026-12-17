import { precargar as precargarDatos } from '../../hooks/useDatos'
import * as alertasApi from '../../services/alertas'
import { pagina } from '../../utils/convertir'

export function precargar(usuario) {
  return precargarDatos(
    'alertas',
    async () => {
      const alertas = pagina(await alertasApi.lista())
      return { alertas: alertas.sort((a, b) => (a.fecha_hora < b.fecha_hora ? 1 : -1)) }
    },
    [usuario?.rol],
    { usuario },
  )
}
