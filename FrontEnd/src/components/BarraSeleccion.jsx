import { useEffect, useRef, useState } from 'react'
import { Button } from '../design-system/componentes/index.js'
import { useSalida } from '../hooks/useSalida'
import './barraSeleccion.css'

const seleccionados = (total) => `${total} ${total === 1 ? 'seleccionado' : 'seleccionados'}`

// Casilla de una fila o del encabezado (`parcial` = a medias). Se toca también alrededor del cuadro y no activa
// el clic de la fila.
export function CasillaSeleccion({ marcada, parcial = false, alCambiar, etiqueta, children, ref }) {
  const propia = useRef(null)
  const caja = ref ?? propia
  useEffect(() => {
    caja.current.indeterminate = parcial
  }, [caja, parcial])
  return (
    <label className="ui-casilla" onClick={(e) => e.stopPropagation()}>
      <input ref={caja} type="checkbox" checked={marcada} aria-label={etiqueta} onChange={alCambiar} />
      {children}
    </label>
  )
}

// Hueco de los controles de una tabla (`children`): mientras hay filas marcadas, la barra de acciones los cubre
// sin mover nada. Con el contenido angosto, donde las filas son tarjetas y no hay encabezado, la barra queda
// fija al pie de la pantalla y suma «Elegir todos».
// seleccion: lo que devuelve useSeleccion · acciones: [{ id, label, icon, onClick, disabled?, title? }]
export function BarraSeleccion({ seleccion, acciones, alQuitar, className = '', children }) {
  const { total, todos } = seleccion
  const { montado, saliendo } = useSalida(total > 0)
  // Al salir conserva la última cuenta: no se lee «0 seleccionados» mientras se desvanece.
  const [ultima, setUltima] = useState(total)
  if (total > 0 && total !== ultima) setUltima(total)
  return (
    <div className={`ui-seleccion${total > 0 ? ' is-activa' : ''} ${className}`.trim()}>
      {children}
      <span className="ui-sr-only" role="status">
        {total > 0 ? seleccionados(total) : ''}
      </span>
      {montado && (
        <div
          className={`ui-seleccion__barra${saliendo ? ' is-saliendo' : ''}`}
          role="group"
          aria-label="Acciones de la selección"
          inert={saliendo || undefined}
        >
          <div className="ui-seleccion__fila">
            <div className="ui-seleccion__cuenta">
              <CasillaSeleccion marcada alCambiar={alQuitar} etiqueta="Quitar selección">
                <span aria-hidden="true">{seleccionados(ultima)}</span>
              </CasillaSeleccion>
            </div>
            <div className="ui-seleccion__acciones">
              {acciones.map((a) => (
                <Button
                  key={a.id}
                  variant="secondary"
                  size="sm"
                  icon={a.icon}
                  disabled={a.disabled}
                  title={a.title ?? a.label}
                  onClick={a.onClick}
                >
                  {a.label}
                </Button>
              ))}
            </div>
            {!todos && (
              <Button className="ui-seleccion__todos" variant="ghost" size="sm" onClick={seleccion.alternarTodos}>
                Elegir todos
              </Button>
            )}
            <Button
              className="ui-seleccion__quitar"
              variant="ghost"
              size="sm"
              icon="x"
              title="Quitar selección"
              onClick={alQuitar}
            >
              Quitar selección
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
