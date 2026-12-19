import { useId } from 'react'
import { Check } from 'lucide-react'
import { Badge, Icon, Skeleton } from '../design-system/componentes/index.js'
import { MenuAcciones } from './MenuAcciones'
import { ETIQUETAS } from './miniaturas'
import './TarjetaMiniatura.css'

// Lista de tarjetas con miniatura. `grande` es la de una pantalla; sin ella, la de un panel o ventana.
export function RejillaMiniaturas({ grande = false, compacta = false, children, ...props }) {
  return (
    <ul className={`ui-miniaturas${grande ? ' ui-miniaturas--grande' : ''}${compacta ? ' ui-miniaturas--compacta' : ''}`} {...props}>
      {children}
    </ul>
  )
}

// Tarjeta de un tablero o de un formato: miniatura, nombre, estrella del predeterminado, «⋯» y de quién es.
// El botón es el nombre y su zona de clic cubre la tarjeta entera; sin `alAbrir` la tarjeta solo informa.
export function TarjetaMiniatura({
  nombre,
  descripcion,
  miniatura,
  clase,
  detalle,
  predeterminado = false,
  seleccionada,
  compacta = false,
  acciones = [],
  alAbrir,
  alAcercar,
  alAlejar,
}) {
  const etiqueta = ETIQUETAS[clase]
  const idDetalle = useId()
  return (
    <li
      className={`ui-miniatura${compacta ? ' ui-miniatura--compacta' : ''}${seleccionada ? ' is-selected' : ''}${alAbrir ? ' ui-miniatura--abre' : ''}`}
      onPointerEnter={alAcercar}
      onPointerLeave={alAlejar}
    >
      <div className="ui-miniatura__dibujo">
        {miniatura}
        {seleccionada && (
          <span className="ui-miniatura__marca" aria-hidden>
            <Check size={14} strokeWidth={3} />
          </span>
        )}
      </div>
      <div className="ui-miniatura__fila">
        {alAbrir ? (
          <button
            type="button"
            className="ui-miniatura__nombre ui-miniatura__abrir"
            title={descripcion ? `${nombre} · ${descripcion}` : nombre}
            aria-pressed={seleccionada}
            aria-describedby={idDetalle}
            onClick={alAbrir}
            onFocus={alAcercar}
          >
            {nombre}
          </button>
        ) : (
          <span className="ui-miniatura__nombre" title={nombre}>{nombre}</span>
        )}
        {predeterminado && (
          <span className="ui-miniatura__estrella" role="img" aria-label="Predeterminado" title="Predeterminado">
            <Icon name="star" size={14} />
          </span>
        )}
        {acciones.length > 0 && <MenuAcciones label={`Opciones de ${nombre}`} items={acciones} className="ui-miniatura__menu" />}
      </div>
      <div className="ui-miniatura__meta" id={idDetalle}>
        <Badge tone={etiqueta.tone} icon={etiqueta.icon}>{etiqueta.texto}</Badge>
        {!compacta && detalle && <span className="ui-miniatura__detalle" title={detalle}>{detalle}</span>}
      </div>
    </li>
  )
}

// Silueta de la misma tarjeta mientras llegan los datos.
export function MiniaturaEsqueleto({ conMenu = false }) {
  return (
    <li className="ui-miniatura" aria-hidden>
      <div className="ui-miniatura__dibujo ui-miniatura__dibujo--esqueleto"><Skeleton height="100%" /></div>
      <div className="ui-miniatura__fila">
        <Skeleton width="58%" height={13} />
        {conMenu && <Skeleton variant="circle" width={20} className="ui-miniatura__menu" />}
      </div>
      <div className="ui-miniatura__meta">
        <Skeleton width={74} height={22} />
        <Skeleton width="38%" height={11} />
      </div>
    </li>
  )
}
