import { createContext, createElement, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { usePreferencias } from '../context/PreferenciasContext'
import * as alertasApi from '../services/alertas'
import { agregarAviso, olvidarAvisos, recargarAvisos } from '../services/avisosEnVivo'
import * as dispositivosApi from '../services/dispositivos'
import * as organizacionesApi from '../services/organizaciones'
import { avisarAlerta, marcarCanal, preparar } from '../services/notificaciones'
import { escucharPanel } from '../services/tiempoReal'
import * as umbralesApi from '../services/umbrales'
import { pagina } from '../utils/convertir'
import { alTerminarMantenimiento } from '../utils/mantenimiento.mjs'
import { CLAVES_DATOS } from '../utils/claveDatos.mjs'
import { useDatos } from './useDatos'

const SIN_DATOS = { dispositivo: null, dispositivos: [], areas: [], area: null, lecturas: [], umbrales: [], alertas: [] }

// Datos de la app: el dispositivo a la vista con su área, las últimas lecturas y umbrales, y las alertas.
// El operador ve su dispositivo asignado y sus alertas. Las demás cuentas eligen entre los dispositivos
// que les tocan (por defecto, el primero de su área) y ven todas las alertas a su alcance, como en la web.
export async function cargarOperador(usuario, elegido) {
  if (!usuario?.organizacion) return SIN_DATOS
  const oper = usuario.rol === 'OPER'
  const todos = pagina(await dispositivosApi.lista())
  const propios = todos.filter((d) => d.operador === usuario.num)
  const dispositivos = oper && propios.length ? propios : todos
  const dispositivo =
    dispositivos.find((d) => d.num === elegido) ??
    propios[0] ??
    dispositivos.find((d) => !oper && d.area === usuario.area) ??
    dispositivos[0] ??
    null
  if (!dispositivo) return SIN_DATOS
  // Todas las áreas (no solo la del equipo): el selector muestra el tipo y la descripción de cada
  // una, y los umbrales dicen si vienen del tipo del área o si se personalizaron.
  const [areas, lecturas, umbrales, alertas] = await Promise.all([
    organizacionesApi.areas().then((r) => r?.results ?? r ?? []).catch(() => []),
    dispositivosApi.ultimasLecturasAlcance({ dispositivo: dispositivo.num }),
    umbralesApi.lista(dispositivo.num).then(pagina),
    oper
      ? alertasApi.lista({ dispositivo: dispositivo.num }).then((r) => pagina(r).filter((a) => a.dispositivo === dispositivo.num))
      : alertasApi.lista({ page_size: 1000 }).then(pagina),
  ])
  const area = areas.find((a) => a.num === dispositivo.area) ?? null
  return { dispositivo, dispositivos, areas, area, lecturas, umbrales, alertas }
}

// Con la app al frente: canal en vivo (alertas y estados al momento) y consulta de respaldo cada
// 30 s. En segundo plano se cierra el canal y se deja de consultar; los avisos llegan entonces por push.
const CADA_MS = 30000

// Una sola consulta para todas las pestañas. `elegir(num)` cambia el dispositivo a la vista (Inicio
// y Mediciones lo comparten).
const OperadorContext = createContext(null)
export function OperadorProvider({ usuario, children }) {
  const [elegido, elegir] = useState(null)
  const [alFrente, setAlFrente] = useState(AppState.currentState !== 'background')
  const { prefs } = usePreferencias()
  const valor = useDatos(() => cargarOperador(usuario, elegido), [usuario?.num, elegido], {
    clave: CLAVES_DATOS.operador,
    cadaMs: CADA_MS,
    activo: alFrente,
  })

  const { refrescar } = valor
  useEffect(() => {
    let antes = AppState.currentState === 'active'
    const sub = AppState.addEventListener('change', (estado) => {
      const frente = estado === 'active'
      if (frente && !antes) {
        refrescar() // al volver, datos al día sin esperar al sondeo
        recargarAvisos()
      }
      antes = frente
      setAlFrente(frente)
    })
    return () => sub.remove()
  }, [refrescar])

  // El último estado de las preferencias, para el canal sin reabrirlo en cada cambio.
  const avisos = useRef(prefs)
  useEffect(() => {
    avisos.current = prefs
  }, [prefs])
  useEffect(() => {
    preparar().catch(() => {})
  }, [])
  // Avisos de la campana de esta cuenta (los de otra cuenta se olvidan al cambiar o salir).
  useEffect(() => {
    if (!usuario?.organizacion) return undefined
    recargarAvisos()
    const dejar = alTerminarMantenimiento(recargarAvisos)
    return () => {
      dejar()
      olvidarAvisos()
    }
  }, [usuario?.num, usuario?.organizacion])
  useEffect(() => {
    if (!alFrente || !usuario?.organizacion) return undefined
    marcarCanal(true)
    const cerrar = escucharPanel((evento) => {
      // Un aviso de la campana se agrega tal cual llega, sin notificación (no es una alerta).
      if (evento.tipo === 'aviso.nuevo') {
        agregarAviso(evento.aviso ?? evento.datos)
        return
      }
      refrescar()
      // La API ya filtra los eventos por el alcance del usuario.
      if (evento.tipo === 'alerta.nueva' && avisos.current.push) {
        avisarAlerta(evento.datos, { sonido: avisos.current.sonido }).catch(() => {})
      }
    })
    return () => {
      marcarCanal(false)
      cerrar()
    }
  }, [alFrente, usuario?.organizacion, refrescar])

  // Mismo objeto mientras los datos no cambien: las pestañas no se redibujan con cada consulta de fondo.
  const valorCtx = useMemo(() => ({ ...valor, elegir }), [valor])
  return createElement(OperadorContext.Provider, { value: valorCtx }, children)
}
export const useOperador = () => useContext(OperadorContext)

export const lecturaDe = (datos, variable) => datos?.lecturas.find((l) => l.variable === variable)
export const umbralDe = (datos, variable) => datos?.umbrales.find((u) => u.variable === variable)
export const pendientesDe = (datos) => (datos?.alertas ?? []).filter((a) => a.estado === 'PENDIENTE')
