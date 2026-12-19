import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { Badge, Button, Chip, Icon, IconButton, Input, PeriodFilter } from '../../design-system/componentes/index.js'
import { Desplegable } from '../../components/Desplegable'
import { Modal } from '../../components/Modal'
import { MenuAcciones } from '../../components/MenuAcciones'
import { useSalida } from '../../hooks/useSalida'
import { useEsMovil } from '../../hooks/useMenuMovil'
import { haceCuanto, periodo as periodoTexto } from '../../utils/formato'
import { PERIODOS_BARRA, rangoDePeriodo } from './datos'

function Opciones({ todos, options, value, onChange }) {
  return (
    <>
      <button
        type="button"
        role="option"
        aria-selected={!value.length}
        className={`ui-analitica__opcion${!value.length ? ' is-elegida' : ''}`}
        onClick={() => onChange([])}
      >
        <span>{todos}</span>
        {!value.length && <Check size={16} />}
      </button>
      {options.map((o) => {
        const elegido = value.includes(o.value)
        return (
          <button
            key={o.value}
            type="button"
            role="option"
            aria-selected={elegido}
            className={`ui-analitica__opcion${elegido ? ' is-elegida' : ''}`}
            onClick={() => onChange(value.includes(o.value) ? value.filter((v) => v !== o.value) : [...value, o.value])}
          >
            <span>{o.label}</span>
            {elegido && <Check size={16} />}
          </button>
        )
      })}
    </>
  )
}

function FiltroMultiple({ label, icon, options, value, onChange, todos = 'Todas' }) {
  const [abierto, setAbierto] = useState(false)
  const salida = useSalida(abierto)
  const caja = useRef(null)
  useEffect(() => {
    if (!abierto) return undefined
    const fuera = (e) => !caja.current?.contains(e.target) && setAbierto(false)
    const escape = (e) => e.key === 'Escape' && setAbierto(false)
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', fuera)
      document.removeEventListener('keydown', escape)
    }
  }, [abierto])
  return (
    <div className="ui-analitica__multiple" ref={caja}>
      <button
        type="button"
        className={`nc-btn nc-btn--secondary nc-btn--sm ui-analitica__filtro${abierto ? ' is-abierto' : ''}${value.length ? ' is-activo' : ''}`}
        aria-label={`${label}${value.length ? `: ${value.length} seleccionados` : ''}`}
        title={`${label}${value.length ? ` · ${value.length}` : ''}`}
        aria-haspopup="listbox"
        aria-expanded={abierto}
        data-cuenta={value.length}
        onClick={() => setAbierto((v) => !v)}
      >
        <Icon name={icon || 'sliders-horizontal'} size={16} />
        <span className="ui-analitica__filtro-texto">{label}</span>
        {value.length ? <span className="ui-analitica__filtro-cuenta">{value.length}</span> : null}
        <Icon className="ui-analitica__filtro-chevron" name="chevron-down" size={14} />
      </button>
      {salida.montado && (
        <div
          className={`ui-analitica__popover${salida.saliendo ? ' is-saliendo' : ''}`}
          role="listbox"
          aria-label={label}
          aria-multiselectable="true"
        >
          <Opciones todos={todos} options={options} value={value} onChange={onChange} />
        </div>
      )}
    </div>
  )
}

function RangoPersonalizado({ abierto, filtros, cerrar, aplicar }) {
  const [desde, setDesde] = useState(filtros.desde || '')
  const [hasta, setHasta] = useState(filtros.hasta || '')
  const [error, setError] = useState('')
  const confirmar = () => {
    if (!desde || !hasta) {
      setError('Elige las dos fechas.')
      return
    }
    if (desde > hasta) {
      setError('La fecha inicial debe ser anterior a la final.')
      return
    }
    const a = new Date(`${desde}T00:00:00`)
    const b = new Date(`${hasta}T00:00:00`)
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) {
      setError('La fecha no es válida.')
      return
    }
    // La fecha final incluye el día completo: 366 días son 365 de diferencia.
    if ((b - a) / 86400000 > 365) {
      setError('El periodo personalizado no puede pasar de 366 días.')
      return
    }
    aplicar({ desde, hasta })
    cerrar()
  }
  return abierto ? (
    <Modal
      titulo="Periodo personalizado"
      sub="Hasta 366 días. La fecha final incluye el día completo."
      cerrar={cerrar}
      cerrarConEscape
      acciones={<Button onClick={confirmar}>Aplicar periodo</Button>}
    >
      <div className="ui-analitica__rango">
        <Input label="Desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        <Input label="Hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
      </div>
      {error && <p className="ui-analitica__error">{error}</p>}
    </Modal>
  ) : null
}

