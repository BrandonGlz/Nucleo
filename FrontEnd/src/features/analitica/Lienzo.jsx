import { useEffect, useRef, useState } from 'react'
import { Button, EmptyState, Icon } from '../../design-system/componentes/index.js'
import { Tarjeta } from './Tarjeta'
import { LIMITES, TIPOS } from './catalogo'
import { ZOOM_PASO, ajustarZoom, zoomParaCaber } from './zoom'
import { AJUSTE_CUADRO, espaciosDe, razonDe } from './apariencia'
import { PALETA } from './colores'
import { ObservadorTamano } from '../../design-system/componentes/core/nc-lib.js'

// Zona libre más grande (debajo de las tarjetas o a su derecha) cuando el tablero ocupa poco del
// lienzo: se usa para una guía discreta y que el contenido no parezca perdido en una esquina.
// Devuelve la posición en pistas de la rejilla (48 × 24) o null si el espacio está bien aprovechado.
function espacioLibre(tarjetas) {
  if (!tarjetas?.length) return null
  const maxX = Math.max(...tarjetas.map((t) => t.x + t.w))
  const maxY = Math.max(...tarjetas.map((t) => t.y + t.h))
  const debajo = { celdas: (LIMITES.filas - maxY) * LIMITES.columnas, columna: 1, ancho: 48, fila: maxY * 2 + 1, alto: (LIMITES.filas - maxY) * 2 }
  const aLaDerecha = { celdas: (LIMITES.columnas - maxX) * maxY, columna: maxX * 2 + 1, ancho: (LIMITES.columnas - maxX) * 2, fila: 1, alto: maxY * 2 }
  const mejor = debajo.celdas >= aLaDerecha.celdas ? debajo : aLaDerecha
  // Al menos 6 × 3 celdas y casi un tercio del lienzo.
  if (mejor.celdas < LIMITES.columnas * LIMITES.filas * 0.3 || mejor.ancho < 12 || mejor.alto < 6) return null
  return mejor
}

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
  escena = '',
  saliendoEscena = false,
  alPersonalizar,
}) {
  const area = useRef(null)
  const pieRef = useRef(null)
  const anchoPrevio = useRef(0)
  const zoomRef = useRef(zoom)
  const [tam, setTam] = useState({ ancho: 0, alto: 0 })
  const [destino, setDestino] = useState(null)
  const hayPie = Boolean(pie)
  const formato = lienzo?.formato || 'auto'
  const { margen, gap } = espaciosDe(lienzo)
  useEffect(() => {
    zoomRef.current = zoom
  }, [zoom])
  useEffect(() => {
    const nodo = area.current
    if (impresion || !nodo || typeof ResizeObserver === 'undefined') return undefined
    const observar = () => {
      const ancho = Math.max(0, nodo.clientWidth)
      // Si el área cambia de ancho (abrir o cerrar la lista), reencuadra el zoom para que quepa.
      if (ancho && anchoPrevio.current && Math.abs(ancho - anchoPrevio.current) > 1 && alCambiarZoom) {
        const ajustado = zoomParaCaber(zoomRef.current)
        if (ajustado !== zoomRef.current) alCambiarZoom(ajustado)
      }
      if (ancho) anchoPrevio.current = ancho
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
    const observer = new ObservadorTamano(observar)
    observer.observe(nodo)
    return () => observer.disconnect()
  }, [impresion, hayPie, formato, alCambiarZoom])
  // Zoom = tamaño del lienzo, no lupa: al bajarlo, las tarjetas y las gráficas se encogen pero la
  // letra se queda de su tamaño; al subirlo crecen y el área se desplaza. Exportar va siempre al 100 %.
  const factor = impresion ? 1 : zoom
  const tamVisto = tam.ancho ? { ancho: Math.round(tam.ancho * factor), alto: Math.round(tam.alto * factor) } : tam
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
    x: tamVisto.ancho ? (tamVisto.ancho - 2 * margen + gap) / 24 : 30,
    y: tamVisto.alto ? (tamVisto.alto - 2 * margen + gap) / 12 : 20,
  }
  const altoTarjeta = (fila) => {
    const alto = tamVisto.alto || 540
    return Math.round(((alto - 2 * margen - 11 * gap) / 12) * fila + gap * (fila - 1))
  }
  const celdaDe = (evento) => {
    const tipo = tipoArrastre
    if (!tipo || !TIPOS[tipo]) return null
    const nodo = evento.currentTarget
    const rect = nodo.getBoundingClientRect()
    const estilo = getComputedStyle(nodo)
    const padL = parseFloat(estilo.paddingLeft) || 0
    const padT = parseFloat(estilo.paddingTop) || 0
    const [w, h] = TIPOS[tipo].minimo
    const x = Math.max(0, Math.min(LIMITES.columnas - w, Math.floor((evento.clientX - rect.left - padL) / paso.x)))
    const y = Math.max(0, Math.min(LIMITES.filas - h, Math.floor((evento.clientY - rect.top - padT) / paso.y)))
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
  const libre = impresion || editor ? null : espacioLibre(pagina?.tarjetas)
  return (
    <div className={`ui-analitica__area${factor !== 1 ? ' is-zoom' : ''}`} ref={area}>
      <div
        ref={innerRef}
        className={`ui-analitica__lienzo${editor ? ' ui-analitica__lienzo--editor' : ''}${impresion ? ' ui-analitica__lienzo--impreso' : ''}${saliendoEscena ? ' is-saliendo' : ''}`}
        data-fondo={lienzo?.fondo || 'blanco'}
        data-cuadro={lienzo?.cuadro || 'normal'}
        data-color={PALETA[lienzo?.color] ? lienzo.color : undefined}
        style={{
          '--lienzo-margen': `${margen}px`,
          '--lienzo-gap': `${gap}px`,
          ...(PALETA[lienzo?.color] ? { '--lienzo-fondo': PALETA[lienzo.color].suave, '--lienzo-tono': PALETA[lienzo.color].fuerte } : {}),
          ...(tamVisto.ancho ? { '--lienzo-ancho': `${tamVisto.ancho}px`, '--lienzo-alto': `${tamVisto.alto}px` } : {}),
        }}
        onDragOver={editor ? alArrastrarSobre : undefined}
        onDragLeave={editor ? alSalirArrastre : undefined}
        onDrop={editor ? alSoltar : undefined}
      >
        {(pagina?.tarjetas || []).map((tarjeta, indice) => (
          <Tarjeta
            key={`${escena}:${tarjeta.id}`}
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
        {libre && (
          <div
            className="ui-analitica__libre"
            role="note"
            style={{ gridColumn: `${libre.columna} / span ${libre.ancho}`, gridRow: `${libre.fila} / span ${libre.alto}` }}
          >
            <Icon name="layout-dashboard" size={18} />
            <p>Aquí hay espacio para más tarjetas.</p>
            {alPersonalizar && <Button variant="secondary" size="sm" icon="sliders-horizontal" onClick={alPersonalizar}>Personalizar</Button>}
          </div>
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
