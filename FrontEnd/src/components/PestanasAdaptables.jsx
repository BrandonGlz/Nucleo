import { useLayoutEffect, useRef, useState } from 'react'
import { Tabs } from '../design-system/componentes/index.js'
import { Desplegable } from './Desplegable'

// Pestañas que, si no caben, se vuelven un Desplegable con las mismas opciones: «Pendientes (3)».
// Sirve para las dos formas: de filtro (size="sm", sin ícono, en la barra de su tarjeta) y de sección (con
// `icon`; el desplegable muestra el ícono de la elegida). Se mide el ancho natural de las pestañas contra el
// espacio que les deja su barra, no contra un punto fijo, porque cambian con las cuentas y los contadores:
// - barra que baja de renglón (flex-wrap): las pestañas pueden ocupar un renglón propio, todo el ancho;
// - barra de un solo renglón: se descuenta lo que ocupan sus vecinos (su min-width si lo tienen, p. ej. el
//   buscador que se encoge; si no, su ancho, p. ej. el botón CSV) y los huecos entre ellos.
// Las pestañas se quedan montadas y ocultas para poder medirlas.
// items: [{ id, label (texto), count?, atencion?, icon? }] · el padre decide qué pasa en onChange.
export function PestanasAdaptables({ items, value, onChange, ariaLabel = 'Tipo', size = 'sm', className }) {
  const caja = useRef(null)
  const pestanas = useRef(null)
  const [compacto, setCompacto] = useState(false)

  useLayoutEffect(() => {
    const propia = caja.current
    const barra = propia?.parentElement
    const medida = pestanas.current?.firstElementChild
    if (!barra || !medida) return undefined
    const medir = () => {
      const estilo = getComputedStyle(barra)
      let libre = barra.clientWidth - (parseFloat(estilo.paddingLeft) || 0) - (parseFloat(estilo.paddingRight) || 0)
      if (estilo.flexWrap === 'nowrap') {
        const hueco = parseFloat(estilo.columnGap) || 0
        for (const vecino of barra.children) {
          if (vecino === propia || vecino.offsetParent === null) continue
          const minimo = parseFloat(getComputedStyle(vecino).minWidth)
          libre -= (minimo > 0 ? minimo : vecino.offsetWidth) + hueco
        }
      }
      setCompacto(medida.offsetWidth > libre + 0.5)
    }
    medir()
    if (typeof ResizeObserver === 'undefined') return undefined
    const obs = new ResizeObserver(medir)
    obs.observe(barra)
    obs.observe(medida)
    return () => obs.disconnect()
  }, [])

  const elegida = items.find((i) => i.id === value)
  return (
    <div ref={caja} className={`ui-pestanas${compacto ? ' is-compacto' : ''}${className ? ` ${className}` : ''}`}>
      <div ref={pestanas} className="ui-pestanas__tabs" aria-hidden={compacto || undefined} inert={compacto || undefined}>
        <Tabs size={size} items={items} value={value} onChange={onChange} ariaLabel={ariaLabel} />
      </div>
      {compacto && (
        <Desplegable
          size="sm"
          icon={elegida?.icon}
          ariaLabel={ariaLabel}
          title={ariaLabel}
          value={value}
          onChange={onChange}
          options={items.map((i) => ({ value: i.id, label: i.count != null ? `${i.label} (${i.count})` : i.label }))}
        />
      )}
    </div>
  )
}
