import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAvisos } from '../context/AvisosContext'
import { useSesion } from '../context/SesionContext'
import { modulos, puedeVer } from '../features'
import { useEsMovil, useMenuMovil } from '../hooks/useMenuMovil'
import caraNico from '../assets/nico/nico-cara.webp'

// Pregunta que la burbuja deja enviada al abrir Nico. La app usa la misma para que las dos
// pantallas se vean iguales (acuerdo con Enlace, Etapa 29).
export const PREGUNTA_ALERTAS = 'Resume mis alertas pendientes'

const AGENTE = modulos.find((m) => m.ruta === '/agente')

// Burbuja flotante de Nico AI en la web chica (≤900 px, también instalada como PWA). Va abajo a
// la derecha, con el mismo contador de alertas pendientes del menú; se oculta en la pantalla de
// Nico, con el cajón del menú abierto, con un modal y para quien no tiene organización o acceso.
export function BurbujaNico() {
  const { usuario, rol } = useSesion()
  const { pendientes } = useAvisos()
  const { abierto } = useMenuMovil()
  const movil = useEsMovil()
  const ubicacion = useLocation()
  const navegar = useNavigate()
  const [pulso, setPulso] = useState(false)
  const anterior = useRef(pendientes.length)
  const total = pendientes.length

  // Un pulso suave solo cuando llega una alerta nueva, no al abrir la pantalla.
  useEffect(() => {
    if (total > anterior.current) {
      setPulso(true)
      const t = setTimeout(() => setPulso(false), 1600)
      anterior.current = total
      return () => clearTimeout(t)
    }
    anterior.current = total
    return undefined
  }, [total])

  if (!movil || abierto || ubicacion.pathname.startsWith('/agente')) return null
  if (!usuario?.organizacion || !AGENTE || !puedeVer(AGENTE, rol, usuario)) return null

  const etiqueta = total
    ? `Nico AI, ${total} ${total === 1 ? 'alerta pendiente' : 'alertas pendientes'}`
    : 'Nico AI'
  const abrir = () =>
    navegar('/agente', { state: total ? { pregunta: PREGUNTA_ALERTAS } : null })

  return (
    <button
      type="button"
      className={`ui-nico-burbuja${pulso ? ' is-pulso' : ''}`}
      aria-label={etiqueta}
      title={etiqueta}
      onClick={abrir}
    >
      <span className="ui-nico-burbuja__pulso" aria-hidden="true" />
      <img src={caraNico} alt="" aria-hidden="true" />
      {total > 0 && (
        <span className="ui-nico-burbuja__contador" aria-hidden="true">
          {total > 99 ? '99+' : total}
        </span>
      )}
    </button>
  )
}
