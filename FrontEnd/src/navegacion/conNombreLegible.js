import { createElement } from 'react'
import { useLocation } from 'react-router-dom'
import { ResolverEnlace } from './ResolverEnlace'

// Para rutas /modulo/:num que también reciben un nombre legible (/dispositivos/nucleo-a-01).
export function conNombreLegible(Pagina) {
  return function PaginaConNombre() {
    const { pathname } = useLocation()
    const segmento = pathname.split('/')[2] || ''
    return createElement(/^\d+$/.test(segmento) ? Pagina : ResolverEnlace)
  }
}
