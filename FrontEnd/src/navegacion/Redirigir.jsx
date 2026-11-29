import { Navigate, useLocation } from 'react-router-dom'

// Lleva una dirección vieja a la nueva conservando la consulta (p. ej. /areas → /organizacion).
export function redirigirA(destino) {
  return function Redirigir() {
    const { search } = useLocation()
    return <Navigate to={`${destino}${search}`} replace />
  }
}
