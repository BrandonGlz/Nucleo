import { useState } from 'react'
import { Icon } from '../design-system/componentes/index.js'

// Caja de búsqueda de una pantalla concreta (solo donde hay una lista que filtrar).
// `size="sm"` la deja de 36 px, igual que el `Desplegable` con `size="sm"` (barras de tarjeta).
// El campo guarda su propio texto: donde la búsqueda vive en la URL (?q=), `valor` llega con retraso y,
// si el campo lo mostrara directo, en un equipo lento se perderían letras al teclear.
export function Buscador({ valor, cambiar, placeholder = 'Buscar…', ancho = 280, size }) {
  const [texto, setTexto] = useState(valor)
  const [visto, setVisto] = useState(valor)
  const [enviados, setEnviados] = useState([])
  if (valor !== visto) {
    setVisto(valor)
    // Un valor que salió de aquí ya está en el campo; uno de fuera (limpiar filtros, «Atrás») lo reemplaza.
    const eco = enviados.lastIndexOf(valor)
    setEnviados(eco < 0 ? [] : enviados.slice(eco + 1))
    if (eco < 0) setTexto(valor)
  }
  const escribir = (v) => {
    setTexto(v)
    setEnviados((lista) => [...lista, v])
    cambiar(v)
  }
  return (
    <label className={`nc-search ui-buscador${size === 'sm' ? ' nc-search--sm' : ''}`} style={{ width: ancho }}>
      <Icon name="search" size={18} />
      <input type="search" placeholder={placeholder} aria-label={placeholder} value={texto} onChange={(e) => escribir(e.target.value)} />
      {texto && (
        <button type="button" className="ui-buscador__limpiar" aria-label="Limpiar búsqueda" onClick={() => escribir('')}>
          <Icon name="x" size={14} />
        </button>
      )}
    </label>
  )
}
