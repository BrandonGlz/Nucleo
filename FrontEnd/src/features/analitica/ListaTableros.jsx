import { useEffect, useMemo, useState } from 'react'
import { Badge, IconButton } from '../../design-system/componentes/index.js'
import { Buscador } from '../../components/Buscador'

const normalizar = (texto) => String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

// 7.2 · Lista dentro de la misma tarjeta del lienzo (como Reportes y Nico AI). Solo muestra los
// tableros de la organización; las plantillas viven en «Nuevo tablero › Empezar desde».
export function ListaTableros({ tableros = [], actual, onSelect, abierta, alCerrar }) {
  const [busqueda, setBusqueda] = useState('')
  const filtrados = useMemo(() => {
    const q = normalizar(busqueda)
    return tableros.filter((t) => !q || normalizar(`${t.nombre} ${t.descripcion}`).includes(q))
  }, [tableros, busqueda])

  // El panel se cierra con Escape; en el celular no se muestra (la barra ya elige el tablero).
  useEffect(() => {
    if (!abierta || !alCerrar) return undefined
    const alEscape = (e) => {
      if (e.key === 'Escape') alCerrar()
    }
    document.addEventListener('keydown', alEscape)
    return () => document.removeEventListener('keydown', alEscape)
  }, [abierta, alCerrar])

  return (
    <aside id="lista-tableros" className="ui-analitica__lista" aria-label="Tableros de Analítica">
      <div className="ui-analitica__lista-cabeza">
        <IconButton
          className="ui-analitica__lista-cerrar"
          icon="arrow-left"
          label="Volver al lienzo"
          variant="ghost"
          size="sm"
          onClick={alCerrar}
        />
        <span className="ui-eyebrow">Tableros</span>
      </div>
      <div className="ui-analitica__lista-filtros">
        <Buscador valor={busqueda} cambiar={setBusqueda} placeholder="Buscar…" ancho="100%" />
      </div>
      <div className="ui-analitica__lista-items nc-scroll">
        {!filtrados.length && (
          <p className="ui-muted ui-analitica__lista-vacia">
            {tableros.length ? 'No hay tableros con ese nombre.' : 'Aún no hay tableros.'}
          </p>
        )}
        {filtrados.map((tablero) => (
          <button
            key={tablero.num}
            type="button"
            className={`ui-item ui-item--boton ui-analitica__item${actual?.num === tablero.num ? ' is-selected' : ''}`}
            aria-current={actual?.num === tablero.num ? 'page' : undefined}
            onClick={() => onSelect(tablero)}
          >
            <span className="ui-analitica__item-texto">
              <strong>{tablero.nombre}</strong>
              {tablero.descripcion ? <span>{tablero.descripcion}</span> : null}
            </span>
            {tablero.predeterminado ? (
              <Badge tone="accent" className="ui-analitica__predeterminado" aria-label="Predeterminado">★</Badge>
            ) : null}
          </button>
        ))}
      </div>
    </aside>
  )
}
