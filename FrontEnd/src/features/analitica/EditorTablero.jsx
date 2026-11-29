import { useEffect, useState } from 'react'
import { Button, Icon, IconButton, Input, Tabs, Toggle } from '../../design-system/componentes/index.js'
import { Desplegable } from '../../components/Desplegable'
import { useSalida } from '../../hooks/useSalida'
import { FAMILIAS, ICONOS_TIPO, LIMITES, TIPOS, metaSugerida, variablePermitida, variablesDe } from './catalogo'
import { CLAVES_PALETA, PALETA, colorPorOmision } from './colores'
import { acomodar } from './editorRejilla'
import { Lienzo } from './Lienzo'
import { PaginasEditor } from './PaginasEditor'

function TipoBoton({ tipo, alAgregar, alArrastrar }) {
  const definicion = TIPOS[tipo]
  return (
    <button
      type="button"
      className="ui-editor__tipo"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', tipo)
        e.dataTransfer.effectAllowed = 'copy'
        alArrastrar?.(tipo)
      }}
      onDragEnd={() => alArrastrar?.(null)}
      onClick={() => alAgregar(tipo)}
    >
      <span className="ui-editor__tipo-icono"><Icon name={ICONOS_TIPO[tipo] || 'layout-grid'} size={18} /></span>
      <span className="ui-editor__tipo-texto">
        <strong>{definicion.nombre}</strong>
        <small>{definicion.descripcion}</small>
      </span>
      <Icon name="plus" size={16} />
    </button>
  )
}

function PanelAgregar({ alAgregar, alArrastrar }) {
  return (
    <div className="ui-editor__agregar">
      {FAMILIAS.map((familia) => {
        const tipos = Object.entries(TIPOS).filter(([, definicion]) => definicion.familia === familia.id)
        if (!tipos.length) return null
        return (
          <section key={familia.id} className="ui-editor__familia">
            <h4>{familia.nombre}</h4>
            {tipos.map(([tipo]) => <TipoBoton key={tipo} tipo={tipo} alAgregar={alAgregar} alArrastrar={alArrastrar} />)}
          </section>
        )
      })}
    </div>
  )
}

// Muestras de la paleta de Núcleo para un color de la tarjeta (borde, fondo o letra).
const NOMBRE_SIN_COLOR = { borde: 'Automático', fondo: 'Blanco', texto: 'Automático' }
function Muestras({ etiqueta, rol, valor, porOmision, alCambiar }) {
  const tono = (clave) => (rol === 'fondo' ? PALETA[clave].suave : rol === 'texto' ? PALETA[clave].tinta : PALETA[clave].fuerte)
  const sinColor = rol === 'fondo' ? '#ffffff' : rol === 'texto' ? '#121413' : PALETA[porOmision]?.fuerte
  return (
    <div className="ui-editor__muestras" role="group" aria-label={etiqueta}>
      <span className="ui-editor__muestras-etiqueta">
        {etiqueta}
        <small>{valor ? PALETA[valor].nombre : rol === 'borde' ? `Automático · ${PALETA[porOmision]?.nombre}` : NOMBRE_SIN_COLOR[rol]}</small>
      </span>
      <div className="ui-editor__muestras-fila">
        <button
          type="button"
          className={`ui-editor__muestra ui-editor__muestra--auto${!valor ? ' is-activa' : ''}`}
          style={{ '--muestra': sinColor }}
          aria-pressed={!valor}
          title={rol === 'borde' ? `${NOMBRE_SIN_COLOR[rol]} (${PALETA[porOmision]?.nombre})` : NOMBRE_SIN_COLOR[rol]}
          aria-label={NOMBRE_SIN_COLOR[rol]}
          onClick={() => alCambiar(null)}
        />
        {CLAVES_PALETA.map((clave) => (
          <button
            key={clave}
            type="button"
            className={`ui-editor__muestra${rol === 'fondo' ? ' ui-editor__muestra--suave' : ''}${valor === clave ? ' is-activa' : ''}`}
            style={{ '--muestra': tono(clave) }}
            aria-pressed={valor === clave}
            title={PALETA[clave].nombre}
            aria-label={PALETA[clave].nombre}
            onClick={() => alCambiar(clave)}
          />
        ))}
      </div>
    </div>
  )
}

