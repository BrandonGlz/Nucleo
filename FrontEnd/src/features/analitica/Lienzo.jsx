import { useEffect, useRef, useState } from 'react'
import { EmptyState } from '../../design-system/componentes/index.js'
import { Tarjeta } from './Tarjeta'
import { LIMITES, TIPOS } from './catalogo'

export function Lienzo({
  pagina,
  datosPagina,
  cargando,
  actualizando = false,
  cruzado,
  alSeleccionar,
  alQuitarFiltro,
  alExportar,
  alGenerarHallazgos,
  generandoHallazgos,
  hallazgos,
  errorHallazgos,
  alReintentar,
  innerRef,
  pie,
  editor = false,
  seleccion = null,
  alSeleccionarTarjeta,
  alMoverTarjeta,
  alRedimensionarTarjeta,
  alQuitarTarjeta,
  alValidarTarjeta,
  previsualizacion = null,
  alPrevisualizar,
  alTerminarPrevisualizacion,
  tipoArrastre = null,
  alSoltarTipo,
  alCancelarArrastre,
  impresion = false,
  zoom = 1,
}) {
  const area = useRef(null)
  const pieRef = useRef(null)
  const [tam, setTam] = useState({ ancho: 0, alto: 0 })
  const [destino, setDestino] = useState(null)
  const hayPie = Boolean(pie)
  useEffect(() => {
    const nodo = area.current
    if (impresion || !nodo || typeof ResizeObserver === 'undefined') return undefined
    const observar = () => {
      const ancho = Math.max(0, nodo.clientWidth)
      // El pie (pestañas) vive dentro del área: se descuenta para que el lienzo no lo empuje.
      const altoPie = hayPie ? (pieRef.current?.offsetHeight || 36) + 10 : 0
      const alto = Math.max(0, nodo.clientHeight - altoPie)
      if (!ancho || !alto) return
      // El lienzo (al consultar y en el editor, igual) ocupa el espacio disponible y solo se limita
      // en proporciones extremas (muy ancho o muy alto).
      const [minima, maxima] = [1.25, 2.4]
      const razon = ancho / alto
      // El zoom del editor agranda o achica el lienzo ajustado; el área se desplaza si no cabe.
      const z = editor ? zoom : 1
      let final = { ancho, alto }
      if (razon > maxima) final = { ancho: alto * maxima, alto }
      else if (razon < minima) final = { ancho, alto: ancho / minima }
      setTam({ ancho: Math.round(final.ancho * z), alto: Math.round(final.alto * z) })
    }
    observar()
    const observer = new ResizeObserver(observar)
    observer.observe(nodo)
    return () => observer.disconnect()
  }, [impresion, hayPie, editor, zoom])
  // Paso de una celda (columna o fila + separación), con --lienzo-margen 16 y --lienzo-gap 12.
  const paso = {
    x: tam.ancho ? (tam.ancho - 32 + 12) / 24 : 30,
    y: tam.alto ? (tam.alto - 32 + 12) / 12 : 20,
  }
  const altoTarjeta = (fila) => {
    // Mismos valores que --lienzo-margen (16) y --lienzo-gap (12) en analitica.css.
    const alto = tam.alto || 540
    return Math.round(((alto - 32 - 11 * 12) / 12) * fila + 12 * (fila - 1))
  }
  const celdaDe = (evento) => {
    const tipo = tipoArrastre
    if (!tipo || !TIPOS[tipo]) return null
    const nodo = evento.currentTarget
    const rect = nodo.getBoundingClientRect()
    const estilo = getComputedStyle(nodo)
    const padL = parseFloat(estilo.paddingLeft) || 0
    const padT = parseFloat(estilo.paddingTop) || 0
    const padR = parseFloat(estilo.paddingRight) || 0
    const padB = parseFloat(estilo.paddingBottom) || 0
    const gapX = parseFloat(estilo.columnGap) || 0
    const gapY = parseFloat(estilo.rowGap) || 0
    const columnas = LIMITES.columnas
    const filas = LIMITES.filas
    const cw = (rect.width - padL - padR - gapX * (columnas - 1)) / columnas
    const ch = (rect.height - padT - padB - gapY * (filas - 1)) / filas
    if (cw <= 0 || ch <= 0) return null
    const [w, h] = TIPOS[tipo].minimo
    const x = Math.max(0, Math.min(columnas - w, Math.floor((evento.clientX - rect.left - padL) / (cw + gapX))))
    const y = Math.max(0, Math.min(filas - h, Math.floor((evento.clientY - rect.top - padT) / (ch + gapY))))
    return { x, y, w, h }
  }
  const alArrastrarSobre = (evento) => {
    if (!tipoArrastre) return
    evento.preventDefault()
    evento.dataTransfer.dropEffect = 'copy'
    setDestino(celdaDe(evento))
  }
  const alSalirArrastre = (evento) => {
    if (evento.currentTarget.contains(evento.relatedTarget)) return
    setDestino(null)
  }
  const alSoltar = (evento) => {
    if (!tipoArrastre) return
    evento.preventDefault()
    const celda = celdaDe(evento)
    setDestino(null)
    if (celda) alSoltarTipo?.(tipoArrastre, celda.x, celda.y)
    alCancelarArrastre?.()
  }
  return (
    <div className={`ui-analitica__area${editor && zoom !== 1 ? ' is-zoom' : ''}`} ref={area}>
      <div
        ref={innerRef}
        className={`ui-analitica__lienzo${editor ? ' ui-analitica__lienzo--editor' : ''}${impresion ? ' ui-analitica__lienzo--impreso' : ''}`}
        style={tam.ancho ? { '--lienzo-ancho': `${tam.ancho}px`, '--lienzo-alto': `${tam.alto}px` } : undefined}
        onDragOver={editor ? alArrastrarSobre : undefined}
        onDragLeave={editor ? alSalirArrastre : undefined}
        onDrop={editor ? alSoltar : undefined}
      >
        {(pagina?.tarjetas || []).map((tarjeta, indice) => (
          <Tarjeta
            key={tarjeta.id}
            indice={indice}
            actualizando={actualizando}
            tarjeta={tarjeta}
            datos={datosPagina?.tarjetas?.[tarjeta.id]}
            cargando={cargando}
            alto={altoTarjeta(tarjeta.h)}
            cruzado={cruzado}
            alSeleccionar={(seleccion) => alSeleccionar(tarjeta, seleccion)}
            alQuitarFiltro={alQuitarFiltro}
            alExportar={alExportar}
            alGenerarHallazgos={alGenerarHallazgos}
            generandoHallazgos={generandoHallazgos?.[tarjeta.id]}
            hallazgos={hallazgos?.[tarjeta.id]}
            errorHallazgos={errorHallazgos?.[tarjeta.id]}
            alReintentar={alReintentar}
            editor={editor}
            seleccionada={seleccion === tarjeta.id}
            alSeleccionarTarjeta={alSeleccionarTarjeta}
            alMoverTarjeta={alMoverTarjeta}
            alRedimensionarTarjeta={alRedimensionarTarjeta}
            alQuitarTarjeta={alQuitarTarjeta}
            alValidarTarjeta={alValidarTarjeta}
            previsualizacion={previsualizacion?.posiciones?.[tarjeta.id] || null}
            movida={previsualizacion?.movida === tarjeta.id}
            alPrevisualizar={alPrevisualizar}
            alTerminarPrevisualizacion={alTerminarPrevisualizacion}
            paso={paso}
            impresion={impresion}
          />
        ))}
        {editor && tipoArrastre && destino && (
          <div
            className="ui-editor__silueta"
            aria-hidden
            style={{
              gridColumn: `${destino.x + 1} / span ${destino.w}`,
              gridRow: `${destino.y + 1} / span ${destino.h}`,
            }}
          />
        )}
        {!pagina?.tarjetas?.length && (
          <div className="ui-analitica__lienzo-vacio">
            <EmptyState compact icon="layout-dashboard" title="Tablero sin tarjetas" message="Este tablero todavía no tiene tarjetas." />
          </div>
        )}
      </div>
      {hayPie && <div className="ui-analitica__pie" ref={pieRef}>{pie}</div>}
    </div>
  )
}
