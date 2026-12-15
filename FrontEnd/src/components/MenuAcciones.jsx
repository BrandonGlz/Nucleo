import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon, IconButton } from '../design-system/componentes/index.js'
import { useSalida } from '../hooks/useSalida'

const ANCHO = 260

// Botón «⋯» con su lista de acciones. items: [{ label, icon, onClick, peligro, disabled, nota }];
// un item { seccion: 'Título' } pinta un encabezado de grupo con su divisoria.
// La lista se coloca con position: fixed para que el scroll de la tabla no la recorte; se cierra
// al elegir, al hacer clic fuera, con Escape o al desplazar la página.
export function MenuAcciones({ items, label = 'Más opciones', icon = 'ellipsis', texto, className = '' }) {
  const [abierto, setAbierto] = useState(false)
  const [pos, setPos] = useState(null)
  const boton = useRef(null)
  const lista = useRef(null)
  const salida = useSalida(abierto)

  useLayoutEffect(() => {
    if (!abierto) return
    const r = boton.current.getBoundingClientRect()
    const alto = lista.current?.offsetHeight ?? 0
    const abajo = r.bottom + 6 + alto < window.innerHeight
    setPos({ left: Math.max(8, r.right - ANCHO), top: abajo ? r.bottom + 6 : r.top - 6 - alto, arriba: !abajo })
  }, [abierto])

  useEffect(() => {
    if (!abierto) return undefined
    const fuera = (e) => !boton.current?.contains(e.target) && !lista.current?.contains(e.target) && setAbierto(false)
    const tecla = (e) => {
      if (e.key !== 'Escape') return
      setAbierto(false)
      boton.current?.querySelector('button')?.focus({ preventScroll: true })
    }
    const cerrar = () => setAbierto(false)
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla)
    window.addEventListener('resize', cerrar)
    document.addEventListener('scroll', cerrar, true)
    return () => {
      document.removeEventListener('mousedown', fuera)
      document.removeEventListener('keydown', tecla)
      window.removeEventListener('resize', cerrar)
      document.removeEventListener('scroll', cerrar, true)
    }
  }, [abierto])

  // Flechas, Inicio y Fin recorren las acciones habilitadas (el foco viaja de una a otra).
  const moverFoco = (e) => {
    const teclas = { ArrowDown: 1, ArrowUp: -1, Home: 'inicio', End: 'fin' }
    if (!(e.key in teclas)) return
    const items = [...lista.current.querySelectorAll('[role="menuitem"]:not(:disabled)')]
    if (!items.length) return
    e.preventDefault()
    const i = items.indexOf(document.activeElement)
    const paso = teclas[e.key]
    const siguiente = paso === 'inicio' ? 0 : paso === 'fin' ? items.length - 1 : (i + paso + items.length) % items.length
    items[siguiente].focus({ preventScroll: true })
  }

  return (
    <span ref={boton} className={`ui-menu-acciones${className ? ` ${className}` : ''}`} onClick={(e) => e.stopPropagation()}>
      {texto ? (
        <button
          type="button"
          className={`nc-btn nc-btn--ghost nc-btn--sm ui-menu-acciones__boton-texto${abierto ? ' is-abierto' : ''}`}
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={abierto}
          onClick={() => {
            setPos(null)
            setAbierto((a) => !a)
          }}
        >
          <Icon name={icon} size={16} />
          <span className="ui-menu-acciones__texto-boton">{texto}</span>
        </button>
      ) : (
        <IconButton
          icon={icon}
          label={label}
          variant="ghost"
          size="sm"
          aria-haspopup="menu"
          aria-expanded={abierto}
          className={abierto ? 'is-abierto' : ''}
          onClick={() => {
            setPos(null)
            setAbierto((a) => !a)
          }}
        />
      )}
      {salida.montado && (
        <div
          ref={lista}
          role="menu"
          className={`ui-menu-acciones__lista${salida.saliendo ? ' is-saliendo' : ''}${pos?.arriba ? ' is-arriba' : ''}`}
          onKeyDown={moverFoco}
          style={{ width: ANCHO, ...(pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }) }}
        >
          {items.filter(Boolean).map((it) => it.seccion ? (
            <div key={`seccion-${it.seccion}`} role="presentation" className="ui-menu-acciones__seccion">
              {it.seccion}
            </div>
          ) : (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              className={`ui-menuitem${it.peligro ? ' ui-menuitem--peligro' : ''}`}
              onClick={() => {
                setAbierto(false)
                it.onClick()
              }}
            >
              {it.icon && <Icon name={it.icon} size={18} />}
              <span className="ui-menu-acciones__texto">
                {it.label}
                {it.nota && <small>{it.nota}</small>}
              </span>
            </button>
          ))}
        </div>
      )}
    </span>
  )
}