// Sección plegable del panel «Tarjeta»: cabecera con resumen y contenido que se abre o se oculta.
// Las que están abiertas se recuerdan al cambiar de tarjeta.
function Seccion({ id, titulo, icono, resumen, abiertas, alAlternar, children }) {
  const abierta = abiertas.includes(id)
  return (
    <section className={`ui-editor__seccion${abierta ? ' is-abierta' : ''}`}>
      <button
        type="button"
        className="ui-editor__seccion-cabeza"
        aria-expanded={abierta}
        aria-controls={`seccion-${id}`}
        onClick={() => alAlternar(id)}
      >
        <span className="ui-editor__seccion-icono"><Icon name={icono} size={15} /></span>
        <span className="ui-editor__seccion-titulo">{titulo}</span>
        {resumen && <small className="ui-editor__seccion-resumen">{resumen}</small>}
        <Icon name="chevron-down" size={16} className="ui-editor__seccion-flecha" />
      </button>
      {abierta && <div className="ui-editor__seccion-cuerpo" id={`seccion-${id}`}>{children}</div>}
    </section>
  )
}

const ZOOM_MIN = 0.5
const ZOOM_MAX = 2
const ZOOM_PASO = 0.1

function FormularioTarjeta({ tarjeta, alCambiar, alQuitar, alRedimensionar, abiertas, alAlternar }) {
  const definicion = TIPOS[tarjeta.tipo]
  const opciones = tarjeta.opciones || {}
  const [error, setError] = useState('')
  const [metaError, setMetaError] = useState('')

  const cambiar = (cambios) => alCambiar(tarjeta.id, cambios)
  const cambiarOpcion = (clave, valor) => {
    const nuevas = { ...opciones, [clave]: valor }
    // Si el indicador/métrica deja de admitir «Todas», la tarjeta toma una variable fija.
    if (['indicador', 'metrica', 'alertas'].includes(clave) && nuevas.variable === 'todas' && !variablePermitida(tarjeta.tipo, nuevas)) {
      nuevas.variable = 'TEMP'
    }
    if (tarjeta.meta && (clave === 'indicador' || clave === 'metrica')) {
      const anterior = metaSugerida(tarjeta.tipo, opciones)
      const sugerida = metaSugerida(tarjeta.tipo, nuevas)
      if (sugerida && (!anterior || tarjeta.meta.valor === anterior.valor)) {
        cambiar({ opciones: { [clave]: valor }, meta: sugerida })
        return
      }
    }
    cambiar({ opciones: { [clave]: valor } })
  }
  const cambiarMeta = (cambios) => cambiar({ meta: { ...(tarjeta.meta || {}), ...cambios } })
  const colores = tarjeta.colores || {}
  const cambiarColor = (rol, clave) => {
    const nuevos = { ...colores, [rol]: clave || undefined }
    Object.keys(nuevos).forEach((k) => nuevos[k] == null && delete nuevos[k])
    cambiar({ colores: Object.keys(nuevos).length ? nuevos : undefined })
  }
  // Ancho y alto se escriben libres (borrador) y se aplican al ser válidos; si la tarjeta se sale
  // por la derecha o por abajo, se recorre lo necesario y las de abajo se empujan.
  const [borrador, setBorrador] = useState({ w: null, h: null })
  const [errorTamano, setErrorTamano] = useState('')
  const cambiarTamano = (clave, valor) => {
    setBorrador((b) => ({ ...b, [clave]: valor }))
    const n = Number(valor)
    const [minW, minH] = definicion.minimo
    const maximo = clave === 'w' ? LIMITES.columnas : LIMITES.filas
    const minimo = clave === 'w' ? minW : minH
    if (valor === '' || !Number.isInteger(n)) return setErrorTamano('')
    if (n < minimo || n > maximo) {
      setErrorTamano(`${clave === 'w' ? 'El ancho' : 'El alto'} va de ${minimo} a ${maximo}.`)
      return
    }
    const w = clave === 'w' ? n : tarjeta.w
    const h = clave === 'h' ? n : tarjeta.h
    const x = Math.min(tarjeta.x, LIMITES.columnas - w)
    const y = Math.min(tarjeta.y, LIMITES.filas - h)
    if (alRedimensionar(tarjeta.id, w, h, x, y) === false) {
      setErrorTamano('No hay espacio en la página: reduce o quita otra tarjeta.')
      return
    }
    setErrorTamano('')
    setBorrador((b) => ({ ...b, [clave]: null }))
  }
  const soltarTamano = (clave) => {
    setBorrador((b) => ({ ...b, [clave]: null }))
    setErrorTamano('')
  }

  const renderOpcion = (opcion) => {
    if (opcion.tipo === 'booleano') {
      return (
        <Toggle
          key={opcion.clave}
          label={opcion.etiqueta}
          checked={Boolean(opciones[opcion.clave])}
          onChange={(valor) => cambiarOpcion(opcion.clave, valor)}
        />
      )
    }
    if (opcion.tipo === 'uno') {
      return (
        <Desplegable
          key={opcion.clave}
          label={opcion.etiqueta}
          value={opciones[opcion.clave]}
          onChange={(valor) => cambiarOpcion(opcion.clave, valor)}
          options={(opcion.clave === 'variable' ? variablesDe(tarjeta.tipo, opciones) : opcion.valores).map(([valor, etiqueta]) => ({ value: valor, label: etiqueta }))}
        />
      )
    }
    if (opcion.tipo === 'numero') {
      return (
        <Input
          key={opcion.clave}
          label={opcion.etiqueta}
          type="number"
          min={opcion.minimo}
          max={opcion.maximo}
          value={opciones[opcion.clave]}
          onChange={(e) => {
            const n = Number(e.target.value)
            if (Number.isInteger(n) && n >= opcion.minimo && n <= opcion.maximo) {
              setError('')
              cambiarOpcion(opcion.clave, n)
            }
          }}
        />
      )
    }
    return (
      <Input
        key={opcion.clave}
        label={opcion.etiqueta}
        value={opciones[opcion.clave] || ''}
        maxLength={opcion.max}
        onChange={(e) => cambiarOpcion(opcion.clave, e.target.value)}
      />
    )
  }
  // Opciones repartidas: datos (qué se calcula) y «Mostrar» (interruptores de lo que se ve).
  const datos = definicion.opciones.filter((o) => o.tipo !== 'booleano')
  const visibles = definicion.opciones.filter((o) => o.tipo === 'booleano')
  const etiquetaDe = (o) => {
    const valor = opciones[o.clave]
    const par = (o.clave === 'variable' ? variablesDe(tarjeta.tipo, opciones) : o.valores || []).find(([v]) => v === valor)
    return par ? par[1] : valor
  }
  const resumenDatos = datos.slice(0, 2).map(etiquetaDe).filter((v) => v !== '' && v != null).join(' · ')
  const resumenColores = [colores.borde ? PALETA[colores.borde].nombre : `Auto · ${PALETA[colorPorOmision(tarjeta)].nombre}`, colores.fondo && `fondo ${PALETA[colores.fondo].nombre.toLowerCase()}`].filter(Boolean).join(', ')

  return (
    <div className="ui-editor__form" key={tarjeta.id}>
      <Seccion id="general" titulo="General" icono="type" resumen={`${tarjeta.w} × ${tarjeta.h}`} abiertas={abiertas} alAlternar={alAlternar}>
        <Input
          label="Título"
          value={tarjeta.titulo}
          maxLength={LIMITES.titulo}
          onChange={(e) => cambiar({ titulo: e.target.value })}
          error={error}
        />
        <div className="ui-editor__tamano">
          <Input label="Ancho" type="number" min={definicion.minimo[0]} max={LIMITES.columnas} value={borrador.w ?? tarjeta.w} onChange={(e) => cambiarTamano('w', e.target.value)} onBlur={() => soltarTamano('w')} />
          <Input label="Alto" type="number" min={definicion.minimo[1]} max={LIMITES.filas} value={borrador.h ?? tarjeta.h} onChange={(e) => cambiarTamano('h', e.target.value)} onBlur={() => soltarTamano('h')} />
        </div>
        {errorTamano && <p className="ui-analitica__error" role="alert">{errorTamano}</p>}
      </Seccion>
      {datos.length > 0 && (
        <Seccion id="datos" titulo="Datos" icono="sliders-horizontal" resumen={resumenDatos} abiertas={abiertas} alAlternar={alAlternar}>
          {datos.map(renderOpcion)}
        </Seccion>
      )}
      {visibles.length > 0 && (
        <Seccion id="mostrar" titulo="Mostrar" icono="eye" resumen={`${visibles.filter((o) => opciones[o.clave]).length} de ${visibles.length} activas`} abiertas={abiertas} alAlternar={alAlternar}>
          {visibles.map(renderOpcion)}
        </Seccion>
      )}
      {definicion.meta && (
        <Seccion id="meta" titulo="Meta" icono="target" resumen={tarjeta.meta ? `${tarjeta.meta.sentido === 'menor' ? '≤' : '≥'} ${tarjeta.meta.valor}` : 'Sin meta'} abiertas={abiertas} alAlternar={alAlternar}>
          <Toggle
            label="Mostrar meta"
            checked={Boolean(tarjeta.meta)}
            onChange={(valor) => {
              if (valor) {
                const sugerida = metaSugerida(tarjeta.tipo, opciones) || { valor: 0, sentido: 'mayor', tolerancia: 5 }
                cambiar({ meta: sugerida })
              } else {
                cambiar({ meta: null })
              }
            }}
          />
          {tarjeta.meta && (
            <>
              <Input
                label="Valor de la meta"
                type="number"
                value={tarjeta.meta.valor}
                onChange={(e) => {
                  const n = Number(e.target.value)
                  if (Number.isFinite(n)) {
                    setMetaError('')
                    cambiarMeta({ valor: n })
                  }
                }}
                error={metaError}
              />
              <div className="ui-editor__tamano">
                <Desplegable
                  label="Sentido"
                  value={tarjeta.meta.sentido}
                  onChange={(valor) => cambiarMeta({ sentido: valor })}
                  options={[{ value: 'mayor', label: 'Mayor es mejor' }, { value: 'menor', label: 'Menor es mejor' }]}
                />
                <Input
                  label="Tolerancia %"
                  type="number"
                  min={0}
                  max={50}
                  value={tarjeta.meta.tolerancia ?? 5}
                  onChange={(e) => {
                    const n = Number(e.target.value)
                    if (Number.isInteger(n) && n >= 0 && n <= 50) {
                      setMetaError('')
                      cambiarMeta({ tolerancia: n })
                    } else {
                      setMetaError('La tolerancia debe estar entre 0 y 50 %.')
                    }
                  }}
                  error={metaError}
                />
              </div>
            </>
          )}
        </Seccion>
      )}
      <Seccion id="colores" titulo="Colores" icono="palette" resumen={resumenColores} abiertas={abiertas} alAlternar={alAlternar}>
        <Muestras etiqueta="Borde y gráficas" rol="borde" valor={colores.borde} porOmision={colorPorOmision(tarjeta)} alCambiar={(c) => cambiarColor('borde', c)} />
        <Muestras etiqueta="Fondo" rol="fondo" valor={colores.fondo} alCambiar={(c) => cambiarColor('fondo', c)} />
        <Muestras etiqueta="Letra" rol="texto" valor={colores.texto} alCambiar={(c) => cambiarColor('texto', c)} />
      </Seccion>
      <div className="ui-editor__pie">
        <span className="ui-muted">Tamaño mínimo: {definicion.minimo[0]} × {definicion.minimo[1]}</span>
        <Button variant="secondary" size="sm" icon="trash-2" onClick={() => alQuitar(tarjeta.id)}>Quitar tarjeta</Button>
      </div>
    </div>
  )
}

