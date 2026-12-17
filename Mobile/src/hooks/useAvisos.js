import AsyncStorage from '@react-native-async-storage/async-storage'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSesion } from '../context/SesionContext'
import * as alertasApi from '../services/alertas'
import * as avisosApi from '../services/avisos'
import {
  avisosActuales,
  cambiarAvisos,
  cambiarConteo,
  cargarNotifs,
  conteoActual,
  escucharAvisos,
  estadoAvisos,
  recargarAvisos,
  recargarConteo,
} from '../services/avisosEnVivo'
import { CLAVES_DATOS } from '../utils/claveDatos.mjs'
import { invalidar } from './useDatos'
import { useOperador } from './useOperador'

// Centro de avisos de la app (campana del Panel), con las mismas reglas que la web:
// - Alertas: ADMIN ve todas las alertas de su organización; los demás, sus notificaciones de
//   `/notificaciones/` (las que la API creó para su cuenta). Se cruzan con las alertas visibles.
// - Avisos del sistema y su conteo viven en services/avisosEnVivo, compartidos por Panel y
//   Notificaciones: marcar uno o todos se refleja en las dos pantallas al instante.
// Lo leído de una alerta viene de la API (`leida`, por persona); ya no se guarda en el teléfono.
// Se borran las claves de la versión anterior para no dejar datos viejos.
const SIN_FILAS = []
AsyncStorage.multiRemove(['nucleo.avisosVistos', 'nucleo.avisosLeidos']).catch(() => {})

export function useAvisos() {
  const { usuario } = useSesion()
  const { estado: estadoOperador, datos } = useOperador()
  const [compartido, setCompartido] = useState(estadoAvisos)
  const admin = usuario?.rol === 'ADMIN'
  const alertas = datos?.alertas
  const filasNotifs = compartido.notifs.usuario === usuario?.num ? compartido.notifs.filas : SIN_FILAS
  const avisosSinLeer = compartido.conteo
  // Solo cambia cuando aparece o desaparece una alerta; el sondeo de 30 s no repite la notificación.
  const firmaAlertas = (alertas ?? []).map((a) => a.num).join(',')

  useEffect(() => {
    const dejar = escucharAvisos(setCompartido)
    recargarAvisos()
    return dejar
  }, [])

  // El ADMIN no pide `/notificaciones/`; los demás la piden una vez por cuenta y conjunto de alertas.
  useEffect(() => {
    // Sin la lista de alertas todavía no se puede cruzar la notificación; se pide una sola vez
    // cuando llega y se reutiliza mientras la firma no cambie.
    if (!alertas) return
    cargarNotifs(usuario?.num, Boolean(usuario?.organizacion), admin, firmaAlertas)
  }, [alertas, usuario?.organizacion, usuario?.num, admin, firmaAlertas])

  const deAlertas = useMemo(() => {
    const visibles = alertas ?? []
    const porNum = new Map(visibles.map((a) => [a.num, a]))
    // La API ya dice si esa persona la leyó; el orden de la notificación solo pone la fecha.
    const origen = admin
      ? visibles.map((a) => ({ id: `a-${a.num}`, alerta: a.num, fecha: a.fecha_hora }))
      : filasNotifs.map((n) => ({ id: `n-${n.num}`, alerta: n.alerta, fecha: n.fecha_envio }))
    return origen
      .map((n) => {
        const a = porNum.get(n.alerta)
        if (!a) return null
        return {
          id: n.id,
          tipo: 'ALERTA',
          fecha: n.fecha,
          alerta: a,
          nuevo: !a.leida,
        }
      })
      .filter(Boolean)
  }, [alertas, filasNotifs, admin])

  const deSistema = useMemo(
    () =>
      compartido.avisos.map((v) => ({
        id: `v-${v.num}`,
        tipo: 'aviso',
        fecha: v.fecha_hora,
        aviso: v,
        nuevo: !v.leido,
      })),
    [compartido.avisos],
  )
  const lista = useMemo(
    () => [...deAlertas, ...deSistema].sort((x, y) => (x.fecha < y.fecha ? 1 : -1)),
    [deAlertas, deSistema],
  )
  const sinLeer = useMemo(
    () => deAlertas.filter((x) => x.nuevo).length + avisosSinLeer,
    [deAlertas, avisosSinLeer],
  )

  // Los avisos se marcan de inmediato; las alertas se marcan en la API y se invalida `operador`
  // para que las alertas montadas se refresquen en silencio.
  const marcarLeido = useCallback((x) => {
    if (!x?.nuevo) return
    if (x.aviso) {
      cambiarAvisos(avisosActuales().map((v) => (v.num === x.aviso.num ? { ...v, leido: true } : v)))
      cambiarConteo(conteoActual() - 1)
      avisosApi
        .marcarLeidos([x.aviso.num])
        .then(recargarConteo)
        .catch(recargarConteo)
    } else {
      alertasApi
        .marcarLeidas([x.alerta.num])
        .then(() => invalidar(CLAVES_DATOS.operador))
        .catch(() => {})
    }
  }, [])

  const marcarTodo = useCallback(() => {
    if (avisosActuales().some((v) => !v.leido)) {
      cambiarAvisos(avisosActuales().map((v) => ({ ...v, leido: true })))
      avisosApi.marcarLeidos().catch(recargarConteo)
    }
    cambiarConteo(0)
    alertasApi
      .marcarLeidas()
      .then(() => invalidar(CLAVES_DATOS.operador))
      .catch(() => {})
  }, [])

  // Antes de la primera respuesta (alertas, avisos, conteo y notificaciones) no se muestra «0 sin
  // leer» ni un vacío falso: las pantallas pintan su esqueleto con `cargando`.
  const necesitaNotifs = Boolean(usuario?.organizacion) && !admin
  const cargando =
    (estadoOperador === 'cargando' && !datos) ||
    !compartido.listaCargada ||
    !compartido.conteoCargado ||
    (necesitaNotifs && !compartido.notifs.cargada)

  return { avisos: lista, sinLeer, marcarLeido, marcarTodo, cargando }
}