function HojaFiltros({
  abierto,
  saliendo,
  filtros,
  areas,
  dispositivos,
  cruzado,
  etiquetaCruzado,
  alCambiarFiltros,
  alQuitarCruzado,
  cerrar,
}) {
  if (!abierto && !saliendo) return null
  const dispos = dispositivos.filter((d) => !filtros.areas.length || filtros.areas.includes(d.area))
  return (
    <div className={`ui-analitica__hoja${saliendo ? ' is-saliendo' : ''}`} role="dialog" aria-modal="true" aria-label="Filtros">
      <button type="button" className="ui-analitica__hoja-fondo" aria-label="Cerrar filtros" onClick={cerrar} />
      <div className="ui-analitica__hoja-panel">
        <header className="ui-analitica__hoja-cabeza">
          <strong>Filtros</strong>
          <IconButton icon="x" label="Cerrar filtros" variant="ghost" size="sm" onClick={cerrar} />
        </header>
        <div className="ui-analitica__hoja-cuerpo">
          {cruzado && (
            <Chip className="ui-analitica__chip-cruzado" onClick={alQuitarCruzado} aria-label={`Quitar filtro ${etiquetaCruzado}`}>
              <span>{etiquetaCruzado}</span>
              <Icon name="x" size={14} />
            </Chip>
          )}
          <section className="ui-analitica__hoja-grupo">
            <h4>Áreas</h4>
            <div className="ui-analitica__opciones" role="listbox" aria-label="Áreas" aria-multiselectable="true">
              <Opciones todos="Todas" options={areas.map((a) => ({ value: a.num, label: a.nombre }))} value={filtros.areas} onChange={(valor) => alCambiarFiltros({ areas: valor, dispositivos: [] })} />
            </div>
          </section>
          <section className="ui-analitica__hoja-grupo">
            <h4>Dispositivos</h4>
            <div className="ui-analitica__opciones" role="listbox" aria-label="Dispositivos" aria-multiselectable="true">
              <Opciones todos="Todos" options={dispos.map((d) => ({ value: d.num, label: d.nombre }))} value={filtros.dispositivos} onChange={(valor) => alCambiarFiltros({ dispositivos: valor })} />
            </div>
          </section>
        </div>
        <div className="ui-analitica__hoja-acciones">
          <Button variant="secondary" onClick={cerrar}>Listo</Button>
        </div>
      </div>
    </div>
  )
}

// Hoy / 7 días / 30 días. En escritorio va en la cabecera, junto a «Nuevo tablero»; en el móvil,
// en la barra del tablero.
export function SelectorPeriodo({ filtros, alCambiarFiltros, className = '' }) {
  const etiquetaPeriodo = PERIODOS_BARRA.find(([id]) => id === filtros.periodo)?.[1] || ''
  return (
    <PeriodFilter
      className={`ui-analitica__periodo-slider ${className}`.trim()}
      label="Periodo"
      options={PERIODOS_BARRA.map(([, etiqueta]) => etiqueta)}
      value={etiquetaPeriodo}
      onChange={(etiqueta) => {
        const periodo = PERIODOS_BARRA.find(([, valor]) => valor === etiqueta)?.[0]
        if (periodo) alCambiarFiltros({ periodo, desde: '', hasta: '' })
      }}
    />
  )
}

