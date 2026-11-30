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

// Asas de tamaño: los 4 lados y las 4 esquinas.
const ASAS = [
  ['izq', 'Ajustar el lado izquierdo'],
  ['der', 'Ajustar el lado derecho'],
  ['arr', 'Ajustar el lado de arriba'],
  ['aba', 'Ajustar el lado de abajo'],
  ['izq-arr', 'Ajustar la esquina superior izquierda'],
  ['der-arr', 'Ajustar la esquina superior derecha'],
  ['izq-aba', 'Ajustar la esquina inferior izquierda'],
  ['der-aba', 'Ajustar la esquina inferior derecha'],
]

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
  escala = 1,
  ajuste = 1,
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
  // Se usa el alto medido siempre que exista (pantalla y captura PNG); la impresión a PDF no se
  // puede medir antes de imprimir y usa el alto estimado.
  const altoFinal = altoCuerpo > 30 ? altoCuerpo : impresion ? Math.max(60, alto || 100) : Math.max(80, alto || 120)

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
      // El puntero se mueve en píxeles de pantalla; con zoom, una celda mide paso × escala.
      pasoX: Math.max(1, paso.x * escala),
      pasoY: Math.max(1, paso.y * escala),
      modo,
      estado: null,
    }
    const mover = (e) => {
      // Se avanza al ritmo del cuadro del fondo: media celda («fina»), una o dos («amplia»).
      const celX = Math.round((e.clientX - inicio.x) / (inicio.pasoX * ajuste)) * ajuste
      const celY = Math.round((e.clientY - inicio.y) / (inicio.pasoY * ajuste)) * ajuste
      // Redimensionar por cualquiera de los 4 lados o esquinas: «izq»/«arr» mueven el origen y
      // achican/agrandan desde ahí; «der»/«aba» cambian solo el tamaño. Mover no cambia el tamaño.
      const lados = modo === 'mover' ? '' : modo
      let x = inicio.cardX
      let y = inicio.cardY
      let w = inicio.cardW
      let h = inicio.cardH
      if (modo === 'mover') {
        x += celX
        y += celY
      }
      if (lados.includes('der')) w = Math.max(1, inicio.cardW + celX)
      if (lados.includes('aba')) h = Math.max(1, inicio.cardH + celY)
      if (lados.includes('izq')) {
        const d = Math.min(celX, inicio.cardW - 1)
        x = inicio.cardX + d
        w = inicio.cardW - d
      }
      if (lados.includes('arr')) {
        const d = Math.min(celY, inicio.cardH - 1)
        y = inicio.cardY + d
        h = inicio.cardH - d
      }
      const valido = alPrevisualizar
        ? alPrevisualizar(tarjeta.id, x, y, w, h) !== false
        : modo === 'mover'
          ? alValidarTarjeta?.(tarjeta.id, x, y, inicio.cardW, inicio.cardH) !== false
          : alValidarTarjeta?.(tarjeta.id, x, y, w, h) !== false
      // Al mover, la tarjeta sigue al puntero con libertad y la silueta marca la celda donde quedará.
      const libre = modo === 'mover'
      const siguiente = {
        modo,
        dx: libre ? (e.clientX - inicio.x) / escala : (x - inicio.cardX) * paso.x,
        dy: libre ? (e.clientY - inicio.y) / escala : (y - inicio.cardY) * paso.y,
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
      else alRedimensionarTarjeta?.(tarjeta.id, estado.w, estado.h, estado.x, estado.y)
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
    const dx = evento.key === 'ArrowRight' ? ajuste : evento.key === 'ArrowLeft' ? -ajuste : 0
    const dy = evento.key === 'ArrowDown' ? ajuste : evento.key === 'ArrowUp' ? -ajuste : 0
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

  // Al redimensionar, la tarjeta no se deforma ni se escala (antes crecía desde la esquina contraria
  // y parecía irse al otro lado): se queda en su lugar y la silueta marca el tamaño nuevo.
  const estiloGesto = gesto?.modo === 'mover'
    ? { transform: `translate3d(${gesto.dx}px, ${gesto.dy}px, 0)` }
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
      style={{ gridColumn: `${gesto.x * 2 + 1} / span ${gesto.w * 2}`, gridRow: `${gesto.y * 2 + 1} / span ${gesto.h * 2}` }}
    />
  ) : null
  return (
    <>
    {silueta}
    <Card
      ref={tarjetaRef}
      className={`ui-analitica__tarjeta${tarjeta.tipo === 'kpi' && tarjeta.w <= 6 ? ' ui-analitica__tarjeta--kpi-corta' : ''}${editor ? ' ui-analitica__tarjeta--editando' : ''}${seleccionada ? ' is-seleccionada' : ''}${gesto ? (gesto.modo === 'mover' ? ' is-arrastrando' : ' is-redimensionando') : ''}${gesto && !gesto.valido ? ' is-invalida' : ''}${impresion ? ' ui-analitica__tarjeta--impresa' : ''}`}
      style={{
        // La rejilla CSS va en medias celdas (48 × 24): una celda ocupa dos pistas.
        gridColumn: `${tarjeta.x * 2 + 1} / span ${tarjeta.w * 2}`,
        gridRow: `${tarjeta.y * 2 + 1} / span ${tarjeta.h * 2}`,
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
      data-titulo={tarjeta.apariencia?.titulo}
      data-letra-titulo={tarjeta.apariencia?.letra_titulo}
      data-alinear={tarjeta.apariencia?.alinear}
      data-borde={tarjeta.apariencia?.borde}
      data-esquinas={tarjeta.apariencia?.esquinas}
      data-sombra={tarjeta.apariencia?.sombra}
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
            {ASAS.map(([lados, nombre]) => (
              <button
                key={lados}
                type="button"
                className={`ui-editor__resize ui-editor__resize--${lados}`}
                aria-label={`${nombre} de ${tarjeta.titulo}`}
                onPointerDown={(e) => empezarGesto(e, lados)}
              />
            ))}
          </>
        )}
      </div>
    </Card>
    </>
  )
}
