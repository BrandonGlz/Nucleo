import { useEffect, useMemo, useState } from 'react'
import { Badge, Icon, IconButton, Toggle } from '../../design-system/componentes/index.js'
import { estiloIndicador, useIndicadorDeslizante } from '../../design-system/componentes/core/useIndicadorDeslizante.js'
import { Buscador } from '../../components/Buscador'
import { MenuAcciones } from '../../components/MenuAcciones'
import { useEsMovil } from '../../hooks/useMenuMovil'

const normalizar = (texto) => String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

function accionesDe(tablero, puedeEditar, alAccion) {
  if (tablero.activo) {
    return [
      puedeEditar && {
        label: 'Personalizar',
        icon: 'sliders-horizontal',
        onClick: () => alAccion?.('personalizar', tablero),
      },
      puedeEditar && {
        label: 'Duplicar',
        icon: 'copy',
        onClick: () => alAccion?.('duplicar', tablero),
      },
      { label: 'Historial de envíos', icon: 'send', onClick: () => alAccion?.('envios', tablero) },
      { label: 'Actualizar ahora', icon: 'refresh-cw', onClick: () => alAccion?.('actualizar', tablero) },
      {
        label: tablero.predeterminado ? 'Ya es el predeterminado' : 'Hacer predeterminado',
        icon: 'star',
        disabled: !puedeEditar || tablero.predeterminado,
        onClick: () => alAccion?.('predeterminar', tablero),
      },
      puedeEditar && {
        label: 'Archivar',
        icon: 'circle-x',
        peligro: true,
        onClick: () => alAccion?.('archivar', tablero),
      },
    ].filter(Boolean)
  }
  return [
    puedeEditar && {
      label: 'Restaurar',
      icon: 'archive-restore',
      onClick: () => alAccion?.('restaurar', tablero),
    },
    { label: 'Historial de envíos', icon: 'send', onClick: () => alAccion?.('envios', tablero) },
  ].filter(Boolean)
}


// 7.2 · Lista dentro de la misma tarjeta del lienzo (como Reportes y Nico AI). Solo muestra los
// tableros de la organización; las plantillas viven en «Nuevo tablero › Empezar desde».
export function ListaTableros({
  tableros = [],
  actual,
  onSelect,
  abierta,
  alCerrar,
  archivados = false,
  alAlternarArchivados,
  alAccion,
  puedeEditar = false,
}) {
  const esMovil = useEsMovil()
  const [busqueda, setBusqueda] = useState('')
  const filtrados = useMemo(() => {
    const q = normalizar(busqueda)
    return tableros.filter((t) => !q || normalizar(`${t.nombre} ${t.descripcion}`).includes(q))
  }, [tableros, busqueda])

  // La marca del tablero abierto se desliza de uno a otro (mismo indicador que las pestañas).
  const { caja, medida, deslizar } = useIndicadorDeslizante('.ui-analitica__item.is-selected', '.ui-analitica__item', [actual?.num, filtrados, archivados])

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
      <div className="ui-analitica__archivados">
        <Toggle label="Ver archivados" checked={archivados} onChange={() => alAlternarArchivados()} />
      </div>
      <div className="ui-analitica__lista-items nc-scroll" ref={caja}>
        {medida && (
          <span
            className={`ui-analitica__indicador${deslizar ? ' is-deslizando' : ''}`}
            aria-hidden="true"
            style={estiloIndicador(medida)}
          />
        )}
        {!filtrados.length && (
          <p className="ui-muted ui-analitica__lista-vacia">
            {tableros.length ? 'No hay tableros con ese nombre.' : 'Aún no hay tableros.'}
          </p>
        )}
        {filtrados.map((tablero) => {
          const acciones = accionesDe(tablero, puedeEditar && !esMovil, alAccion)
          return (
            <div
              key={tablero.num}
              role="button"
              tabIndex={0}
              className={`ui-item ui-item--boton ui-analitica__item${actual?.num === tablero.num ? ' is-selected' : ''}`}
              aria-current={actual?.num === tablero.num ? 'page' : undefined}
              onClick={() => onSelect(tablero)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelect(tablero)
                }
              }}
            >
              <span className="ui-analitica__item-texto">
                <strong title={tablero.nombre}>{tablero.nombre}</strong>
                {tablero.descripcion ? <span>{tablero.descripcion}</span> : null}
                {tablero.activo ? null : <Badge tone="neutral" icon="circle-x">Archivado</Badge>}
              </span>
              {tablero.predeterminado ? (
                <span className="ui-analitica__predeterminado" title="Predeterminado" aria-label="Predeterminado">
                  <Icon name="star" size={15} />
                </span>
              ) : null}
              <span
                className="ui-analitica__item-menu"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              >
                <MenuAcciones label={`Opciones de ${tablero.nombre}`} items={acciones} />
              </span>
            </div>
          )
        })}
      </div>
    </aside>
  )
}