export function BarraFiltros({
  tablero,
  tableros,
  filtros,
  areas,
  dispositivos,
  cruzado,
  etiquetaCruzado,
  rango,
  alVolver,
  alCambiarTablero,
  alCambiarFiltros,
  alQuitarCruzado,
  alExportar,
  alRefrescar,
  alVerVersiones,
  alEnviar,
  alPredeterminar,
  alArchivar,
  generado,
  actualizando,
  puedeEditar = false,
  puedeEnviar = false,
  editando = false,
  alEditar,
  alDuplicar,
}) {
  const esMovil = useEsMovil()
  const [rangoAbierto, setRangoAbierto] = useState(false)
  const [hojaAbierta, setHojaAbierta] = useState(false)
  const salidaHoja = useSalida(hojaAbierta)
  const [, setLatido] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setLatido((v) => v + 1), 5000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!hojaAbierta) return undefined
    const alEscape = (e) => {
      if (e.key === 'Escape') setHojaAbierta(false)
    }
    document.addEventListener('keydown', alEscape)
    return () => document.removeEventListener('keydown', alEscape)
  }, [hojaAbierta])
  const dispositivosFiltrados = dispositivos.filter((d) => !filtros.areas.length || filtros.areas.includes(d.area))
  const filtrosActivos = (filtros.areas.length ? 1 : 0) + (filtros.dispositivos.length ? 1 : 0) + (cruzado ? 1 : 0)
  const nombreDimension = { area: 'Área', dispositivo: 'Dispositivo', variable: 'Variable', nivel: 'Nivel', estado: 'Estado', tipo: 'Tipo' }[cruzado?.dimension] || 'Filtro'
  const textoCruzado = cruzado ? `${nombreDimension}: ${etiquetaCruzado || cruzado.valor}` : ''
  // 7.4 · El deslizable solo muestra los tres periodos de la interfaz. Los periodos viejos
  // (24h, mes, mes_anterior, 90d) y el personalizado se ven como «Personalizado» con su rango.
  const etiquetaPeriodo = PERIODOS_BARRA.find(([id]) => id === filtros.periodo)?.[1] || ''
  const rangoActual = rango || rangoDePeriodo(filtros.periodo, filtros)
  const textoPersonalizado = etiquetaPeriodo
    ? 'Personalizado'
    : rangoActual
      ? periodoTexto(rangoActual.inicio, rangoActual.fin)
      : 'Personalizado'
  const esPlantilla = Boolean(tablero?.es_plantilla)
  const archivado = Boolean(tablero && !tablero.activo)
  // Propios primero y luego las plantillas, cada grupo con su encabezado.
  const opcionesTablero = [false, true].flatMap((plantilla) =>
    tableros
      .filter((t) => Boolean(t.es_plantilla) === plantilla && (t.activo || t.num === tablero?.num))
      .map((t) => ({ value: t.num, label: t.nombre, grupo: plantilla ? 'De Núcleo' : 'Propios' })),
  )
  const accionesTablero = [
    puedeEditar && !archivado && !esPlantilla && !esMovil && {
      label: 'Personalizar',
      icon: 'sliders-horizontal',
      onClick: alEditar,
    },
    puedeEnviar && !esPlantilla && !archivado && {
      label: 'Enviar por correo',
      icon: 'send',
      onClick: alEnviar,
    },
    { label: 'Actualizar ahora', icon: 'refresh-cw', onClick: alRefrescar },
    puedeEditar && !esPlantilla && !archivado && {
      label: tablero?.predeterminado ? 'Ya es el predeterminado' : 'Hacer predeterminado',
      icon: 'star',
      disabled: Boolean(tablero?.predeterminado),
      onClick: alPredeterminar,
    },
    { label: 'Ver versiones', icon: 'history', onClick: alVerVersiones },
  ].filter(Boolean)
  const accionArchivar = puedeEditar && !esPlantilla && !archivado
    ? { label: 'Archivar tablero', icon: 'circle-x', peligro: true, onClick: alArchivar }
    : null
  const accionesMenu = [
    { seccion: 'Tablero' },
    ...accionesTablero,
    ...(accionArchivar ? [{ seccion: 'Archivo' }, accionArchivar] : []),
  ]
  const accionesMovil = [
    { seccion: 'Descargas' },
    { label: 'Imagen de esta página (PNG)', icon: 'image', onClick: () => alExportar('png') },
    { label: 'PDF de todas las páginas', icon: 'file-text', onClick: () => alExportar('pdf') },
    ...accionesMenu,
    // En la barra angosta no cabe el botón «Duplicar para editar» de las plantillas.
    ...(esPlantilla && puedeEditar && !esMovil ? [{ label: 'Duplicar para editar', icon: 'copy', onClick: alDuplicar }] : []),
  ]
  return (
    <>
      <div className={`ui-analitica__barra${cruzado ? ' is-cruzado' : ''}`}>
        <div className="ui-analitica__barra-grupo">
          <Button className="ui-analitica__volver" variant="secondary" size="sm" icon="arrow-left" aria-label="Volver a los tableros" title="Volver a los tableros" onClick={alVolver}>
            <span className="ui-analitica__volver-texto">Tableros</span>
          </Button>
          {tablero ? (
            <div className="ui-analitica__tablero-bar" title={tablero.version ? `${tablero.nombre} · Versión ${tablero.version}` : tablero.nombre}>
              <Desplegable
                size="sm"
                icon="layout-dashboard"
                value={tablero.num}
                onChange={(num) => alCambiarTablero(tableros.find((t) => t.num === Number(num)))}
                options={opcionesTablero}
                placeholder="Tablero"
              />
              {esPlantilla ? (
                <Badge tone="neutral" icon="lock" className="ui-analitica__sistema">Sistema</Badge>
              ) : tablero.version ? (
                <button
                  type="button"
                  className="ui-analitica__version-badge"
                  title={`Versión ${tablero.version} · Ver versiones`}
                  aria-label={`Versión ${tablero.version}. Ver versiones del tablero`}
                  onClick={alVerVersiones}
                >
                  <Icon name="history" size={14} />
                  <span className="ui-analitica__version-largo">Versión {tablero.version}</span>
                  <span className="ui-analitica__version-corto">v{tablero.version}</span>
                </button>
              ) : null}
            </div>
          ) : null}
          <div className="ui-analitica__periodo">
            {/* En escritorio, Hoy/7/30 viven en la cabecera de la página (SelectorPeriodo). */}
            {esMovil && <SelectorPeriodo filtros={filtros} alCambiarFiltros={alCambiarFiltros} />}
            {/* «Personalizado» está retirado por ahora: solo se muestra el rango si un tablero ya
                trae uno guardado, para que se sepa qué periodo se está viendo. */}
            {!etiquetaPeriodo && (
              <Badge tone="neutral" className="ui-analitica__personalizado is-activo" title={textoPersonalizado}>
                {textoPersonalizado}
              </Badge>
            )}
          </div>
          <FiltroMultiple
            label="Áreas"
            icon="map-pin"
            options={areas.map((a) => ({ value: a.num, label: a.nombre }))}
            value={filtros.areas}
            onChange={(valor) => alCambiarFiltros({ areas: valor, dispositivos: [] })}
          />
          <FiltroMultiple
            label="Dispositivos"
            icon="cpu"
            todos="Todos"
            options={dispositivosFiltrados.map((d) => ({ value: d.num, label: d.nombre }))}
            value={filtros.dispositivos}
            onChange={(valor) => alCambiarFiltros({ dispositivos: valor })}
          />
          {cruzado && (
            <Chip className="ui-analitica__chip-cruzado" onClick={alQuitarCruzado} aria-label={`Quitar filtro ${textoCruzado}`}>
              <span>{textoCruzado}</span>
              <Icon name="x" size={14} />
            </Chip>
          )}
          <button
            type="button"
            className="nc-btn nc-btn--secondary nc-btn--sm ui-analitica__filtros-movil"
            aria-label={`Filtros${filtrosActivos ? `: ${filtrosActivos} activos` : ''}`}
            onClick={() => setHojaAbierta(true)}
          >
            <Icon name="sliders-horizontal" size={16} />
            <span>Filtros</span>
            {filtrosActivos ? <span className="ui-analitica__filtros-cuenta">{filtrosActivos}</span> : null}
          </button>
          <div className="ui-analitica__menu-movil">
            <MenuAcciones
              label="Más acciones de Analítica"
              icon="ellipsis"
              items={accionesMovil}
            />
          </div>
        </div>
        {!editando && (
          <div className="ui-analitica__barra-grupo ui-analitica__barra-acciones">
            <span className="ui-analitica__actualizado">{actualizando ? 'Actualizando…' : generado ? `Actualizado ${haceCuanto(generado).toLowerCase()}` : 'Cargando…'}</span>
            {esPlantilla && puedeEditar && (
              <Button variant="secondary" size="sm" icon="copy" onClick={alDuplicar}>Duplicar para editar</Button>
            )}
            <div className="ui-analitica__grupo-descargas" role="group" aria-label="Descargas y opciones del tablero">
              <Button
                className="ui-analitica__descarga"
                variant="ghost"
                size="sm"
                icon="image"
                aria-label="Descargar PNG de esta página"
                title="Descargar PNG de esta página"
                onClick={() => alExportar('png')}
              >
                <span className="ui-analitica__descarga-texto">PNG</span>
              </Button>
              <Button
                className="ui-analitica__descarga"
                variant="ghost"
                size="sm"
                icon="file-text"
                aria-label="Descargar PDF de todas las páginas"
                title="Descargar PDF de todas las páginas"
                onClick={() => alExportar('pdf')}
              >
                <span className="ui-analitica__descarga-texto">PDF</span>
              </Button>
              <MenuAcciones label="Opciones del tablero" items={accionesMenu} />
            </div>
          </div>
        )}
      </div>
      <RangoPersonalizado
        key={`${rangoAbierto}-${filtros.desde}-${filtros.hasta}`}
        abierto={rangoAbierto}
        filtros={filtros}
        cerrar={() => setRangoAbierto(false)}
        aplicar={(nuevo) => alCambiarFiltros({ periodo: 'personalizado', ...nuevo })}
      />
      <HojaFiltros
        abierto={hojaAbierta}
        saliendo={salidaHoja.saliendo}
        filtros={filtros}
        areas={areas}
        dispositivos={dispositivos}
        cruzado={cruzado}
        etiquetaCruzado={textoCruzado}
        alCambiarFiltros={alCambiarFiltros}
        alQuitarCruzado={alQuitarCruzado}
        cerrar={() => setHojaAbierta(false)}
      />
    </>
  )
}
