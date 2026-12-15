import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { Icon } from '../design-system/componentes/index.js'
import { useSalida } from '../hooks/useSalida'

// Selector con lista propia (la del sistema operativo no toma los estilos de Núcleo).
// options: [{ value, label, grupo? }] · accion: { label, icon, onClick } se muestra al final de la lista.
// `grupo` (opcional) pinta un encabezado cuando cambia entre opciones consecutivas.
// `buscar`: caja de búsqueda dentro de la lista; sin indicarlo aparece sola cuando hay más de LARGA opciones
// (`buscar={false}` la quita); la automática solo existe en la web principal, las consolas no la muestran.
// `placeholderBusqueda` cambia su texto.
// Se maneja con teclado: flechas, Inicio y Fin para moverse, Enter para elegir y Escape para cerrar.
// Abre hacia arriba si abajo no hay lugar y se alinea a la derecha si no cabe en la pantalla.
// Los valores pueden llegar como número o texto (p. ej. el número de un área).
const igual = (a, b) => String(a) === String(b)
const LARGA = 8
const MARGEN = 12 // aire que se deja al borde de la ventana
const quitarAcentos = (t) => String(t).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

// Desplaza `lista` lo justo para que `el` quede a la vista (o centrado, al abrir). `tope` = alto de la caja de búsqueda fija.
function mostrar(lista, el, tope, centrar) {
  if (!lista || !el) return
  if (centrar) {
    lista.scrollTop = el.offsetTop - (lista.clientHeight - el.offsetHeight) / 2
    return
  }
  if (el.offsetTop - tope < lista.scrollTop) lista.scrollTop = el.offsetTop - tope - 6
  else if (el.offsetTop + el.offsetHeight > lista.scrollTop + lista.clientHeight) lista.scrollTop = el.offsetTop + el.offsetHeight - lista.clientHeight + 6
}

