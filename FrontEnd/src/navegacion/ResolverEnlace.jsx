import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button, EmptyState } from '../design-system/componentes/index.js'
import { numDe } from './nombres'

const MODULOS = {
  dispositivos: { tipo: 'dispositivos', titulo: 'Dispositivos', ruta: (num) => `/dispositivos/${num}`, que: 'el dispositivo' },
  umbrales: { tipo: 'dispositivos', titulo: 'Umbrales', ruta: (num) => `/umbrales?dispositivo=${num}`, que: 'el dispositivo' },
  mediciones: { tipo: 'dispositivos', titulo: 'Histórico', ruta: (num) => `/mediciones?dispositivo=${num}`, que: 'el dispositivo' },
  analitica: { tipo: 'tableros', titulo: 'Analítica', ruta: (num) => `/analitica?tablero=${num}`, que: 'el tablero' },
}

// Abre una dirección con nombre legible (enlace compartido o nueva pestaña): busca el número interno
// y pasa a la ruta real, que el historial vuelve a mostrar limpia. Si ya no existe, lo dice.
export function ResolverEnlace() {
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const [, modulo, nombre] = pathname.split('/')
  const conf = MODULOS[modulo]
  const [perdido, setPerdido] = useState(null)

  useEffect(() => {
    if (!conf || !nombre) return undefined
    let vigente = true
    numDe(conf.tipo, nombre).then((num) => {
      if (!vigente) return
      if (num == null) setPerdido(nombre)
      else navegar(conf.ruta(num), { replace: true })
    })
    return () => {
      vigente = false
    }
  }, [conf, nombre, navegar])

  if (!conf) return null
  if (perdido === nombre) {
    return (
      <EmptyState
        icon="search"
        title="No encontramos lo que buscas"
        message={`Puede que ${conf.que} haya cambiado de nombre o ya no esté a tu alcance.`}
        action={
          <Button variant="secondary" onClick={() => navegar(`/${modulo}`, { replace: true })}>
            Ir a {conf.titulo}
          </Button>
        }
      />
    )
  }
  return <div className="ui-cargando-seccion" aria-busy="true" />
}
