import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAgente } from '../context/AgenteContext'
import { useAvisos } from '../context/AvisosContext'
import { useSesion } from '../context/SesionContext'
import { modulos, puedeVer } from '../features'
import { useEsMovil, useMenuMovil } from '../hooks/useMenuMovil'
import { useSalida } from '../hooks/useSalida'
import { VARIABLE } from '../utils/convertir'
import caraNico from '../assets/nico/nico-cara.webp'

// Pregunta que la burbuja deja enviada al abrir Nico por alertas pendientes. La app usa la misma
// para que las dos pantallas se vean iguales (acuerdo con Enlace, Etapa 29).
export const PREGUNTA_ALERTAS = 'Resume mis alertas pendientes'

const AGENTE = modulos.find((m) => m.ruta === '/agente')
// Milisegundos que el globo queda a la vista antes de ocultarse solo.
const GLOBO_MS = 6000

// Motivo de la burbuja y texto de su globo. Misma regla y textos que la app
// (Mobile/src/utils/motivoNico.mjs): respuesta lista > respuesta en curso > aviso de Nico sin
// leer > alertas pendientes. `clave` cambia solo con un motivo nuevo (decide si sale el globo).
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
const mayor = (filas) => filas.reduce((m, f) => Math.max(m, Number(f.num) || 0), 0)
const sinPrefijoNico = (titulo) => String(titulo ?? '').replace(/^Nico AI( de)?\s+/i, '').trim()
function motivoNico({ respuesta, turno, avisosNico, alertas }) {
  if (respuesta === 'lista') return { tipo: 'lista', clave: `lista:${turno}`, texto: 'Nueva respuesta de Nico lista' }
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

// Burbuja flotante de Nico AI en la web chica (≤900 px, también instalada como PWA). Solo aparece
// con motivo: una respuesta de Nico lista sin ver o en curso, un aviso de Nico sin leer o alertas
// pendientes. Al aparecer por un motivo nuevo muestra junto a ella un globo corto con él, que se
// oculta solo a los 6 s o al tocarlo. Tocar la burbuja o el globo abre Nico: la respuesta
// pendiente, el aviso (que se da por leído) o el resumen de alertas. El contador sigue siendo el
// de alertas pendientes del menú. Se oculta en la pantalla de Nico, con el cajón del menú abierto,
// con un modal y para quien no tiene organización o acceso. Entra y sale con una escala corta.
export function BurbujaNico() {
  const { usuario, rol } = useSesion()
  const { pendientes, notificaciones, marcarLeidas } = useAvisos()
  const { pensando } = useAgente()
  const { abierto } = useMenuMovil()
  const movil = useEsMovil()
  const ubicacion = useLocation()
  const navegar = useNavigate()
  const enAgente = ubicacion.pathname.startsWith('/agente')

  // Estado de la respuesta: 'curso' mientras Nico responde; 'lista' si llegó fuera de su pantalla,
  // hasta que se abre. La conversación vive en AgenteContext, así que llega aunque se cambie de pantalla.
  const [respuesta, setRespuesta] = useState({ respuesta: 'ninguna', turno: 0 })
  const [pensabaAntes, setPensabaAntes] = useState(pensando)
  if (pensando !== pensabaAntes) {
    setPensabaAntes(pensando)
    setRespuesta((r) =>
      pensando ? { respuesta: 'curso', turno: r.turno + 1 } : r.respuesta === 'curso' ? { ...r, respuesta: enAgente ? 'ninguna' : 'lista' } : r,
    )
  }
  if (enAgente && respuesta.respuesta === 'lista') setRespuesta({ ...respuesta, respuesta: 'ninguna' })

  const permitida = Boolean(usuario?.organizacion && AGENTE && puedeVer(AGENTE, rol, usuario))
  const avisosNico = notificaciones
    .filter((n) => n.tipo === 'NICO' && !n.leida)
    .map((n) => ({ num: n.aviso, clave: n.num, titulo: n.titulo }))
  const motivo = permitida ? motivoNico({ ...respuesta, avisosNico, alertas: pendientes }) : null
  const visible = movil && !abierto && !enAgente && Boolean(motivo)

  // El último motivo dibujado: durante la salida se sigue mostrando el mismo.
  const [actual, setActual] = useState(motivo)
  if (motivo && (motivo.clave !== actual?.clave || motivo.texto !== actual?.texto)) setActual(motivo)
  const { montado, saliendo } = useSalida(visible)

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
  const salidaGlobo = useSalida(globoAbierto)

  useEffect(() => {
    if (!globoAbierto) return undefined
    const t = setTimeout(() => setGlobo(null), GLOBO_MS)
    return () => clearTimeout(t)
  }, [globoAbierto, globo])

  if (!movil || !permitida) return null

  const total = pendientes.length
  const etiqueta = `${actual ? `Nico AI: ${actual.texto}` : 'Nico AI'}${total && actual?.tipo !== 'alertas' ? `. ${plural(total, 'alerta pendiente', 'alertas pendientes')}` : ''}`
  const abrir = () => {
    setGlobo(null)
    if (actual?.tipo === 'nico') marcarLeidas(avisosNico.map((v) => v.clave))
    navegar('/agente', { state: actual?.tipo === 'alertas' ? { pregunta: PREGUNTA_ALERTAS } : null })
  }

  return (
    <>
      {/* Región viva siempre presente (vacía sin globo) para que el lector anuncie el globo al salir. */}
      <div className="ui-nico-globo-zona" aria-live="polite">
        {montado && salidaGlobo.montado && (
          <button
            type="button"
            className={`ui-nico-globo${salidaGlobo.saliendo || saliendo ? ' is-saliendo' : ''}`}
            aria-label={`${textoGlobo}. Abrir Nico AI`}
            onClick={abrir}
          >
            {textoGlobo}
          </button>
        )}
      </div>
      {montado && (
        <button
          type="button"
          className={`ui-nico-burbuja${saliendo ? ' is-saliendo' : ''}`}
          aria-label={etiqueta}
          title={etiqueta}
          onClick={abrir}
        >
          <img src={caraNico} alt="" aria-hidden="true" />
          {total > 0 && (
            <span className="ui-nico-burbuja__contador" aria-hidden="true">
              {total > 99 ? '99+' : total}
            </span>
          )}
        </button>
      )}
    </>
  )
}
