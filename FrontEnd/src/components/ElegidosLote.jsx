import './barraSeleccion.css'

// Lista de lo elegido en la ventana de una acción por lote. items: [{ num, nombre, detalle?, figura }]
export function ElegidosLote({ titulo, items }) {
  return (
    <div className="ui-lote__grupo">
      <p className="ui-lote__titulo">
        {titulo} ({items.length})
      </p>
      <ul className="ui-lote__elegidos" aria-label={titulo}>
        {items.map((i) => (
          <li key={i.num}>
            {i.figura}
            <strong title={i.nombre}>{i.nombre}</strong>
            {i.detalle && <small>{i.detalle}</small>}
          </li>
        ))}
      </ul>
    </div>
  )
}
