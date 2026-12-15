import { createContext, useContext, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAgente } from './AgenteContext'
import { useAvisos } from './AvisosContext'
import { useSesion } from './SesionContext'
import { modulos, puedeVer } from '../features'
import { useEsMovil, useMenuMovil } from '../hooks/useMenuMovil'
import { VARIABLE } from '../utils/convertir'

// Pregunta que la burbuja deja enviada al abrir Nico por alertas pendientes. La app usa la misma
// para que las dos pantallas se vean iguales (acuerdo con Enlace, Etapa 29).
export const PREGUNTA_ALERTAS = 'Resume mis alertas pendientes'

// Se busca al usar (no al cargar el módulo): features/index importa este contexto y leerlo aquí
// daría un import circular.
const moduloAgente = () => modulos.find((m) => m.ruta === '/agente')
// Milisegundos que el globo queda a la vista antes de ocultarse solo.
const GLOBO_MS = 6000

// Motivo de la burbuja y texto de su globo. Misma regla y textos que la app
// (Mobile/src/utils/motivoNico.mjs): respuesta lista > respuesta en curso > aviso de Nico sin
// leer > alertas pendientes. `clave` cambia solo con un motivo nuevo (decide si sale el globo).
// `fallo`: lo que llegó fue un error (el globo dice «Nico no pudo responder»).
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
const mayor = (filas) => filas.reduce((m, f) => Math.max(m, Number(f.num) || 0), 0)
const sinPrefijoNico = (titulo) => String(titulo ?? '').replace(/^Nico AI( de)?\s+/i, '').trim()
function motivoNico({ respuesta, turno, fallo, avisosNico, alertas }) {
  if (respuesta === 'lista')
    return { tipo: 'lista', clave: `lista:${turno}`, fallo: Boolean(fallo), texto: fallo ? 'Nico no pudo responder' : 'Nueva respuesta de Nico lista' }
  if (respuesta === 'curso') return { tipo: 'curso', clave: `curso:${turno}`, texto: 'Nico está respondiendo…' }
  if (avisosNico.length) {
    const reciente = [...avisosNico].sort((a, b) => b.num - a.num)[0]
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
      const variable = String(VARIABLE[a.variable]?.etiqueta ?? a.variable ?? '').toLowerCase()
      texto = `Alerta pendiente: ${[a.dispositivo_nombre, variable].filter(Boolean).join(' · ')}`
    } else {
      const criticas = alertas.filter((a) => a.nivel === 'PELIGRO').length
      texto = `${plural(alertas.length, 'alerta pendiente', 'alertas pendientes')}${criticas ? ` · ${plural(criticas, 'crítica', 'críticas')}` : ''}`
    }
    return { tipo: 'alertas', clave: `alertas:${mayor(alertas)}`, texto }
  }
  return null
}


// Qué muestra Nico fuera de su pantalla (burbuja flotante en la web chica, ícono del encabezado en
// escritorio). Vive en el marco (MainLayout) para que sea un solo estado: la respuesta pendiente, el
// motivo vigente y el globo corto, que sale con cada motivo nuevo y se oculta solo a los 6 s. Las
// consolas no lo montan: ahí `useNico()` es null y no se pinta nada.
const NicoContext = createContext(null)
export const useNico = () => useContext(NicoContext)

export function NicoProvider({ children }) {
  const { usuario, rol } = useSesion()
  const { pendientes, notificaciones, marcarLeidas } = useAvisos()
  const { pensando, conv } = useAgente()
  const { abierto } = useMenuMovil()
  const movil = useEsMovil()
  const ubicacion = useLocation()
  const navegar = useNavigate()
  const enAgente = ubicacion.pathname.startsWith('/agente')

  // Estado de la respuesta: 'curso' mientras Nico responde; 'lista' si llegó fuera de su pantalla,
  // hasta que se abre. La conversación vive en AgenteContext, así que llega aunque se cambie de pantalla.
  // `fallo`: el último mensaje que dejó fue un error (AgenteContext lo agrega junto con el fin de «pensando»).
  const [respuesta, setRespuesta] = useState({ respuesta: 'ninguna', turno: 0, fallo: false })
  const [pensabaAntes, setPensabaAntes] = useState(pensando)
  if (pensando !== pensabaAntes) {
    setPensabaAntes(pensando)
    const fallo = conv?.mensajes?.at(-1)?.de === 'error'
    setRespuesta((r) =>
      pensando
        ? { respuesta: 'curso', turno: r.turno + 1, fallo: false }
        : r.respuesta === 'curso'
          ? { ...r, respuesta: enAgente ? 'ninguna' : 'lista', fallo }
          : r,
    )
  }
  if (enAgente && respuesta.respuesta === 'lista') setRespuesta({ ...respuesta, respuesta: 'ninguna' })

  const agente = moduloAgente()
  const permitida = Boolean(usuario?.organizacion && agente && puedeVer(agente, rol, usuario))
  const avisosNico = notificaciones
    .filter((n) => n.tipo === 'NICO' && !n.leida)
    .map((n) => ({ num: n.aviso, clave: n.num, titulo: n.titulo }))
  // En escritorio solo cuenta la conversación con Nico; avisos y alertas se quedan en la campana.
  const motivo = permitida
    ? motivoNico({ ...respuesta, avisosNico: movil ? avisosNico : [], alertas: movil ? pendientes : [] })
    : null
  const visible = !abierto && !enAgente && Boolean(motivo)

  // El último motivo dibujado: durante la salida se sigue mostrando el mismo.
  const [actual, setActual] = useState(motivo)
  if (motivo && (motivo.clave !== actual?.clave || motivo.texto !== actual?.texto)) setActual(motivo)

  // Globo: sale con cada motivo que no lo había tenido, mientras la burbuja se ve.
  const clave = visible ? motivo.clave : null
  const [anunciadas, setAnunciadas] = useState(() => new Set())
  const [globo, setGlobo] = useState(null)
  if (clave && !anunciadas.has(clave)) {
    setAnunciadas(new Set(anunciadas).add(clave))
    setGlobo({ clave, texto: motivo.texto })
  }
  const globoAbierto = Boolean(globo) && globo.clave === clave
  // El texto se conserva para la animación de salida del globo.
  const [textoGlobo, setTextoGlobo] = useState('')
  if (globoAbierto && globo.texto !== textoGlobo) setTextoGlobo(globo.texto)

  useEffect(() => {
    if (!globoAbierto) return undefined
    const t = setTimeout(() => setGlobo(null), GLOBO_MS)
    return () => clearTimeout(t)
  }, [globoAbierto, globo])

  const total = movil ? pendientes.length : 0
  const etiqueta = `${actual ? `Nico AI: ${actual.texto}` : 'Nico AI'}${total && actual?.tipo !== 'alertas' ? `. ${plural(total, 'alerta pendiente', 'alertas pendientes')}` : ''}`
  const abrir = () => {
    setGlobo(null)
    if (actual?.tipo === 'nico') marcarLeidas(avisosNico.map((v) => v.clave))
    navegar('/agente', { state: actual?.tipo === 'alertas' ? { pregunta: PREGUNTA_ALERTAS } : null })
  }

  const valor = { movil, permitida, visible, actual, globoAbierto, textoGlobo, total, etiqueta, abrir }
  return <NicoContext.Provider value={valor}>{children}</NicoContext.Provider>
}
