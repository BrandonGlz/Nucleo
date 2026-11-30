import { useEffect, useRef, useState } from 'react'
import { EmptyState } from '../../design-system/componentes/index.js'
import { Tarjeta } from './Tarjeta'
import { LIMITES, TIPOS } from './catalogo'
import { ZOOM_PASO, ajustarZoom } from './zoom'
import { AJUSTE_CUADRO, espaciosDe, razonDe } from './apariencia'
import { PALETA } from './colores'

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
  alCambiarZoom,
  lienzo = null,
}) {
  const area = useRef(null)
  const pieRef = useRef(null)
  const [tam, setTam] = useState({ ancho: 0, alto: 0 })
  const [destino, setDestino] = useState(null)
  const hayPie = Boolean(pie)
  const formato = lienzo?.formato || 'auto'
  const { margen, gap } = espaciosDe(lienzo)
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
      // Con un formato fijo (16:9, A4…) la proporción no cambia; si no, se ajusta entre 1.25 y 2.4.
      const fija = razonDe({ formato })
      const [minima, maxima] = fija ? [fija, fija] : [1.25, 2.4]
      const razon = ancho / alto
      let final = { ancho, alto }
      if (razon > maxima) final = { ancho: alto * maxima, alto }
      else if (razon < minima) final = { ancho, alto: ancho / minima }
      setTam({ ancho: Math.round(final.ancho), alto: Math.round(final.alto) })
    }
    observar()
    const observer = new ResizeObserver(observar)
    observer.observe(nodo)
    return () => observer.disconnect()
  }, [impresion, hayPie, formato])
  // Zoom = CSS `zoom` sobre el lienzo ya ajustado: escala tarjetas, letras y gráficas parejo (como
  // una lupa) y el área se desplaza si queda más grande. Exportar e imprimir van siempre al 100 %.
  const escala = impresion ? 1 : zoom
  const zoomRef = useRef(zoom)
  useEffect(() => {
    zoomRef.current = zoom
  }, [zoom])
  useEffect(() => {
    const nodo = area.current
    if (!nodo || !alCambiarZoom || impresion) return undefined
    // Ctrl + rueda: escucha nativa (no pasiva) para que el navegador no haga zoom a toda la página.
    const alRueda = (e) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      alCambiarZoom(ajustarZoom(zoomRef.current, e.deltaY < 0 ? ZOOM_PASO : -ZOOM_PASO))
    }
    nodo.addEventListener('wheel', alRueda, { passive: false })
    return () => nodo.removeEventListener('wheel', alRueda)
  }, [alCambiarZoom, impresion])
  // Paso de una celda (columna o fila + separación), según el margen y la separación del lienzo.
  const paso = {
    x: tam.ancho ? (tam.ancho - 2 * margen + gap) / 24 : 30,
    y: tam.alto ? (tam.alto - 2 * margen + gap) / 12 : 20,
  }
  const altoTarjeta = (fila) => {
    const alto = tam.alto || 540
    return Math.round(((alto - 2 * margen - 11 * gap) / 12) * fila + gap * (fila - 1))
  }
  const celdaDe = (evento) => {
    const tipo = tipoArrastre
    if (!tipo || !TIPOS[tipo]) return null
    const nodo = evento.currentTarget
    const rect = nodo.getBoundingClientRect()
    const estilo = getComputedStyle(nodo)
    // El rectángulo ya viene con zoom; los márgenes del estilo no: se escalan igual.
    const padL = (parseFloat(estilo.paddingLeft) || 0) * escala
    const padT = (parseFloat(estilo.paddingTop) || 0) * escala
    const padR = (parseFloat(estilo.paddingRight) || 0) * escala
    const padB = (parseFloat(estilo.paddingBottom) || 0) * escala
    const gapX = (parseFloat(estilo.columnGap) || 0) * escala
    const gapY = (parseFloat(estilo.rowGap) || 0) * escala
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
    <div className={`ui-analitica__area${escala !== 1 ? ' is-zoom' : ''}`} ref={area}>
      <div
        ref={innerRef}
        className={`ui-analitica__lienzo${editor ? ' ui-analitica__lienzo--editor' : ''}${impresion ? ' ui-analitica__lienzo--impreso' : ''}`}
        data-fondo={lienzo?.fondo || 'blanco'}
        data-cuadro={lienzo?.cuadro || 'normal'}
        style={{
          '--lienzo-margen': `${margen}px`,
          '--lienzo-gap': `${gap}px`,
          ...(PALETA[lienzo?.color] ? { '--lienzo-fondo': PALETA[lienzo.color].suave } : {}),
          ...(tam.ancho ? { '--lienzo-ancho': `${tam.ancho}px`, '--lienzo-alto': `${tam.alto}px`, zoom: escala !== 1 ? escala : undefined } : {}),
        }}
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
            escala={escala}
            ajuste={AJUSTE_CUADRO[lienzo?.cuadro] ?? 1}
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
