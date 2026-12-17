import { useEffect } from 'react'
import { useSesion } from '../context/SesionContext'
import { cargarNotifs } from '../services/avisosEnVivo'
import {
  cargarPerfilExtra,
  cargarSerieHistorico,
  cargarSeriesPanel,
  depsHistoricoSerie,
  depsPanelSerie,
} from '../services/consultas'
import { CLAVES_DATOS } from '../utils/claveDatos.mjs'
import { precargar } from './useDatos'
import { useOperador } from './useOperador'

// Al entrar (ya con la sesión y el dispositivo cargados) se adelantan en segundo plano los datos de
// las pestañas principales: Panel, Histórico, Alertas (dentro de `operador`) y Notificaciones
// (avisos y notificaciones de alertas en `avisosEnVivo`), además de los datos extra de Mi perfil.
// Se usan las mismas claves y dependencias que cada pantalla, así que al abrirla la caché se pinta
// al instante y el refresco en segundo plano no bloquea. No precarga detalles ni consultas que
// dependan de un toque (p. ej. 7 días del Panel o el detalle de una alerta).
export function PrecargaDatos() {
  const { usuario } = useSesion()
  const { datos: op, estado } = useOperador()

  useEffect(() => {
    if (!usuario) return
    precargar(CLAVES_DATOS.perfilExtra, () => cargarPerfilExtra(usuario), [usuario.num])
  }, [usuario])

  const dispositivo = op?.dispositivo
  const lecturas = op?.lecturas
  const alertas = op?.alertas

  useEffect(() => {
    if (!usuario || !dispositivo || estado === 'error') return
    const temp = (lecturas ?? []).find((l) => l.variable === 'TEMP')
    precargar(
      CLAVES_DATOS.panelSerie,
      () => cargarSeriesPanel(dispositivo, lecturas ?? []),
      depsPanelSerie(dispositivo),
    )
    precargar(
      CLAVES_DATOS.historicoSerie,
      () => cargarSerieHistorico(dispositivo, 'TEMP', '24h', null, temp),
      depsHistoricoSerie(dispositivo, 'TEMP', '24h', null),
    )
  }, [usuario, dispositivo, estado, lecturas])

  // Notificaciones de alerta para quienes no son ADMIN (el ADMIN ve todas las alertas en `operador`).
  const firma = alertas ? alertas.map((a) => a.num).join(',') : null
  useEffect(() => {
    if (!usuario?.organizacion || firma == null) return
    cargarNotifs(usuario.num, true, usuario.rol === 'ADMIN', firma)
  }, [usuario?.num, usuario?.organizacion, usuario?.rol, firma])
}
