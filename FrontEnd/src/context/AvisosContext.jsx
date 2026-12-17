import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useSesion } from './SesionContext'
import * as alertasApi from '../services/alertas'
import * as avisosApi from '../services/avisos'
import { EVENTO, escucharPanel } from '../services/tiempoReal'
import { limiteAlerta, NIVEL_ALERTA, pagina, TIPOS_NOTIFICACION, TONO_NIVEL, tituloAlerta, valorAlerta } from '../utils/convertir'

const AvisosContext = createContext(null)
// Clave de la versión anterior: las alertas leídas vivían en este navegador. Ahora las guarda
// la API por persona; se envía una vez lo guardado y se borra.
const CLAVE_LEIDAS_VIEJA = 'nucleo.notificaciones.leidas'
// Avisos por página: la campana y /notificaciones cargan la primera y piden más con «Cargar más».
const AVISOS_POR_PAGINA = 50

// Los avisos llevan su propia clave para no chocar con los números de las notificaciones de alertas.
const claveAviso = (num) => `v${num}`

// Avisos de reporte anteriores a la Etapa 26 guardaban «/reportes» sin folio; el título
// («Reporte 91 listo», «Reporte programado 91 enviado») sí lo trae.
function rutaDeAviso(v, porTipo) {
  const ruta = v.ruta || porTipo
  if (v.tipo !== 'REPORTE' || /[?&]reporte=\d+/.test(ruta)) return ruta
  const num = Number(/\bReporte (?:programado )?(\d+)/.exec(v.titulo ?? '')?.[1])
  return num ? `/reportes?reporte=${num}` : ruta
}

