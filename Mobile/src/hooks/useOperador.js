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
import * as lecturasApi from '../services/lecturas'
import { enLinea, pagina, UNIDAD } from '../utils/convertir'
import { esEncargadoDe } from '../utils/encargados.mjs'
import { cuando } from '../utils/formato'
import { alTerminarMantenimiento } from '../utils/mantenimiento.mjs'
import { CLAVES_DATOS } from '../utils/claveDatos.mjs'
import { useDatos } from './useDatos'

const VARIABLES = ['TEMP', 'HUM', 'AIRE']
const SIN_DATOS = { dispositivo: null, dispositivos: [], areas: [], area: null, lecturas: [], umbrales: [], alertas: [] }

// `ultimas-lecturas` solo mira los últimos 7 días: de un equipo que lleva más tiempo sin conexión llega
// vacía. Lo que falte se completa con la última lectura guardada (sin límite de fecha) y se marca
// `historica: true`; si no hay ninguna en toda la historia la variable sigue sin lectura. Cada elemento
// conserva la forma de `ultimas-lecturas`: { dispositivo, variable, unidad, valor, fecha_hora, recibida_en,
// sensor_modelo }.
async function completarLecturas(dispositivo, lecturas) {
  const faltan = VARIABLES.filter((v) => !lecturas.some((l) => l.variable === v))
  if (!faltan.length) return lecturas
  const ultimas = await Promise.all(faltan.map((v) => lecturasApi.ultimaLectura(dispositivo.num, v).catch(() => null)))
  const extra = ultimas.filter(Boolean).map((l) => ({
    dispositivo: dispositivo.num,
    variable: l.variable_codigo ?? l.variable,
    unidad: l.unidad ?? UNIDAD[l.variable_codigo ?? l.variable],
    valor: l.valor,
    fecha_hora: l.fecha_hora,
    recibida_en: l.recibida_en ?? l.fecha_hora,
    sensor_modelo: l.sensor_modelo ?? dispositivo.sensores?.find((x) => x.num === l.sensor_num)?.modelo ?? null,
    historica: true,
  }))
  return extra.length ? [...lecturas, ...extra] : lecturas
}

// Datos de la app: el dispositivo a la vista con su área, las últimas lecturas y umbrales, y las alertas.
// El operador ve los dispositivos de los que es encargado (pueden ser varios: elige entre ellos) y las
// alertas de todos ellos. Las demás cuentas eligen entre los dispositivos que les tocan (por defecto,
// uno del que sean encargadas o el primero de su área) y ven todas las alertas a su alcance, como en la web.
export async function cargarOperador(usuario, elegido) {
  if (!usuario?.organizacion) return SIN_DATOS
  const oper = usuario.rol === 'OPER'
  const todos = pagina(await dispositivosApi.lista())
  // La API ya limita al operador a sus dispositivos; se filtra igual por `encargados` (nunca por el
  // campo legado `operador`, que solo trae al primero).
  const propios = todos.filter((d) => esEncargadoDe(d, usuario.num))
  const dispositivos = oper && propios.length ? propios : todos
  const dispositivo =
    dispositivos.find((d) => d.num === elegido) ??
    propios[0] ??
    dispositivos.find((d) => !oper && d.area === usuario.area) ??
    dispositivos[0] ??
    null
  if (!dispositivo) return SIN_DATOS
  const nums = new Set(dispositivos.map((d) => d.num))
  // Todas las áreas (no solo la del equipo): el selector muestra el tipo y la descripción de cada
  // una, y los umbrales dicen si vienen del tipo del área o si se personalizaron.
  const [areas, lecturas, umbrales, alertas] = await Promise.all([
    organizacionesApi.areas().then((r) => r?.results ?? r ?? []).catch(() => []),
    dispositivosApi.ultimasLecturasAlcance({ dispositivo: dispositivo.num }).then((r) => completarLecturas(dispositivo, r)),
    umbralesApi.lista(dispositivo.num).then(pagina),
    alertasApi
      .lista({ page_size: 1000 })
      .then(pagina)
      .then((r) => (oper ? r.filter((a) => nums.has(a.dispositivo)) : r)),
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
// ¿La lectura es «la última registrada» y no una en vivo? Sí cuando se completó de la historia
// (`historica`) o cuando el equipo está sin conexión; un equipo en línea con lectura reciente, no.
export const esLecturaVieja = (lectura, dispositivo) => Boolean(lectura) && (lectura.historica === true || (Boolean(dispositivo) && !enLinea(dispositivo)))
// «Última lectura · 3 dic, 20:57» (hora local; «Hoy, 14:05» o «Ayer, 18:21» si es reciente).
export const textoUltimaLectura = (lectura) => `Última lectura · ${cuando(lectura?.fecha_hora, ', ')}`
export const umbralDe = (datos, variable) => datos?.umbrales.find((u) => u.variable === variable)
export const pendientesDe = (datos) => (datos?.alertas ?? []).filter((a) => a.estado === 'PENDIENTE')
