import { useEffect, useRef, useState } from 'react'
import { Card, EmptyState, Icon, Skeleton } from '../../design-system/componentes/index.js'
import { MenuAcciones } from '../../components/MenuAcciones'
import { ContenidoTarjeta } from './Tarjetas'
import { variablesTarjeta } from './colores'

function Cargando({ alto }) {
  return (
    <div className="ui-analitica__cargando" aria-busy="true">
      <Skeleton height={Math.max(16, Math.min(28, alto * 0.12))} width="46%" />
      <Skeleton height={Math.max(12, Math.min(22, alto * 0.1))} width="70%" />
      {alto > 90 && <Skeleton height={Math.max(28, alto * 0.35)} />}
    </div>
  )
}

export function Tarjeta({
  tarjeta,
  datos,
  cargando,
  alto,
  cruzado,
  alSeleccionar,
  alQuitarFiltro,
  alExportar,
  alGenerarHallazgos,
  generandoHallazgos,
  hallazgos,
  errorHallazgos,
  alReintentar,
  editor = false,
  seleccionada = false,
  alSeleccionarTarjeta,
  alMoverTarjeta,
  alRedimensionarTarjeta,
  alQuitarTarjeta,
  alValidarTarjeta,
  previsualizacion = null,
  movida = false,
  alPrevisualizar,
  alTerminarPrevisualizacion,
  paso = { x: 30, y: 20 },
  impresion = false,
  actualizando = false,
  indice = 0,
}) {
  const [altoCuerpo, setAltoCuerpo] = useState(0)
  const [gesto, setGesto] = useState(null)
  const cuerpo = useRef(null)
  const tarjetaRef = useRef(null)
  const gestoRef = useRef(null)
  useEffect(() => {
    const nodo = cuerpo.current
    if (!nodo || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver((entradas) => {
      const h = Math.round(entradas[0].contentRect.height)
      if (h > 0) setAltoCuerpo((previo) => (Math.abs(previo - h) > 2 ? h : previo))
    })
    observer.observe(nodo)
    return () => observer.disconnect()
  }, [])
  useEffect(() => () => {
    const actual = gestoRef.current
    if (!actual) return
    window.removeEventListener('pointermove', actual.mover)
    window.removeEventListener('pointerup', actual.terminar)
    window.removeEventListener('pointercancel', actual.terminar)
  }, [])
  const menu = [
    tarjeta.tipo !== 'hallazgos' && {
      label: 'Exportar datos (CSV)',
      icon: 'download',
      onClick: () => alExportar?.(tarjeta),
    },
    cruzado && {
      label: 'Quitar filtro',
      icon: 'x',
      onClick: () => alQuitarFiltro?.(),
    },
  ].filter(Boolean)
  const altoFinal = impresion ? Math.max(60, alto || 100) : altoCuerpo > 30 ? altoCuerpo : Math.max(80, alto || 120)

  const limpiarGesto = () => {
    const actual = gestoRef.current
    if (actual) {
      window.removeEventListener('pointermove', actual.mover)
      window.removeEventListener('pointerup', actual.terminar)
      window.removeEventListener('pointercancel', actual.terminar)
    }
    gestoRef.current = null
  }

  const empezarGesto = (evento, modo) => {
    if (!editor || evento.button !== 0) return
    evento.preventDefault()
    evento.stopPropagation()
    alSeleccionarTarjeta?.(tarjeta.id)
    tarjetaRef.current?.focus()
    const inicio = {
      x: evento.clientX,
      y: evento.clientY,
      cardX: tarjeta.x,
      cardY: tarjeta.y,
      cardW: tarjeta.w,
      cardH: tarjeta.h,
      pasoX: Math.max(1, paso.x),
      pasoY: Math.max(1, paso.y),
      modo,
      estado: null,
    }
    const mover = (e) => {
      const celX = Math.round((e.clientX - inicio.x) / inicio.pasoX)
      const celY = Math.round((e.clientY - inicio.y) / inicio.pasoY)
      const x = modo === 'mover' ? inicio.cardX + celX : inicio.cardX
      const y = modo === 'mover' ? inicio.cardY + celY : inicio.cardY
      // Al mover, el tamaño no cambia (antes crecía o se encogía con el puntero y casi nada «cabía»).
      const w = modo === 'mover' || modo === 'redimensionar-y' ? inicio.cardW : Math.max(1, inicio.cardW + celX)
      const h = modo === 'mover' || modo === 'redimensionar-x' ? inicio.cardH : Math.max(1, inicio.cardH + celY)
      const valido = alPrevisualizar
        ? alPrevisualizar(tarjeta.id, x, y, w, h) !== false
        : modo === 'mover'
          ? alValidarTarjeta?.(tarjeta.id, x, y, inicio.cardW, inicio.cardH) !== false
          : alValidarTarjeta?.(tarjeta.id, x, y, w, h) !== false
      // Al mover, la tarjeta sigue al puntero con libertad y la silueta marca la celda donde quedará.
      const libre = modo === 'mover'
      const siguiente = {
        modo,
        dx: libre ? e.clientX - inicio.x : (x - inicio.cardX) * inicio.pasoX,
        dy: libre ? e.clientY - inicio.y : (y - inicio.cardY) * inicio.pasoY,
        x, y, w, h, valido,
      }
      inicio.estado = siguiente
      setGesto(siguiente)
    }
    const terminar = () => {
      const estado = inicio.estado
      limpiarGesto()
      setGesto(null)
      alTerminarPrevisualizacion?.()
      if (!estado?.valido) return
      if (modo === 'mover') alMoverTarjeta?.(tarjeta.id, estado.x, estado.y)
      else alRedimensionarTarjeta?.(tarjeta.id, estado.w, estado.h)
    }
    gestoRef.current = { mover, terminar }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', terminar)
    window.addEventListener('pointercancel', terminar)
  }

  const alTecla = (evento) => {
    if (!editor) return
    if (evento.key === 'Delete' || evento.key === 'Backspace') {
      evento.preventDefault()
      alQuitarTarjeta?.(tarjeta.id)
      return
    }
    const dx = evento.key === 'ArrowRight' ? 1 : evento.key === 'ArrowLeft' ? -1 : 0
    const dy = evento.key === 'ArrowDown' ? 1 : evento.key === 'ArrowUp' ? -1 : 0
    if (!dx && !dy) return
    evento.preventDefault()
    if (evento.shiftKey) {
      const w = Math.max(1, tarjeta.w + dx)
      const h = Math.max(1, tarjeta.h + dy)
      if (alValidarTarjeta?.(tarjeta.id, tarjeta.x, tarjeta.y, w, h) !== false) alRedimensionarTarjeta?.(tarjeta.id, w, h)
    } else {
      const x = tarjeta.x + dx
      const y = tarjeta.y + dy
      if (alValidarTarjeta?.(tarjeta.id, x, y, tarjeta.w, tarjeta.h) !== false) alMoverTarjeta?.(tarjeta.id, x, y)
    }
  }

  const escala = gesto && gesto.modo !== 'mover'
    ? `scale(${gesto.w / tarjeta.w}, ${gesto.h / tarjeta.h})`
    : null
  const origen = gesto?.modo === 'redimensionar-x'
    ? 'right center'
    : gesto?.modo === 'redimensionar-y'
      ? 'center bottom'
      : 'bottom right'
  const estiloGesto = gesto?.modo === 'mover'
    ? { transform: `translate3d(${gesto.dx}px, ${gesto.dy}px, 0)` }
    : escala
      ? { transform: escala, transformOrigin: origen }
      : undefined
  const desplazamiento = !gesto && !movida && previsualizacion &&
    (previsualizacion.x !== tarjeta.x || previsualizacion.y !== tarjeta.y)
    ? {
        transform: `translate3d(${(previsualizacion.x - tarjeta.x) * paso.x}px, ${(previsualizacion.y - tarjeta.y) * paso.y}px, 0)`,
      }
    : undefined
  const silueta = editor && gesto && (gesto.x !== tarjeta.x || gesto.y !== tarjeta.y || gesto.w !== tarjeta.w || gesto.h !== tarjeta.h) ? (
    <div
      className={`ui-editor__silueta${gesto.valido ? '' : ' is-invalida'}`}
      aria-hidden
      style={{ gridColumn: `${gesto.x + 1} / span ${gesto.w}`, gridRow: `${gesto.y + 1} / span ${gesto.h}` }}
    />
  ) : null
  return (
    <>
    {silueta}
    <Card
      ref={tarjetaRef}
      className={`ui-analitica__tarjeta${tarjeta.tipo === 'kpi' && tarjeta.w <= 6 ? ' ui-analitica__tarjeta--kpi-corta' : ''}${editor ? ' ui-analitica__tarjeta--editando' : ''}${seleccionada ? ' is-seleccionada' : ''}${gesto ? ' is-arrastrando' : ''}${gesto && !gesto.valido ? ' is-invalida' : ''}${impresion ? ' ui-analitica__tarjeta--impresa' : ''}`}
      style={{
        gridColumn: `${tarjeta.x + 1} / span ${tarjeta.w}`,
        gridRow: `${tarjeta.y + 1} / span ${tarjeta.h}`,
        '--tarjeta-alto': `${tarjeta.h}`,
        '--tarjeta-indice': indice,
        ...variablesTarjeta(tarjeta),
        ...estiloGesto,
        ...desplazamiento,
      }}
      onPointerDown={editor ? (e) => {
        // Se arrastra desde cualquier parte de la tarjeta; los botones (menú, asas) conservan su acción.
        if (e.target.closest('button, a, input, select, textarea, [role="menu"], [role="menuitem"]')) {
          alSeleccionarTarjeta?.(tarjeta.id)
          return
        }
        empezarGesto(e, 'mover')
      } : undefined}
      onKeyDown={editor ? alTecla : undefined}
      tabIndex={editor ? 0 : undefined}
      aria-label={editor ? `Editar ${tarjeta.titulo}` : undefined}
    >
      <div className="ui-analitica__tarjeta-cabeza">
        <h3 title={tarjeta.titulo}>{tarjeta.titulo}</h3>
        {!impresion && !editor && menu.length ? <MenuAcciones items={menu} label={`Opciones de ${tarjeta.titulo}`} /> : null}
      </div>
      <div className={`ui-analitica__tarjeta-cuerpo${actualizando ? ' is-actualizando' : ''}`} ref={cuerpo}>
        {cargando && !datos ? (
          <Cargando alto={altoFinal} />
        ) : datos?.error ? (
          <div className="ui-analitica__error" role="alert">
            <Icon name="octagon-alert" size={18} />
            <span>No se pudo calcular esta tarjeta.</span>
            {alReintentar && (
              <button type="button" className="ui-analitica__reintentar" onClick={alReintentar}>
                Reintentar
              </button>
            )}
          </div>
        ) : datos?.sin_datos ? (
          // En tarjetas bajas (KPI) el ícono no cabe: solo el texto.
          altoFinal < 120 ? (
            <p className="ui-analitica__sin-datos">Sin datos en el periodo</p>
          ) : (
            <EmptyState compact icon="activity" title="Sin datos en el periodo" />
          )
        ) : (
          <ContenidoTarjeta
            tarjeta={tarjeta}
            datos={datos}
            alto={altoFinal}
            // Solo la tarjeta de origen resalta su elemento; las demás ya vienen filtradas y no se atenúan.
            cruzado={cruzado?.origen === tarjeta.id ? cruzado : null}
            alSeleccionar={alSeleccionar}
            alGenerar={() => alGenerarHallazgos?.(tarjeta)}
            generando={generandoHallazgos}
            hallazgos={hallazgos}
            errorHallazgos={errorHallazgos}
            impresion={impresion}
          />
        )}
        {editor && (
          <>
            <button
              type="button"
              className="ui-editor__resize ui-editor__resize--derecha"
              aria-label={`Cambiar ancho de ${tarjeta.titulo}`}
              onPointerDown={(e) => empezarGesto(e, 'redimensionar-x')}
            />
            <button
              type="button"
              className="ui-editor__resize ui-editor__resize--abajo"
              aria-label={`Cambiar alto de ${tarjeta.titulo}`}
              onPointerDown={(e) => empezarGesto(e, 'redimensionar-y')}
            />
            <button
              type="button"
              className="ui-editor__resize ui-editor__resize--esquina"
              aria-label={`Redimensionar ${tarjeta.titulo}`}
              onPointerDown={(e) => empezarGesto(e, 'redimensionar')}
            />
          </>
        )}
      </div>
    </Card>
    </>
  )
}