// Lo leído de una alerta viene de la API en `leida` (por persona); ya no se guarda aquí.
// Alertas pendientes (contador del menú) y notificaciones del usuario (campana y su pantalla):
// las de alertas de medición más los avisos de dispositivos, usuarios, reportes y Nico AI, en una
// sola lista de la más reciente a la más vieja.
// El administrador ve como notificación cada alerta de su organización, aunque el aviso por correo
// le llegue al supervisor del área.
export function AvisosProvider({ children }) {
  const { usuario } = useSesion()
  const todas = usuario?.rol === 'ADMIN'
  const conOrganizacion = Boolean(usuario?.organizacion)
  const [alertas, setAlertas] = useState([])
  const [notifs, setNotifs] = useState([])
  const [avisos, setAvisos] = useState([])
  // Paginación de GET /avisos/: última página cargada, total y si hay más; el contador sin leer
  // viene de GET /avisos/conteo/ (cuenta también los que aún no se cargan).
  const [paginaAvisos, setPaginaAvisos] = useState({ num: 1, total: 0, hayMas: false, cargando: false })
  const [avisosSinLeer, setAvisosSinLeer] = useState(0)
  // Números de los avisos ya cargados, para no contar dos veces uno que llega en vivo repetido.
  const numsAvisos = useRef(new Set())
  useEffect(() => {
    numsAvisos.current = new Set(avisos.map((v) => v.num))
  }, [avisos])
  const [cargado, setCargado] = useState(false)
  const [pendienteVieja] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(CLAVE_LEIDAS_VIEJA)) || []
    } catch {
      return []
    }
  })
  const migrada = useRef(false)
  const [vuelta, setVuelta] = useState(0)

  useEffect(() => {
    if (!conOrganizacion) return undefined
    let vivo = true
    // Por separado: si una de las dos fuentes falla, la otra sigue mostrándose.
    Promise.all([alertasApi.lista(), alertasApi.notificaciones()])
      .then(([a, n]) => {
        if (!vivo) return
        setAlertas(pagina(a))
        setNotifs(pagina(n))
        setCargado(true)
      })
      // Aun con error se da por cargado: la bandeja muestra lo que haya en vez de un esqueleto eterno.
      .catch(() => vivo && setCargado(true))
    avisosApi
      .lista({ page_size: AVISOS_POR_PAGINA })
      .then((v) => {
        if (!vivo) return
        const filas = pagina(v)
        setAvisos(filas)
        setPaginaAvisos({ num: 1, total: v?.count ?? filas.length, hayMas: Boolean(v?.next), cargando: false })
      })
      .catch(() => {})
    avisosApi
      .conteo()
      .then((c) => vivo && setAvisosSinLeer(c?.no_leidos ?? 0))
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [vuelta, conOrganizacion])

  const recargar = useCallback(() => setVuelta((v) => v + 1), [])

  // Siguiente página de avisos. Los que llegaron en vivo desplazan las páginas, así que se
  // descartan los repetidos por número.
  const cargarMas = useCallback(() => {
    if (!paginaAvisos.hayMas || paginaAvisos.cargando) return
    const num = paginaAvisos.num + 1
    setPaginaAvisos((p) => ({ ...p, cargando: true }))
    avisosApi
      .lista({ page_size: AVISOS_POR_PAGINA, page: num })
      .then((v) => {
        const filas = pagina(v)
        setAvisos((lista) => {
          const vistos = new Set(lista.map((a) => a.num))
          return [...lista, ...filas.filter((a) => !vistos.has(a.num))]
        })
        setPaginaAvisos({ num, total: v?.count ?? 0, hayMas: Boolean(v?.next), cargando: false })
      })
      .catch(() => setPaginaAvisos((p) => ({ ...p, cargando: false })))
  }, [paginaAvisos])

  // Canal en vivo: una alerta nueva o resuelta vuelve a pedir todo; un aviso nuevo se agrega
  // tal cual llega (sin sonido: solo las alertas críticas suenan).
  useEffect(() => {
    if (!conOrganizacion) return undefined
    const cerrar = escucharPanel()
    const alEvento = (e) => {
      const tipo = e.detail?.tipo
      if (tipo?.startsWith('alerta.')) recargar()
      else if (tipo === 'aviso.nuevo' && e.detail.aviso) {
        const nuevo = e.detail.aviso
        if (!numsAvisos.current.has(nuevo.num)) {
          setPaginaAvisos((p) => ({ ...p, total: p.total + 1 }))
          if (!nuevo.leido) setAvisosSinLeer((n) => n + 1)
        }
        setAvisos((lista) => [nuevo, ...lista.filter((v) => v.num !== nuevo.num)])
      }
    }
    window.addEventListener(EVENTO, alEvento)
    return () => {
      window.removeEventListener(EVENTO, alEvento)
      cerrar()
    }
  }, [recargar, conOrganizacion])

  const notificaciones = useMemo(() => {
    const porNum = new Map(alertas.map((a) => [a.num, a]))
    const origen = todas ? alertas.map((a) => ({ num: `a${a.num}`, alerta: a.num, fecha_envio: a.fecha_hora })) : notifs
    const deAlertas = origen
      .map((n) => {
        const a = porNum.get(n.alerta)
        if (!a) return null
        return {
          num: n.num,
          tipo: 'ALERTA',
          alerta: a,
          titulo: tituloAlerta(a),
          meta: `${a.dispositivo_nombre} · ${valorAlerta(a)} (${limiteAlerta(a)})`,
          fecha: n.fecha_envio,
          nivel: a.nivel,
          ...NIVEL_ALERTA[a.nivel],
          ruta: '/alertas',
          leida: Boolean(a.leida),
        }
      })
      .filter(Boolean)
    const deAvisos = avisos.map((v) => {
      const tipo = TIPOS_NOTIFICACION[v.tipo] ?? { icon: 'info', ruta: '/panel' }
      return {
        num: claveAviso(v.num),
        tipo: v.tipo,
        aviso: v.num,
        titulo: v.titulo,
        meta: v.detalle,
        fecha: v.fecha_hora,
        nivel: v.nivel,
        icon: tipo.icon,
        tone: TONO_NIVEL[v.nivel] ?? 'neutral',
        ruta: rutaDeAviso(v, tipo.ruta),
        leida: Boolean(v.leido),
      }
    })
    return [...deAlertas, ...deAvisos].sort((x, y) => (x.fecha < y.fecha ? 1 : -1))
  }, [alertas, notifs, avisos, todas])

  // Envía una sola vez lo que la versión anterior guardaba en este navegador. Los ids `a…`
  // del ADMIN ya son la alerta; los `n…` se cruzan con las notificaciones cargadas.
  useEffect(() => {
    if (migrada.current || !cargado) return
    migrada.current = true
    try {
      localStorage.removeItem(CLAVE_LEIDAS_VIEJA)
    } catch {
      // Sin almacenamiento no hay nada que borrar.
    }
    if (!pendienteVieja.length) return
    const porNotificacion = new Map(
      notificaciones
        .filter((n) => n.aviso == null)
        .map((n) => [String(n.num), n.alerta?.num ?? n.alerta]),
    )
    const nums = [
      ...new Set(
        pendienteVieja
          .map((id) => {
            const texto = String(id)
            return texto.startsWith('a') ? Number(texto.slice(1)) : porNotificacion.get(texto)
          })
          .filter(Boolean),
      ),
    ]
    if (nums.length) alertasApi.marcarLeidas(nums).then(recargar).catch(() => {})
  }, [cargado, notificaciones, pendienteVieja, recargar])

  // Sin `nums` marca todas: las alertas en la API y los avisos en la API.
  const marcarLeidas = useCallback(
    (nums) => {
      const lista = nums ?? notificaciones.map((x) => x.num)
      const seleccion = new Set(lista)
      const alertasMarcar = new Set(
        notificaciones
          .filter((n) => n.aviso == null && seleccion.has(n.num))
          .map((n) => n.alerta?.num ?? n.alerta),
      )
      const avisosMarcar = new Set(
        notificaciones
          .filter((n) => n.aviso != null && seleccion.has(n.num))
          .map((n) => n.aviso),
      )
      if (nums && !alertasMarcar.size && !avisosMarcar.size) return
      if (!nums || alertasMarcar.size) {
        setAlertas((actual) =>
          actual.map((a) => (!nums || alertasMarcar.has(a.num) ? { ...a, leida: true } : a)),
        )
        alertasApi
          .marcarLeidas(nums ? [...alertasMarcar] : undefined)
          .catch(() => {})
      }
      if (!nums || avisosMarcar.size) {
        // Se marca de inmediato en pantalla; si la API falla, la siguiente recarga lo corrige.
        // Sin `nums` también se marcan los avisos que aún no se cargan (la API marca todos).
        const sinLeer = avisos.filter((v) => !v.leido && (!nums || avisosMarcar.has(v.num))).length
        setAvisos((vs) =>
          vs.map((v) => (!nums || avisosMarcar.has(v.num) ? { ...v, leido: true } : v)),
        )
        setAvisosSinLeer((n) => (nums ? Math.max(0, n - sinLeer) : 0))
        avisosApi
          .marcarLeidos(nums ? [...avisosMarcar] : undefined)
          .then(() => avisosApi.conteo())
          .then((c) => setAvisosSinLeer(c?.no_leidos ?? 0))
          .catch(() => {})
      }
    },
    [notificaciones, avisos],
  )

  const valor = useMemo(
    () => ({
      alertas,
      // Falso hasta que llegó la primera respuesta de /alertas/.
      cargado,
      pendientes: alertas.filter((a) => a.estado === 'PENDIENTE'),
      notificaciones,
      // Las de alertas se cuentan aquí; las de avisos, con el conteo de la API.
      noLeidas: notificaciones.filter((n) => !n.leida && n.aviso == null).length + avisosSinLeer,
      // Total de notificaciones (incluye los avisos aún sin cargar) y paginación de los avisos.
      total: notificaciones.filter((n) => n.aviso == null).length + Math.max(paginaAvisos.total, avisos.length),
      hayMas: paginaAvisos.hayMas,
      cargandoMas: paginaAvisos.cargando,
      cargarMas,
      marcarLeidas,
      recargar,
    }),
    [alertas, cargado, notificaciones, avisos.length, avisosSinLeer, paginaAvisos, cargarMas, marcarLeidas, recargar],
  )
  return <AvisosContext.Provider value={valor}>{children}</AvisosContext.Provider>
}

// Otro origen de avisos con la misma forma (la consola de administración da los de seguridad).
// `campana: true` muestra la campana aunque la sesión sea del administrador de plataforma.
export function ProveedorAvisos({ valor, children }) {
  return <AvisosContext.Provider value={valor}>{children}</AvisosContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAvisos = () => useContext(AvisosContext)
