import { Icon } from '../design-system/componentes/index.js'

// Caja de búsqueda de una pantalla concreta (solo donde hay una lista que filtrar).
// `size="sm"` la deja de 36 px, igual que el `Desplegable` con `size="sm"` (barras de tarjeta).
export function Buscador({ valor, cambiar, placeholder = 'Buscar…', ancho = 280, size }) {
  return (
    <label className={`nc-search ui-buscador${size === 'sm' ? ' nc-search--sm' : ''}`} style={{ width: ancho }}>
      <Icon name="search" size={18} />
      <input type="search" placeholder={placeholder} aria-label={placeholder} value={valor} onChange={(e) => cambiar(e.target.value)} />
      {valor && (
        <button type="button" className="ui-buscador__limpiar" aria-label="Limpiar búsqueda" onClick={() => cambiar('')}>
          <Icon name="x" size={14} />
        </button>
      )}
    </label>
  )
}