export function EditorTablero({
  pagina,
  datosPagina,
  cargando,
  paginas,
  paginaId,
  alCambiarPagina,
  seleccion,
  alSeleccionar,
  alMoverTarjeta,
  alRedimensionarTarjeta,
  alQuitarTarjeta,
  alValidarTarjeta,
  alCambiarTarjeta,
  alAgregarTarjeta,
  alAgregarPagina,
  alRenombrarPagina,
  alMoverPagina,
  alEliminarPagina,
  alConfigurar,
}) {
  const [pestana, setPestana] = useState('agregar')
  const [aviso, setAviso] = useState('')
  const [arrastreTipo, setArrastreTipo] = useState(null)
  const [previsualizacion, setPrevisualizacion] = useState(null)
  const [panelAbierto, setPanelAbierto] = useState(() => window.innerWidth > 1280)
  const [zoom, setZoom] = useState(1)
  const [abiertas, setAbiertas] = useState(['general', 'datos'])
  const alternarSeccion = (id) => setAbiertas((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))
  const cambiarZoom = (delta) => setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((z + delta) * 100) / 100)))
  // El aviso de «No cabe» se va solo: no se queda pegado después de soltar la tarjeta.
  useEffect(() => {
    if (!aviso) return undefined
    const t = setTimeout(() => setAviso(''), 3500)
    return () => clearTimeout(t)
  }, [aviso])
  const salidaPanel = useSalida(panelAbierto)
  const seleccionada = (pagina?.tarjetas || []).find((t) => t.id === seleccion) || null
  const tabActiva = !seleccionada && pestana === 'tarjeta' ? 'agregar' : pestana

  const elegir = (id) => {
    alSeleccionar(id)
    setPestana('tarjeta')
    setPanelAbierto(true)
  }

  const agregar = (tipo, destino = null) => {
    const resultado = alAgregarTarjeta(tipo, destino)
    setArrastreTipo(null)
    if (resultado?.error) {
      setAviso(resultado.error)
      return
    }
    if (resultado?.id) {
      alSeleccionar(resultado.id)
      setAviso('')
      setPestana('tarjeta')
      setPanelAbierto(true)
    }
  }

  // Vista previa del empuje mientras se arrastra o redimensiona una tarjeta.
  const previsualizar = (id, x, y, w, h) => {
    const resultado = acomodar(pagina?.tarjetas || [], id, x, y, w, h)
    if (!resultado) {
      setPrevisualizacion(null)
      setAviso('No cabe ahí: la página está llena. Achica otra tarjeta para hacer espacio.')
      return false
    }
    setAviso('')
    setPrevisualizacion({
      movida: id,
      posiciones: Object.fromEntries(resultado.map((t) => [t.id, { x: t.x, y: t.y, w: t.w, h: t.h }])),
    })
    return true
  }
  const terminarPrevisualizacion = () => setPrevisualizacion(null)
  // Ctrl + rueda acerca o aleja el lienzo, como en otros editores.
  const alRueda = (e) => {
    if (!e.ctrlKey) return
    e.preventDefault()
    cambiarZoom(e.deltaY < 0 ? ZOOM_PASO : -ZOOM_PASO)
  }

  return (
    <div className={`ui-editor${panelAbierto ? ' is-panel-abierto' : ''}`}>
      <div className="ui-editor__principal" onWheel={alRueda}>
        <div className="ui-editor__zoom" role="group" aria-label="Zoom del lienzo">
          <IconButton icon="minus" label="Alejar" variant="ghost" size="sm" disabled={zoom <= ZOOM_MIN} onClick={() => cambiarZoom(-ZOOM_PASO)} />
          <button type="button" className="ui-editor__zoom-valor" title="Ajustar a la pantalla" onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)} %
          </button>
          <IconButton icon="plus" label="Acercar" variant="ghost" size="sm" disabled={zoom >= ZOOM_MAX} onClick={() => cambiarZoom(ZOOM_PASO)} />
        </div>
        <Lienzo
          zoom={zoom}
          pagina={pagina}
          datosPagina={datosPagina}
          cargando={cargando}
          editor
          seleccion={seleccion}
          alSeleccionarTarjeta={elegir}
          alMoverTarjeta={alMoverTarjeta}
          alRedimensionarTarjeta={alRedimensionarTarjeta}
          alQuitarTarjeta={alQuitarTarjeta}
          alValidarTarjeta={alValidarTarjeta}
          previsualizacion={previsualizacion}
          alPrevisualizar={previsualizar}
          alTerminarPrevisualizacion={terminarPrevisualizacion}
          tipoArrastre={arrastreTipo}
          alSoltarTipo={(tipo, x, y) => agregar(tipo, { x, y })}
          alCancelarArrastre={() => setArrastreTipo(null)}
        />
        <PaginasEditor
          paginas={paginas}
          actual={paginaId}
          alCambiar={alCambiarPagina}
          alAgregar={alAgregarPagina}
          alRenombrar={alRenombrarPagina}
          alMover={alMoverPagina}
          alEliminar={alEliminarPagina}
          alAlternarPanel={() => setPanelAbierto((v) => !v)}
          panelAbierto={panelAbierto}
        />
      </div>
      {salidaPanel.montado && (
        <aside className={`ui-editor__panel${salidaPanel.saliendo ? ' is-saliendo' : ''}`} aria-label="Propiedades del tablero">
          <div className="ui-editor__panel-cabeza">
            <Tabs
              items={[
                { id: 'agregar', label: 'Agregar' },
                { id: 'tarjeta', label: 'Tarjeta', disabled: !seleccionada },
              ]}
              value={tabActiva}
              onChange={setPestana}
              aria-label="Editor de tarjetas"
            />
            <IconButton className="ui-editor__panel-cerrar" icon="x" label="Cerrar propiedades" variant="ghost" size="sm" onClick={() => setPanelAbierto(false)} />
          </div>
          {aviso && <p className="ui-analitica__error" role="alert">{aviso}</p>}
          {pestana === 'agregar' || !seleccionada ? (
            <PanelAgregar alAgregar={agregar} alArrastrar={setArrastreTipo} />
          ) : (
            <FormularioTarjeta
              tarjeta={seleccionada}
              alCambiar={alCambiarTarjeta}
              alQuitar={alQuitarTarjeta}
              alRedimensionar={alRedimensionarTarjeta}
              abiertas={abiertas}
              alAlternar={alternarSeccion}
            />
          )}
          <div className="ui-editor__configurar">
            <Button variant="secondary" size="sm" icon="settings" onClick={alConfigurar}>Configurar tablero</Button>
          </div>
        </aside>
      )}
    </div>
  )
}