export function Desplegable({
  label,
  icon,
  value,
  onChange,
  options,
  accion,
  placeholder,
  disabled,
  error,
  hint,
  size,
  ariaLabel,
  title,
  buscar,
  placeholderBusqueda = 'Buscar…',
}) {
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)
  const [consulta, setConsulta] = useState('')
  const [porTeclado, setPorTeclado] = useState(false)
  const [lugar, setLugar] = useState({ arriba: false, derecha: false, alto: null })
  const caja = useRef(null)
  const boton = useRef(null)
  const panel = useRef(null)
  const campo = useRef(null)
  const lista = useSalida(abierto)
  const id = useId()
  const conBusqueda = buscar ?? (options.length > LARGA && document.documentElement.dataset.sitio === 'principal')
  const actual = options.find((o) => igual(o.value, value)) ?? (placeholder ? null : options[0])
  const textoValor = [actual?.label ?? placeholder].find((t) => typeof t === 'string')

  // Opciones visibles (con su posición original) según la búsqueda; `activo` es un índice de esta lista.
  const visibles = useMemo(() => {
    const q = quitarAcentos(consulta.trim())
    const todas = options.map((o, i) => ({ o, i }))
    return q ? todas.filter(({ o }) => quitarAcentos(o.label).includes(q)) : todas
  }, [options, consulta])
  const total = visibles.length + (accion ? 1 : 0)

  useEffect(() => {
    if (!abierto) return undefined
    const fuera = (e) => !caja.current?.contains(e.target) && setAbierto(false)
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [abierto])

  // Dónde cabe la lista: abajo o arriba del botón (la que tenga más espacio), con su alto máximo, y a qué lado alinearla.
  useLayoutEffect(() => {
    if (!abierto) return undefined
    const colocar = () => {
      const el = panel.current
      if (!el || !boton.current) return
      const b = boton.current.getBoundingClientRect()
      const abajo = window.innerHeight - b.bottom - MARGEN
      const encima = b.top - MARGEN
      const alto = Math.min(el.scrollHeight, 280)
      const arriba = abajo < alto && encima > abajo
      const derecha = b.left + Math.max(el.offsetWidth, b.width) > window.innerWidth - 8
      const nuevo = { arriba, derecha, alto: Math.max(120, (arriba ? encima : abajo) - 6) }
      setLugar((l) => (l.arriba === nuevo.arriba && l.derecha === nuevo.derecha && l.alto === nuevo.alto ? l : nuevo))
    }
    colocar()
    window.addEventListener('resize', colocar)
    return () => window.removeEventListener('resize', colocar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto])

  // Al abrir: la elegida a la vista y, con búsqueda, el cursor en su caja.
  useEffect(() => {
    if (!abierto) return
    const el = panel.current?.querySelector('[aria-selected="true"]')
    mostrar(panel.current, el, conBusqueda ? 52 : 0, true)
    if (conBusqueda) campo.current?.focus({ preventScroll: true })
  }, [abierto, conBusqueda])

  // Con el teclado, la opción activa siempre queda a la vista.
  useEffect(() => {
    if (!abierto || !porTeclado) return
    mostrar(panel.current, panel.current?.querySelector(`[id="${id}-${activo}"]`), conBusqueda ? 52 : 0, false)
  }, [abierto, porTeclado, activo, conBusqueda, id])

  const abrir = () => {
    setConsulta('')
    setPorTeclado(false)
    setActivo(Math.max(0, options.findIndex((o) => igual(o.value, value))))
    setAbierto(true)
  }
  const cerrar = (devolverFoco) => {
    setAbierto(false)
    if (devolverFoco) boton.current?.focus({ preventScroll: true })
  }
  const elegir = (j) => {
    cerrar(true)
    if (j < visibles.length) onChange(visibles[j].o.value)
    else accion?.onClick()
  }
  const mover = (paso, absoluto) => {
    setPorTeclado(true)
    setActivo((i) => (absoluto != null ? absoluto : (i + paso + total) % total))
  }
  const tecla = (e) => {
    const enBoton = e.target === boton.current
    if (!abierto) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault()
        abrir()
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      cerrar(true)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (total) mover(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (total) mover(-1)
    } else if (e.key === 'Home' && (enBoton || !consulta)) {
      e.preventDefault()
      if (total) mover(0, 0)
    } else if (e.key === 'End' && (enBoton || !consulta)) {
      e.preventDefault()
      if (total) mover(0, total - 1)
    } else if (e.key === 'Enter' || (e.key === ' ' && enBoton)) {
      e.preventDefault()
      if (total) elegir(Math.min(activo, total - 1))
    } else if (e.key === 'Tab') setAbierto(false)
  }

  const claseLista = [
    'ui-desplegable__lista',
    lista.saliendo ? 'is-saliendo' : '',
    lugar.arriba ? 'is-arriba' : '',
    lugar.derecha ? 'is-derecha' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const idActivo = abierto && total ? `${id}-${Math.min(activo, total - 1)}` : undefined

  return (
    <div className={`nc-field ui-desplegable${error ? ' is-error' : ''}${disabled ? ' is-disabled' : ''}`} ref={caja}>
      {label && (
        <span className="nc-field__label" id={`${id}-etiqueta`}>
          {label}
        </span>
      )}
      <div className="ui-desplegable__caja" onKeyDown={tecla}>
        <button
          ref={boton}
          type="button"
          className={`nc-input ui-desplegable__boton${size === 'sm' ? ' nc-input--sm' : ''}${abierto ? ' is-focus' : ''}${disabled ? ' is-disabled' : ''}${error ? ' is-error' : ''}`}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-haspopup="listbox"
          aria-expanded={abierto}
          aria-label={ariaLabel}
          title={title}
          aria-labelledby={label ? `${id}-etiqueta ${id}-valor` : undefined}
          aria-activedescendant={conBusqueda ? undefined : idActivo}
          aria-controls={`${id}-lista`}
          onClick={() => (abierto ? setAbierto(false) : abrir())}
        >
          {icon && <Icon name={icon} size={18} />}
          {/* El texto completo va en el title: el valor se recorta con «…» cuando el botón es angosto. */}
          <span className={`ui-desplegable__valor${actual ? '' : ' is-vacio'}`} id={`${id}-valor`} title={textoValor}>
            {actual?.label ?? placeholder}
          </span>
          <Icon name="chevron-down" size={18} className="nc-select__chev" />
        </button>
        {lista.montado && (
          <div
            ref={panel}
            className={claseLista}
            style={lugar.alto ? { '--lista-alto': `${lugar.alto}px` } : undefined}
          >
            {conBusqueda && (
              <div className="ui-desplegable__buscar">
                <Icon name="search" size={16} />
                <input
                  ref={campo}
                  type="search"
                  value={consulta}
                  placeholder={placeholderBusqueda}
                  aria-label={placeholderBusqueda}
                  aria-controls={`${id}-lista`}
                  aria-activedescendant={idActivo}
                  autoComplete="off"
                  onChange={(e) => {
                    setConsulta(e.target.value)
                    setActivo(0)
                    setPorTeclado(true)
                  }}
                />
              </div>
            )}
            <ul className="ui-desplegable__opciones" role="listbox" id={`${id}-lista`} aria-labelledby={label ? `${id}-etiqueta` : undefined}>
              {visibles.map(({ o }, j) => {
                const elegida = igual(o.value, value)
                const nuevoGrupo = o.grupo && o.grupo !== visibles[j - 1]?.o.grupo
                return [
                  nuevoGrupo && (
                    <li key={`grupo-${o.grupo}`} role="presentation" className="ui-desplegable__grupo">
                      {o.grupo}
                    </li>
                  ),
                  <li
                    key={o.value}
                    id={`${id}-${j}`}
                    role="option"
                    aria-selected={elegida}
                    title={typeof o.label === 'string' ? o.label : undefined}
                    className={`ui-desplegable__opcion${j === activo ? ' is-activa' : ''}${elegida ? ' is-elegida' : ''}${j === activo && porTeclado ? ' is-teclado' : ''}`}
                    onMouseMove={() => {
                      if (j !== activo || porTeclado) {
                        setActivo(j)
                        setPorTeclado(false)
                      }
                    }}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => elegir(j)}
                  >
                    <span>{o.label}</span>
                    {elegida && <Check size={16} />}
                  </li>,
                ]
              })}
              {conBusqueda && !visibles.length && (
                <li role="presentation" className="ui-desplegable__vacio">
                  Sin resultados
                </li>
              )}
              {accion && (
                <li
                  id={`${id}-${visibles.length}`}
                  role="option"
                  aria-selected={false}
                  className={`ui-desplegable__opcion ui-desplegable__accion${activo === visibles.length ? ' is-activa' : ''}${activo === visibles.length && porTeclado ? ' is-teclado' : ''}`}
                  onMouseMove={() => {
                    if (activo !== visibles.length || porTeclado) {
                      setActivo(visibles.length)
                      setPorTeclado(false)
                    }
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => elegir(visibles.length)}
                >
                  {accion.icon && <Icon name={accion.icon} size={16} />}
                  <span>{accion.label}</span>
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
      {error ? (
        <span className="nc-field__msg nc-field__msg--error">
          <Icon name="octagon-alert" size={14} />
          {error}
        </span>
      ) : hint ? (
        <span className="nc-field__msg">{hint}</span>
      ) : null}
    </div>
  )
}

// Misma forma de uso que el Select del sistema de diseño (opciones como texto u objeto y
// onChange con un evento), pero con la lista de Núcleo. Se usa en todas las pantallas.
export function Select({ onChange, options = [], ...resto }) {
  return (
    <Desplegable
      {...resto}
      options={options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o))}
      onChange={(value) => onChange?.({ target: { value } })}
    />
  )
}
