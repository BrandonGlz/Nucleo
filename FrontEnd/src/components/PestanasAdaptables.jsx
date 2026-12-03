import { useLayoutEffect, useRef, useState } from 'react'
import { Tabs } from '../design-system/componentes/index.js'
import { Desplegable } from './Desplegable'

// Filtro por tipo de una barra de tabla: pestañas (Tabs sm) en un solo renglón de 36 px; si no caben en
// el ancho de la barra (se mide el ancho natural de las pestañas contra el de su contenedor, no un
// punto fijo, porque cambian con las cuentas y los contadores) se muestra en su lugar un Desplegable
// con las mismas opciones: «Alertas (164)». Las pestañas se quedan montadas y ocultas para poder medirlas.
// items: [{ id, label, count? }] · el padre decide qué pasa en onChange (no hay lógica de filtro aquí).
export function PestanasAdaptables({ items, value, onChange, ariaLabel = 'Tipo' }) {
  const caja = useRef(null)
  const pestanas = useRef(null)
  const [compacto, setCompacto] = useState(false)

  useLayoutEffect(() => {
    const barra = caja.current?.parentElement
    const medida = pestanas.current
    if (!barra || !medida) return undefined
    const medir = () => setCompacto(medida.offsetWidth > barra.clientWidth + 0.5)
    medir()
    if (typeof ResizeObserver === 'undefined') return undefined
    const obs = new ResizeObserver(medir)
    obs.observe(barra)
    obs.observe(medida)
    return () => obs.disconnect()
  }, [])

  return (
    <div ref={caja} className={`ui-pestanas${compacto ? ' is-compacto' : ''}`}>
      <div ref={pestanas} className="ui-pestanas__tabs" aria-hidden={compacto || undefined} inert={compacto || undefined}>
        <Tabs size="sm" items={items} value={value} onChange={onChange} />
      </div>
      {compacto && (
        <Desplegable
          size="sm"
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
