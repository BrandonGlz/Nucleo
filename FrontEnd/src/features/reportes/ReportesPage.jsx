import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RotateCcw } from 'lucide-react'
import {
  Badge, Button, Card, EmptyState, Icon, IconButton, Skeleton, Tabs,
} from '../../design-system/componentes/index.js'
import { estiloIndicador, useIndicadorDeslizante } from '../../design-system/componentes/core/useIndicadorDeslizante.js'
import { Buscador } from '../../components/Buscador'
import { aviso, confirmar } from '../../components/confirmacion'
import { Desplegable } from '../../components/Desplegable'
import { EstadoError } from '../../components/EstadoError'
import { MenuAcciones } from '../../components/MenuAcciones'
import { Modal } from '../../components/Modal'
import { useSesion } from '../../context/SesionContext'
import { useEsMovil } from '../../hooks/useMenuMovil'
import { useDatos } from '../../hooks/useDatos'
import {
  areasFormato,
  archivarFormato as archivarFormatoCat,
  predeterminadoFormato,
  useAreasCat,
} from '../../hooks/useCatalogos'
import { DURACION_SALIDA, useSalida } from '../../hooks/useSalida'
import { cargarProgramaciones, cargarReportes, claveFiltros, FILTROS_VACIOS } from './datos'
import { AsistenteReporte } from './AsistenteReporte'
import { DashboardReporte, ListaTarjetas } from './DashboardReporte'
import { EditorFormatoNuevo } from './EditorFormatoNuevo'
import { EsperaReporte, HojaEsqueleto } from './EsperaReporte'
import { MigracionFormatos } from './MigracionFormatos'
import { PanelFormatos } from './PanelFormatos'
import { Programaciones } from './Programaciones'
import { etiquetaFormato, useEdicion } from './personalizacion'
import { ProveedorZoom, VisorHoja } from './VisorHoja'
import { Pantalla } from '../../components/Pantalla'
import * as formatosApi from '../../services/formatos'
import * as reportesApi from '../../services/reportes'
import { pagina } from '../../utils/convertir'
import { fechaLarga, hora, periodo } from '../../utils/formato'
import './reportes.css'
import { ObservadorTamano } from '../../design-system/componentes/core/nc-lib.js'

const ESTADO_REPORTE = {
  GENERANDO: { tone: 'warning', label: 'Generando…', icon: 'clock' },
  LISTO: { tone: 'success', label: 'Listo', icon: 'circle-check' },
  ENVIADO: { tone: 'success', label: 'Enviado por correo', icon: 'circle-check' },
  FALLO: { tone: 'danger', label: 'Falló', icon: 'triangle-alert' },
}
const estadoDe = (r) => ESTADO_REPORTE[r.estado] ?? ESTADO_REPORTE.LISTO
const ORIGEN_ENVIO = { MANUAL: 'Manual', PROGRAMADO: 'Programado', NICO: 'Nico AI' }
const tituloDe = (r) =>
  r?.titulo || r?.cifras?.titulo || `Reporte R-${String(r?.num ?? 0).padStart(4, '0')}`
const PESTANAS = [
  { id: 'reportes', label: 'Reportes' },
  { id: 'programados', label: 'Programados' },
]
// Margen del visor alrededor de la hoja (px): el mismo que usa el cálculo de «Ajustar».
const MARGEN_VISOR = 24
const ETIQUETA_PERIODO = {
  mes: 'Este mes',
  anterior: 'Mes anterior',
  trimestre: 'Últimos 3 meses',
  rango: 'Rango',
}

// El título guardado es «Formato · Lugar · periodo». La fila de la lista muestra el lugar como título y deja
// periodo y formato como detalle; un título libre (sin ese esquema) se muestra completo.
function partesDe(r) {
  const partes = tituloDe(r).split(' · ')
  return partes.length >= 3
    ? { lugar: partes.slice(1, -1).join(' · '), formato: partes[0] }
    : { lugar: tituloDe(r), formato: '' }
}
const reducido = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Estado vacío de la lista y de la vista: ícono, texto corto y, si ayuda, una acción.
function Vacio({ icon, titulo, mensaje, accion, className = '' }) {
  return (
    <div className={`ui-reportes__vacio ${className}`.trim()}>
      <EmptyState compact icon={icon} title={titulo} message={mensaje} action={accion} />
    </div>
  )
}

// Misma silueta que la pantalla cargada: una sola tarjeta con la lista a la izquierda y
// la barra + hoja a la derecha.
function EsqueletoReportes() {
  return (
    <Card className="ui-reportes ui-reportes--esqueleto" aria-busy="true" aria-label="Cargando reportes">
      <aside className="ui-reportes__lista">
        <div className="ui-reportes__tabs-fila">
          <Skeleton width="100%" height={36} />
        </div>
        <div className="ui-reportes__buscador">
          <Skeleton height={36} />
          <Skeleton width={36} height={36} />
        </div>
        <div className="ui-reportes__items">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="ui-reportes__esq-fila" style={{ '--i': i }}>
              <span className="ui-esqueleto-lineas">
                <Skeleton width={`${58 + ((i * 17) % 28)}%`} height={13} />
                <Skeleton width="44%" height={11} />
              </span>
            </div>
          ))}
        </div>
      </aside>
      <section className="ui-reportes__vista">
        <div className="ui-reportes__barra ui-reportes__barra--esqueleto">
          <Skeleton width={36} height={36} />
          <Skeleton width={230} height={36} />
          <span className="ui-reportes__esq-acciones">
            <Skeleton width={150} height={36} />
          </span>
        </div>
        <div className="ui-reportes__hoja">
          <ProveedorZoom zoomInicial={null} ajusteMaximo={1} margen={MARGEN_VISOR}>
            <VisorHoja>
              <HojaEsqueleto />
            </VisorHoja>
          </ProveedorZoom>
        </div>
      </section>
    </Card>
  )
}

function Filtros({ filtros, setFiltros, areas, formatos, cerrar, saliendo, cantidad }) {
  const cambiar = (clave, valor) => setFiltros((f) => ({ ...f, [clave]: valor }))
  return (
    <div className={`ui-reportes__panel-filtros${saliendo ? ' is-saliendo' : ''}`} role="dialog" aria-label="Filtros de reportes">
      <div className="ui-reportes__panel-cabeza">
        <strong>Filtros</strong>
        <span className="ui-reportes__panel-acciones">
          {cantidad > 0 && (
            <button type="button" className="ui-link" onClick={() => setFiltros((f) => ({ ...FILTROS_VACIOS, q: f.q }))}>
              Limpiar
            </button>
          )}
          <IconButton icon="x" label="Cerrar filtros" variant="ghost" size="sm" onClick={cerrar} />
        </span>
      </div>
      <Desplegable
        label="Área"
        icon="map-pin"
        value={filtros.area}
        onChange={(v) => cambiar('area', v)}
        options={[
          { value: '', label: 'Todas las áreas' },
          ...areas.map((a) => ({ value: String(a.num), label: a.nombre })),
        ]}
      />
      <Desplegable
        label="Formato"
        icon="file-text"
        value={filtros.formato}
        onChange={(v) => cambiar('formato', v)}
        options={[
          { value: '', label: 'Todos los formatos' },
          ...formatos.map((f) => ({ value: String(f.num), label: f.nombre })),
        ]}
      />
      <Desplegable
        label="Origen"
        icon="sparkles"
        value={filtros.origen}
        onChange={(v) => cambiar('origen', v)}
        options={[
          { value: '', label: 'Todos los orígenes' },
          { value: 'MANUAL', label: 'Manual' },
          { value: 'PROGRAMADO', label: 'Programado' },
          { value: 'AGENTE', label: 'Nico AI' },
        ]}
      />
      <Desplegable
        label="Periodo"
        icon="calendar"
        value={filtros.periodo}
        onChange={(v) => cambiar('periodo', v)}
        options={[
          { value: '', label: 'Cualquiera' },
          { value: 'mes', label: 'Este mes' },
          { value: 'anterior', label: 'Mes anterior' },
          { value: 'trimestre', label: 'Últimos 3 meses' },
          { value: 'rango', label: 'Rango' },
        ]}
      />
      {filtros.periodo === 'rango' && (
        <div className="ui-reportes__fechas">
          <label>
            <span>Desde</span>
            <input type="date" value={filtros.desde} onChange={(e) => cambiar('desde', e.target.value)} />
          </label>
          <label>
            <span>Hasta</span>
            <input type="date" value={filtros.hasta} onChange={(e) => cambiar('hasta', e.target.value)} />
          </label>
        </div>
      )}
      <label className="ui-editor__casilla">
        <input
          type="checkbox"
          checked={filtros.archivados}
          onChange={(e) => cambiar('archivados', e.target.checked)}
        />
        <span>Ver archivados</span>
      </label>
    </div>
  )
}

export function ReportesPage() {
  const { organizacion, rol, usuario } = useSesion()
  const movil = useEsMovil()
  const [filtros, setFiltros] = useState(FILTROS_VACIOS)
  const [panelFiltros, setPanelFiltros] = useState(false)
  const salidaFiltros = useSalida(panelFiltros)
  // La búsqueda se aplica 350 ms después de la última letra: el input no se desmonta y no
  // se manda una petición por cada tecla. Los demás filtros se aplican al instante.
  const [qAplicada, setQAplicada] = useState(filtros.q)
  useEffect(() => {
    if (filtros.q === qAplicada) return undefined
    const timer = setTimeout(() => setQAplicada(filtros.q), 350)
    return () => clearTimeout(timer)
  }, [filtros.q, qAplicada])
  const filtrosCarga = { ...filtros, q: qAplicada }
  const claveConsulta = claveFiltros(filtrosCarga)
  const areasCat = useAreasCat()
  const listas = useDatos(
    () => cargarReportes(filtrosCarga, usuario),
    [claveConsulta],
    { clave: 'reportes' },
  )
  const programacionesCat = useDatos(() => cargarProgramaciones(), [], { clave: 'reportes-programaciones' })
  const areas = useMemo(() => pagina(areasCat.datos), [areasCat.datos])
  const fuentes = [listas, programacionesCat, areasCat]
  const conError = fuentes.some((q) => q.estado === 'error')
  const cargando = fuentes.some((q) => q.estado === 'cargando' && !q.datos)
  const datosListos = useMemo(() => {
    if (conError || cargando || !listas.datos || !programacionesCat.datos || !areasCat.datos) return null
    return {
      reportes: listas.datos,
      programaciones: programacionesCat.datos,
      areas,
    }
  }, [conError, cargando, listas.datos, programacionesCat.datos, areasCat.datos, areas])
  // Al cambiar un filtro o buscador se conservan los datos y los controles (con su foco) y solo
  // se refresca el contenido; el esqueleto es únicamente de la primera carga.
  const [datosPrevios, setDatosPrevios] = useState(null)
  useEffect(() => {
    if (datosListos) setDatosPrevios(datosListos)
  }, [datosListos])
  const datos = conError ? null : (datosListos ?? datosPrevios)
  const estado = conError ? 'error' : datos ? 'listo' : 'cargando'
  const refrescando = fuentes.some((q) => q.estado === 'cargando') || cargando
  const reintentar = () => {
    for (const q of fuentes) if (q.estado === 'error') q.reintentar()
  }
  const recargar = listas.recargar
  const actualizar = (fn) =>
    listas.actualizar((lista) => fn({ reportes: lista ?? [], programaciones: programacionesCat.datos ?? [], areas }).reportes)
  const [params, setParams] = useSearchParams()
  const [elegido, setElegido] = useState(() => Number(params.get('reporte')) || null)
  const [vistaAbierta, setVistaAbierta] = useState(false)
  const [listaAbierta, setListaAbierta] = useState(() => window.innerWidth >= 901)
  const [pestana, setPestana] = useState('reportes')
  const [modal, setModal] = useState(false)
  const [inicial, setInicial] = useState(null)
  // Ventana de gestión de un formato: { tipo: 'areas' | 'versiones', formato }.
  const [modalFormato, setModalFormato] = useState(null)
  const [panelFormatos, setPanelFormatos] = useState(false)
  const salidaFormatos = useSalida(panelFormatos)
  const botonFormato = useRef(null)
  const cerrarFormatos = useCallback(() => setPanelFormatos(false), [])
  const [modalFormatoReporte, setModalFormatoReporte] = useState(false)
  const [modalEnvios, setModalEnvios] = useState(null)
  const [areasElegidas, setAreasElegidas] = useState([])
  const [versiones, setVersiones] = useState(null)
  const [descargando, setDescargando] = useState(null)
  const actualizando = estado === 'listo' && refrescando
  const reportes = datos?.reportes ?? []
  const [reporteNoDisponible, setReporteNoDisponible] = useState(null)
  const reporteParam = params.get('reporte')
  const quitarReporteParam = () => {
    if (!reporteParam) return
    setParams((previos) => {
      const siguiente = new URLSearchParams(previos)
      siguiente.delete('reporte')
      return siguiente
    }, { replace: true })
  }
  // Un aviso abre ?reporte=N. Si el reporte no está en la lista visible (búsqueda, filtros o
  // archivados), se limpian para mostrarlo; si no existe o no es accesible, se avisa y no se
  // cae al primer reporte. El parámetro se consume una sola vez.
  useEffect(() => {
    const num = Number(reporteParam)
    if (!num) return undefined
    const enLista = reportes.some((r) => r.num === num)
    if (enLista) {
      /* eslint-disable react/set-state-in-effect */
      setReporteNoDisponible(null)
      setElegido(num)
      setPestana('reportes')
      if (window.matchMedia('(max-width: 900px)').matches) setVistaAbierta(true)
      /* eslint-enable react/set-state-in-effect */
      quitarReporteParam()
      return undefined
    }
    let vivo = true
    cargarReportes({ ...FILTROS_VACIOS, q: String(num), archivados: true }, usuario)
      .then((lista) => {
        if (!vivo) return
        const encontrado = lista.find((r) => r.num === num)
        if (!encontrado) {
          /* eslint-disable react/set-state-in-effect */
          setElegido(null)
          setReporteNoDisponible('Ese reporte ya no está disponible.')
          /* eslint-enable react/set-state-in-effect */
          aviso('Ese reporte ya no está disponible.', { tipo: 'error' })
        } else {
          /* eslint-disable react/set-state-in-effect */
          setReporteNoDisponible(null)
          setElegido(num)
          setPestana('reportes')
          if (window.matchMedia('(max-width: 900px)').matches) setVistaAbierta(true)
          setFiltros({ ...FILTROS_VACIOS, archivados: Boolean(encontrado.archivado) })
          /* eslint-enable react/set-state-in-effect */
        }
        quitarReporteParam()
      })
      .catch(() => {
        if (!vivo) return
        /* eslint-disable react/set-state-in-effect */
        setElegido(null)
        setReporteNoDisponible('No se pudo cargar el reporte. Intenta de nuevo.')
        /* eslint-enable react/set-state-in-effect */
        aviso('No se pudo cargar el reporte. Intenta de nuevo.', { tipo: 'error' })
      })
    return () => {
      vivo = false
    }
    // Solo al cambiar el parámetro: los datos y filtros se leen en ese momento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reporteParam])
  const actual = reporteNoDisponible
    ? null
    : (reportes.find((r) => r.num === elegido) ?? (elegido == null ? reportes[0] : null))
  const ed = useEdicion(actual)
  const descargar = async (tipo, reporte) => {
    if (!reporte || descargando) return
    setDescargando(tipo)
    try {
      if (tipo === 'pdf') await reportesApi.descargarArchivo(reporte.num, tituloDe(reporte))
      else await reportesApi.descargarCsv(reporte.num, tituloDe(reporte))
    } catch {
      aviso(`No se pudo descargar el ${tipo.toUpperCase()}. Intenta de nuevo.`, { tipo: 'error' })
    } finally {
      setDescargando(null)
    }
  }
  const puedeEditar = rol === 'ADMIN' || rol === 'SUPER'
  const edPagina = ed.modo === 'nuevo' ? { ...ed, editando: false } : ed
  const generando = reportes.some((r) => r.estado === 'GENERANDO')
  // Al cambiar de reporte la selección se mueve de inmediato y la hoja sale con un fundido corto;
  // cuando termina, el reporte nuevo ocupa la vista y la hoja entra (`pendiente` es el número elegido
  // mientras la hoja anterior todavía sale).
  const [pendiente, setPendiente] = useState(null)
  const relevo = useRef(null)
  useEffect(() => () => clearTimeout(relevo.current), [])
  const seleccionado = pendiente ?? actual?.num ?? null
  // Los ítems de la lista entran escalonados solo la primera vez que aparece la lista.
  const [entradaLista, setEntradaLista] = useState(true)
  useEffect(() => {
    if (!datos) return undefined
    const timer = setTimeout(() => setEntradaLista(false), 1100)
    return () => clearTimeout(timer)
  }, [datos])
  const idsLista = reportes.map((r) => r.num).join(',')
  const indicador = useIndicadorDeslizante('.ui-reportes__item.is-selected', '.ui-reportes__item', [
    seleccionado,
    idsLista,
    pestana,
    Boolean(datos),
    edPagina.editando,
  ])
  const activos = [
    filtros.area && { clave: 'area', texto: datos?.areas.find((a) => String(a.num) === filtros.area)?.nombre || `Área ${filtros.area}` },
    filtros.formato && { clave: 'formato', texto: ed.formatos.find((f) => String(f.num) === filtros.formato)?.nombre || `Formato ${filtros.formato}` },
    filtros.origen && { clave: 'origen', texto: { MANUAL: 'Manual', PROGRAMADO: 'Programado', AGENTE: 'Nico AI' }[filtros.origen] },
    filtros.periodo && {
      clave: 'periodo',
      texto:
        filtros.periodo === 'rango'
          ? `Rango${filtros.desde ? ` · ${filtros.desde}` : ''}${filtros.hasta ? ` – ${filtros.hasta}` : ''}`
          : ETIQUETA_PERIODO[filtros.periodo],
    },
    filtros.archivados && { clave: 'archivados', texto: 'Archivados' },
  ].filter(Boolean)

  useEffect(() => {
    if (!generando) return undefined
    const timer = setInterval(recargar, 5000)
    return () => clearInterval(timer)
  }, [generando, recargar])

  const cerrarFiltros = () => setPanelFiltros(false)

  useEffect(() => {
    if (!panelFiltros) return undefined
    const fuera = (e) => {
      if (!e.target.closest('.ui-reportes__filtros')) cerrarFiltros()
    }
    const escape = (e) => e.key === 'Escape' && cerrarFiltros()
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', fuera)
      document.removeEventListener('keydown', escape)
    }
  }, [panelFiltros])

  const accionFormato = async (accion) => {
    try {
      await accion()
      await ed.recargar()
      recargar()
    } catch {
      aviso('No se pudo actualizar el formato. Intenta de nuevo.', { tipo: 'error' })
    }
  }
  const hacerPredeterminado = (f) => accionFormato(() => predeterminadoFormato(f.num))
  const archivarFormato = async (f) => {
    const ok = await confirmar({
      titulo: 'Archivar formato',
      mensaje: `¿Archivar el formato «${f.nombre}»? Los reportes ya generados no cambian.`,
      confirmar: 'Archivar',
      peligro: true,
    })
    if (!ok) return
    accionFormato(() => archivarFormatoCat(f.num))
  }
  const abrirAreas = (f) => {
    setAreasElegidas(f.areasPredeterminado ?? [])
    setModalFormato({ tipo: 'areas', formato: f })
  }
  const guardarAreas = async () => {
    await accionFormato(() => areasFormato(modalFormato.formato.num, areasElegidas))
    setModalFormato(null)
  }
  const verVersiones = async (f) => {
    setVersiones(null)
    setModalFormato({ tipo: 'versiones', formato: f })
    try {
      setVersiones(await formatosApi.versiones(f.num))
    } catch {
      setVersiones([])
    }
  }
  const archivarReporte = async (r) => {
    const texto = r.archivado ? 'Desarchivar' : 'Archivar'
    const ok = await confirmar({
      titulo: `${texto} reporte`,
      mensaje: `¿${texto} el reporte R-${String(r.num).padStart(4, '0')}?`,
      confirmar: texto,
      peligro: !r.archivado,
    })
    if (!ok) return
    try {
      await (r.archivado ? reportesApi.desarchivar(r.num) : reportesApi.archivar(r.num))
      recargar()
    } catch {
      aviso('No se pudo archivar el reporte. Intenta de nuevo.', { tipo: 'error' })
    }
  }
  const repetir = (r) => {
    setInicial({ area: r.area, areas: r.areas ?? [], formato: r.formato })
    setModal(true)
  }
  const abrirReporte = (r) => {
    setReporteNoDisponible(null)
    clearTimeout(relevo.current)
    if (movil) setVistaAbierta(true)
    // Sin hoja a la vista, en el celular o con «reducir movimiento» el cambio es directo.
    if (movil || reducido() || !actual || r.num === actual.num) {
      setPendiente(null)
      setElegido(r.num)
      return
    }
    setPendiente(r.num)
    relevo.current = setTimeout(() => {
      setElegido(r.num)
      setPendiente(null)
    }, DURACION_SALIDA - 40)
  }
  const quitarFiltro = (clave) =>
    setFiltros((f) =>
      clave === 'archivados'
        ? { ...f, archivados: false }
        : clave === 'periodo'
          ? { ...f, periodo: '', desde: '', hasta: '' }
          : { ...f, [clave]: '' },
    )

  useEffect(() => {
    const alCambiarReporte = () => recargar()
    window.addEventListener('nucleo:reporte', alCambiarReporte)
    return () => window.removeEventListener('nucleo:reporte', alCambiarReporte)
  }, [recargar])

  const divisor = <span className="ui-reportes__divisor" aria-hidden />
  const barraRef = useRef(null)
  // Compactación de la barra: 1 oculta la etiqueta «Formato», 2 angosta el selector,
  // 3 oculta el distintivo de versión y 4 el estado (la lista abierta ya los muestra).
  const [nivelBarra, setNivelBarra] = useState(0)
  // `medida` cambia en cada reinicio para que la revisión corra aunque el nivel ya fuera 0.
  const [medida, setMedida] = useState(0)
  useLayoutEffect(() => {
    const el = barraRef.current
    if (!el) return undefined
    const reiniciar = () => {
      setNivelBarra(0)
      setMedida((m) => m + 1)
    }
    reiniciar()
    let ancho = el.clientWidth
    const observador = new ObservadorTamano(() => {
      if (Math.abs(el.clientWidth - ancho) < 1) return
      ancho = el.clientWidth
      reiniciar()
    })
    observador.observe(el)
    // Con la fuente ya cargada los textos cambian de ancho: se mide otra vez.
    let vivo = true
    document.fonts?.ready.then(() => vivo && reiniciar())
    return () => {
      vivo = false
      observador.disconnect()
    }
  }, [movil, edPagina.editando, actual?.num, ed.formato.id, listaAbierta])
  useLayoutEffect(() => {
    const el = barraRef.current
    if (!el || movil || edPagina.editando || nivelBarra >= 4) return
    const desborda = [el, ...el.querySelectorAll('.ui-reportes__barra-grupo')].some((x) => x.scrollWidth > x.clientWidth + 1)
    if (desborda) setNivelBarra((n) => Math.min(4, n + 1))
  }, [nivelBarra, medida, movil, edPagina.editando])
  const ocultarEtiquetaFormato = nivelBarra >= 1
  const listo = (r) => ['LISTO', 'ENVIADO'].includes(r?.estado ?? 'LISTO')
  const badgeEstado = (r) =>
    r?.archivado ? (
      <Badge tone="neutral" icon="circle-x">Archivado</Badge>
    ) : r && !listo(r) ? (
      <Badge tone={estadoDe(r).tone} icon={estadoDe(r).icon}>{estadoDe(r).label}</Badge>
    ) : null
  // Abrir la lista al entrar al editor: la barra de edición no lleva el botón de colapsar.
  const editarFormato = (f) => {
    setListaAbierta(true)
    if (f.esPlantilla) ed.duplicar(f)
    else ed.abrir(f)
  }
  // Gestión de un formato según el rol. En escritorio es el «⋯» de su tarjeta; en el celular va en el «⋯»
  // del reporte y sin lo que abre el editor, que necesita la lista de tarjetas y la hoja a la vez.
  const gestionFormato = (f) => {
    if (!puedeEditar || !f.num) return []
    const abre = (accion) => () => {
      cerrarFormatos()
      accion(f)
    }
    const versiones = { label: 'Versiones', icon: 'history', onClick: abre(verVersiones) }
    if (f.esPlantilla) {
      return [...(movil ? [] : [{ label: 'Duplicar para editar', icon: 'copy', onClick: abre(editarFormato) }]), versiones]
    }
    return [
      ...(movil
        ? []
        : [
            { label: 'Personalizar', icon: 'sliders-horizontal', onClick: abre(editarFormato) },
            { label: 'Duplicar', icon: 'copy', onClick: () => ed.duplicar(f, { editar: false }) },
          ]),
      {
        label: f.predeterminado ? 'Ya es el predeterminado' : 'Hacer predeterminado',
        icon: 'star',
        disabled: f.predeterminado,
        onClick: () => hacerPredeterminado(f),
      },
      { label: 'Predeterminado de áreas…', icon: 'map-pin', onClick: abre(abrirAreas) },
      versiones,
      { label: 'Archivar formato', icon: 'circle-x', peligro: true, onClick: abre(archivarFormato) },
    ]
  }
  const accionEstado = actual ? badgeEstado(actual) : null
  // Acciones del reporte abierto; la de archivar va al final y en rojo.
  const reporteOpciones = [
    { label: 'Historial de envíos', icon: 'send', onClick: () => setModalEnvios(actual) },
    { label: 'Generar de nuevo', icon: 'refresh-cw', onClick: () => repetir(actual) },
    {
      label: actual?.archivado ? 'Desarchivar reporte' : 'Archivar reporte',
      icon: 'circle-x',
      peligro: !actual?.archivado,
      onClick: () => archivarReporte(actual),
    },
  ]
  // En el celular el «⋯» reúne también el formato; en escritorio ese grupo vive en el panel de formatos.
  const formatoOpciones = movil
    ? [{ label: 'Formato…', icon: 'file-text', onClick: () => setModalFormatoReporte(true) }, ...gestionFormato(ed.formato)]
    : []
  // Un grupo de un solo elemento no lleva encabezado; los de dos o más, sí.
  const conSeccion = (titulo, opciones) => (opciones.length >= 2 ? [{ seccion: titulo }, ...opciones] : opciones)
  const accionesMenu = [
    ...conSeccion('Formato', formatoOpciones),
    ...(movil ? conSeccion('Reporte', reporteOpciones) : reporteOpciones),
  ]
  const barra = movil ? (
    <div className={`ui-reportes__barra ui-reportes__barra--movil${edPagina.editando ? ' ui-reportes__barra--edicion' : ''}`}>
      <Button variant="ghost" size="sm" icon="arrow-left" onClick={() => setVistaAbierta(false)}>
        Volver
      </Button>
      <div className="ui-reportes__barra-titulo">
        {edPagina.editando ? (
          <>
            <span className="ui-eyebrow">Personalizando el formato</span>
            <strong>{ed.formato.nombre}</strong>
          </>
        ) : actual ? (
          <>
            <strong title={tituloDe(actual)}>{tituloDe(actual)}</strong>
            {accionEstado && <div className="ui-reportes__barra-estado">{accionEstado}</div>}
          </>
        ) : null}
      </div>
      {edPagina.editando ? (
        <div className="ui-reportes__barra-acciones">
          <Button variant="ghost" size="sm" onClick={ed.restablecer}>
            <RotateCcw size={16} /> Restablecer
          </Button>
          <Button variant="secondary" size="sm" onClick={ed.cancelar}>Cancelar</Button>
          <Button size="sm" icon="circle-check" onClick={ed.guardar}>Guardar</Button>
        </div>
      ) : actual ? (
        <div className="ui-reportes__barra-acciones">
          <Button
            variant="secondary"
            size="sm"
            icon="download"
            className="ui-reportes__pdf"
            disabled={!listo(actual) || Boolean(descargando)}
            aria-busy={descargando === 'pdf' || undefined}
            aria-label={descargando === 'pdf' ? 'Descargando PDF' : 'Descargar PDF'}
            onClick={() => descargar('pdf', actual)}
          >
            {descargando === 'pdf' ? 'Descargando…' : 'PDF'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="download"
            className="ui-reportes__csv"
            disabled={!listo(actual) || Boolean(descargando)}
            aria-busy={descargando === 'csv' || undefined}
            aria-label={descargando === 'csv' ? 'Descargando CSV' : 'Descargar CSV'}
            onClick={() => descargar('csv', actual)}
          >
            {descargando === 'csv' ? 'Descargando…' : 'CSV'}
          </Button>
          <MenuAcciones
            label="Más acciones del reporte"
            items={accionesMenu}
          />
        </div>
      ) : null}
    </div>
  ) : (
    <div
      ref={barraRef}
      className={`ui-reportes__barra${edPagina.editando ? ' ui-reportes__barra--edicion' : ''}${nivelBarra >= 1 ? ' is-apretada' : ''}${nivelBarra >= 2 ? ' is-angosta' : ''}${nivelBarra >= 3 ? ' is-minima' : ''}${nivelBarra >= 4 ? ' is-sin-estado' : ''}`}
    >
      {edPagina.editando ? (
        <>
          <div className="ui-reportes__barra-titulo">
            <span className="ui-eyebrow">Personalizando el formato</span>
            <strong>{ed.formato.nombre}</strong>
          </div>
          {divisor}
          <div className="ui-reportes__barra-grupo ui-reportes__barra-acciones">
            <Button variant="ghost" size="sm" className="ui-reportes__restablecer" aria-label="Restablecer cambios" onClick={ed.restablecer}>
              <RotateCcw size={16} /> <span className="ui-reportes__restablecer-texto">Restablecer</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={ed.cancelar}>Cancelar</Button>
            <Button size="sm" icon="circle-check" onClick={ed.guardar}>Guardar</Button>
          </div>
        </>
      ) : actual ? (
        <>
          <div className="ui-reportes__barra-grupo">
            <IconButton
              icon="panel-left"
              label={listaAbierta ? 'Ocultar lista de reportes' : 'Mostrar lista de reportes'}
              variant="secondary"
              size="sm"
              className="ui-reportes__toggle-lista"
              aria-expanded={listaAbierta}
              aria-controls="lista-reportes"
              onClick={() => setListaAbierta((v) => !v)}
            />
            {accionEstado && <div className="ui-reportes__barra-estado ui-reportes__barra-estado--inicio">{accionEstado}</div>}
          </div>
          <div className="ui-reportes__barra-grupo ui-reportes__barra-formato">
            {/* La etiqueta vive dentro de la caja del selector: un solo control con su nombre. */}
            <div className="ui-reportes__campo">
              {!ocultarEtiquetaFormato && <span className="ui-reportes__etiqueta" aria-hidden>Formato</span>}
              <div className="ui-desplegable">
                <div className="ui-desplegable__caja">
                  <button
                    ref={botonFormato}
                    type="button"
                    className="nc-input nc-input--sm ui-desplegable__boton"
                    aria-label={`Formato: ${ed.formato.nombre}`}
                    aria-haspopup="dialog"
                    aria-expanded={panelFormatos}
                    aria-controls={salidaFormatos.montado ? 'panel-formatos' : undefined}
                    title={ed.formato.nombre}
                    onClick={() => setPanelFormatos((v) => !v)}
                  >
                    <Icon name="file-text" size={18} />
                    <span className="ui-desplegable__valor">{ed.formato.nombre}</span>
                    <Icon name="chevron-down" size={18} className="nc-select__chev" />
                  </button>
                </div>
              </div>
            </div>
            {ed.formato.num && (
              <span
                className="ui-reportes__marca-formato"
                title={ed.formato.esPlantilla ? 'Formato base de Núcleo: duplícalo para personalizarlo' : undefined}
              >
                <Badge tone="neutral" icon={ed.formato.esPlantilla ? 'lock' : undefined}>
                  {ed.formato.esPlantilla ? 'Sistema' : `Versión ${ed.formato.version ?? 1}`}
                </Badge>
              </span>
            )}
          </div>
          <div className="ui-reportes__barra-grupo ui-reportes__barra-acciones ui-reportes__archivos" role="group" aria-label="Descargas y acciones">
            <Button
              variant="secondary"
              size="sm"
              icon="download"
              className="ui-reportes__pdf"
              disabled={!listo(actual) || Boolean(descargando)}
              aria-busy={descargando === 'pdf' || undefined}
              aria-label={descargando === 'pdf' ? 'Descargando PDF' : 'Descargar PDF'}
              onClick={() => descargar('pdf', actual)}
            >
              {descargando === 'pdf' ? 'Descargando…' : 'PDF'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="download"
              className="ui-reportes__csv"
              disabled={!listo(actual) || Boolean(descargando)}
              aria-busy={descargando === 'csv' || undefined}
              aria-label={descargando === 'csv' ? 'Descargando CSV' : 'Descargar CSV'}
              onClick={() => descargar('csv', actual)}
            >
              {descargando === 'csv' ? 'Descargando…' : 'CSV'}
            </Button>
            <MenuAcciones label="Más acciones del reporte" items={accionesMenu} />
          </div>
        </>
      ) : null}
    </div>
  )

  const programadas = (datos?.programaciones ?? []).filter((p) => p.activa !== false).length

  return (
    <Pantalla
      eyebrow={datos ? `${organizacion} · ${reportes.length} reportes · ${programadas} programados` : organizacion}
      titulo="Reportes"
      acciones={
        <Button
          icon="sparkles"
          onClick={() => {
            setInicial(null)
            setModal(true)
          }}
        >
          Generar reporte
        </Button>
      }
    >
      {puedeEditar && (
        <MigracionFormatos
          formatos={ed.formatos}
          alSubir={async () => {
            await ed.recargar()
            recargar()
          }}
        />
      )}
      {estado === 'error' && <EstadoError reintentar={reintentar} />}
      {estado === 'cargando' && !datos && <EsqueletoReportes />}
      {(estado === 'listo' || actualizando) && (
        <Card
          className={`ui-reportes${vistaAbierta ? ' is-vista' : ''}${listaAbierta ? '' : ' is-sin-lista'}`}
          aria-busy={actualizando || undefined}
        >
          <aside id="lista-reportes" className="ui-reportes__lista">
            {edPagina.editando ? (
              <ListaTarjetas ed={edPagina} areas={datos.areas} r={actual} />
            ) : (
              <>
                <div className="ui-reportes__tabs-fila">
                  <Tabs size="sm" className="ui-reportes__tabs" items={PESTANAS} value={pestana} onChange={setPestana} />
                  <span className={`ui-reportes__actualizando${actualizando ? ' is-visible' : ''}`} role="status">
                    <span className="ui-reportes__spinner" aria-hidden />
                    <span className="ui-sr-only">{actualizando ? 'Actualizando reportes' : ''}</span>
                  </span>
                </div>
                {pestana === 'programados' ? (
                  <div className="ui-reportes__programados nc-scroll">
                    <Programaciones
                      programaciones={datos.programaciones}
                      areas={datos.areas}
                      formatos={ed.formatos}
                      puedeEditar={puedeEditar}
                      onCambio={() => {
                        recargar()
                        programacionesCat.recargar()
                      }}
                    />
                  </div>
                ) : (
                  <>
                    <div className="ui-reportes__filtros">
                      <div className="ui-reportes__buscador">
                        <Buscador
                          size="sm"
                          valor={filtros.q}
                          cambiar={(q) => setFiltros({ ...filtros, q })}
                          placeholder="Buscar…"
                          ancho="100%"
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          icon="sliders-horizontal"
                          aria-label={`Filtros${activos.length ? ` (${activos.length})` : ''}`}
                          aria-expanded={panelFiltros}
                          title={`Filtros${activos.length ? ` · ${activos.length} ${activos.length === 1 ? 'activo' : 'activos'}` : ''}`}
                          className={activos.length ? 'has-activos' : undefined}
                          onClick={() => (panelFiltros ? cerrarFiltros() : setPanelFiltros(true))}
                        >
                          <span className="ui-reportes__filtros-texto">
                            Filtros{activos.length ? ` · ${activos.length}` : ''}
                          </span>
                        </Button>
                      </div>
                      {salidaFiltros.montado && (
                        <Filtros
                          filtros={filtros}
                          setFiltros={setFiltros}
                          areas={datos.areas}
                          formatos={ed.formatos}
                          cerrar={cerrarFiltros}
                          saliendo={salidaFiltros.saliendo}
                          cantidad={activos.length}
                        />
                      )}
                      {activos.length > 0 && (
                        <div className="ui-reportes__chips">
                          {activos.map((f) => (
                            <button key={f.clave} type="button" className="ui-reportes__chip" onClick={() => quitarFiltro(f.clave)}>
                              {f.texto} <span aria-hidden>×</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="ui-reportes__items nc-scroll" ref={indicador.caja}>
                      {reportes.length === 0 ? (
                        activos.length || filtros.q ? (
                          <Vacio
                            icon="search"
                            titulo="Sin resultados"
                            mensaje="Ningún reporte coincide con la búsqueda o los filtros."
                            accion={
                              <Button size="sm" variant="secondary" onClick={() => setFiltros(FILTROS_VACIOS)}>
                                Limpiar filtros
                              </Button>
                            }
                          />
                        ) : (
                          <Vacio
                            icon="file-text"
                            titulo="Aún no hay reportes"
                            mensaje="Genera el primero y aparecerá aquí."
                          />
                        )
                      ) : (
                        <>
                          {indicador.medida && (
                            <span
                              className={`ui-reportes__indicador${indicador.deslizar ? ' is-deslizando' : ''}`}
                              style={estiloIndicador(indicador.medida)}
                              aria-hidden
                            />
                          )}
                          <ul className="ui-reportes__lista-items">
                            {reportes.map((r, i) => {
                              const { lugar, formato } = partesDe(r)
                              const estadoR = estadoDe(r)
                              const seleccion = seleccionado === r.num
                              const folio = `R-${String(r.num).padStart(4, '0')}`
                              return (
                                <li
                                  key={r.num}
                                  className={`ui-reportes__item${seleccion ? ' is-selected' : ''}${entradaLista ? ' is-entra' : ''}`}
                                  style={{ '--i': i }}
                                >
                                  <div
                                    role="button"
                                    tabIndex={0}
                                    className="ui-reportes__item-boton"
                                    aria-current={seleccion || undefined}
                                    title={tituloDe(r)}
                                    onClick={() => abrirReporte(r)}
                                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), abrirReporte(r))}
                                  >
                                    <span className="ui-reportes__item-texto">
                                      <span className="ui-reportes__item-fila">
                                        <strong className="ui-reportes__item-titulo">{lugar}</strong>
                                        {(r.archivado || !listo(r)) && (
                                          <Badge
                                            tone={r.archivado ? 'neutral' : estadoR.tone}
                                            icon={r.archivado ? 'circle-x' : estadoR.icon}
                                          >
                                            {r.archivado ? 'Archivado' : estadoR.label}
                                          </Badge>
                                        )}
                                      </span>
                                      <span className="ui-reportes__item-detalle">
                                        <span className="ui-reportes__item-periodo">{periodo(r.periodo_inicio, r.periodo_fin)}</span>
                                        {formato && <span className="ui-reportes__item-formato">{formato}</span>}
                                      </span>
                                    </span>
                                  </div>
                                  <span className="ui-reportes__item-menu">
                                    <MenuAcciones
                                      label={`Opciones del reporte ${folio}`}
                                      items={[
                                        { label: 'Historial de envíos', icon: 'send', onClick: () => setModalEnvios(r) },
                                        { label: 'Generar de nuevo', icon: 'refresh-cw', onClick: () => repetir(r) },
                                        {
                                          label: r.archivado ? 'Desarchivar' : 'Archivar',
                                          icon: 'circle-x',
                                          peligro: !r.archivado,
                                          onClick: () => archivarReporte(r),
                                        },
                                      ]}
                                    />
                                  </span>
                                </li>
                              )
                            })}
                          </ul>
                        </>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </aside>
          <section className="ui-reportes__vista">
            {/* Escritorio: «Ajustar» llena el ancho sin pasar de 100 %. Celular: la hoja abre a 100 %, como antes. */}
            <ProveedorZoom zoomInicial={movil ? 1 : null} ajusteMaximo={1} margen={MARGEN_VISOR}>
              <div className="ui-reportes__cabecera-vista">
                {barra}
                {salidaFormatos.montado && actual && !movil && !edPagina.editando && (
                  <PanelFormatos
                    id="panel-formatos"
                    formatos={ed.formatos}
                    actual={ed.formato}
                    accionesDe={gestionFormato}
                    alElegir={(f) => {
                      cerrarFormatos()
                      if (f.id !== ed.formato.id) ed.asignar(actual.num, f.id)
                    }}
                    alNuevo={() => {
                      cerrarFormatos()
                      ed.nuevo()
                    }}
                    boton={botonFormato}
                    cerrar={cerrarFormatos}
                    saliendo={salidaFormatos.saliendo}
                    puedeEditar={puedeEditar}
                  />
                )}
              </div>
              {/* Una escena por reporte y estado: al cambiar, la anterior sale y la nueva entra con un fundido corto. */}
              <div
                key={`${reporteNoDisponible ? 'nd' : (actual?.num ?? 'ninguno')}-${actual?.estado ?? ''}`}
                className={`ui-reportes__escena${pendiente != null ? ' is-saliendo' : ''}`}
              >
                {reporteNoDisponible ? (
                  <Vacio
                    className="ui-reportes__vacio--vista"
                    icon="triangle-alert"
                    titulo="Reporte no disponible"
                    mensaje={reporteNoDisponible}
                  />
                ) : actual && listo(actual) ? (
                  <div className="ui-reportes__hoja">
                    <DashboardReporte r={actual} areas={datos.areas} ed={edPagina} controlZoom />
                  </div>
                ) : actual && ['GENERANDO', 'FALLO'].includes(actual.estado ?? '') ? (
                  <EsperaReporte reporte={actual} onRepetir={() => repetir(actual)} />
                ) : actual ? (
                  <Vacio
                    className="ui-reportes__vacio--vista"
                    icon="clock"
                    titulo={estadoDe(actual).label}
                    mensaje="El reporte aparece aquí cuando termine de generarse."
                  />
                ) : (
                  <Vacio
                    className="ui-reportes__vacio--vista"
                    icon="file-text"
                    titulo={reportes.length ? 'Elige un reporte' : 'No hay reportes para mostrar'}
                    mensaje={
                      reportes.length
                        ? 'Selecciónalo en la lista para ver su hoja.'
                        : 'Cuando se genere un reporte, su hoja se verá aquí.'
                    }
                  />
                )}
              </div>
            </ProveedorZoom>
          </section>
        </Card>
      )}
      {modalEnvios && (
        <Modal
          titulo="Historial de envíos"
          tamano="mediano"
          sub={tituloDe(modalEnvios)}
          cerrar={() => setModalEnvios(null)}
          acciones={null}
        >
          {modalEnvios.envios?.length ? (
            <div className="ui-envios">
              {modalEnvios.envios.map((envio) => (
                <div key={envio.num} className="ui-envios__fila">
                  <div className="ui-envios__cuando">
                    <strong>{fechaLarga(envio.fecha)}</strong>
                    <span className="ui-muted">{hora(envio.fecha)}</span>
                  </div>
                  <Badge tone="neutral">{ORIGEN_ENVIO[envio.origen] ?? envio.origen}</Badge>
                  <span className="ui-envios__a">
                    {(envio.destinatarios ?? []).map((d) => d.nombre).join(', ') || 'Sin destinatarios'}
                  </span>
                  <Badge tone={envio.resultado === 'OK' ? 'success' : 'danger'}>
                    {envio.resultado === 'OK' ? 'Enviado' : 'Falló'}
                  </Badge>
                  {envio.error && <span className="ui-envios__error">{envio.error}</span>}
                </div>
              ))}
            </div>
          ) : (
            <p className="ui-muted">Este reporte no se ha enviado.</p>
          )}
        </Modal>
      )}
      {!modal && datos && ed.modo === 'nuevo' && ed.editando && (
        <EditorFormatoNuevo ed={ed} areas={datos.areas} muestra={actual} alCrear={() => aviso('El formato se creó. Elígelo en «Formato» para usarlo en este reporte.')} />
      )}
      {modal && datos && (
        <AsistenteReporte
          areas={datos.areas}
          reportes={reportes}
          ed={ed}
          puedeEditar={puedeEditar}
          muestra={actual}
          inicial={inicial}
          cerrar={() => {
            setModal(false)
            setInicial(null)
          }}
          creado={(nuevos) => {
            actualizar((d) => ({ ...d, reportes: [...nuevos.reverse(), ...d.reportes] }))
            setElegido(nuevos[0].num)
            setModal(false)
            setInicial(null)
          }}
        />
      )}
      {modalFormato?.tipo === 'areas' && datos && (
        <Modal
          titulo="Predeterminado de áreas"
          tamano="mediano"
          sub={`Elige en qué áreas se usará «${modalFormato.formato.nombre}» por omisión.`}
          cerrar={() => setModalFormato(null)}
          acciones={<Button onClick={guardarAreas}>Guardar áreas</Button>}
        >
          <div style={{ display: 'grid', gap: 10 }}>
            {datos.areas.map((area) => (
              <label key={area.num} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  type="checkbox"
                  checked={areasElegidas.includes(area.num)}
                  onChange={(e) =>
                    setAreasElegidas((actuales) =>
                      e.target.checked
                        ? [...actuales, area.num]
                        : actuales.filter((num) => num !== area.num),
                    )
                  }
                />
                <span>{area.nombre}</span>
              </label>
            ))}
          </div>
        </Modal>
      )}
      {modalFormatoReporte && actual && (
        <Modal
          titulo="Formato del reporte"
          tamano="chico"
          sub={tituloDe(actual)}
          cerrar={() => setModalFormatoReporte(false)}
          acciones={null}
        >
          <div className="ui-formato-lista" role="listbox" aria-label="Formato">
            {ed.formatos.map((f) => {
              const activo = String(f.id) === String(ed.formato.id)
              return (
                <button
                  key={f.id}
                  type="button"
                  role="option"
                  aria-selected={activo}
                  className={`ui-formato-opcion${activo ? ' is-activo' : ''}`}
                  onClick={async () => {
                    await ed.asignar(actual.num, f.id)
                    setModalFormatoReporte(false)
                  }}
                >
                  <span>{etiquetaFormato(f)}</span>
                  {activo && <span aria-hidden>✓</span>}
                </button>
              )
            })}
          </div>
        </Modal>
      )}
      {modalFormato?.tipo === 'versiones' && (
        <Modal
          titulo="Versiones del formato"
          tamano="mediano"
          sub={modalFormato.formato.nombre}
          cerrar={() => setModalFormato(null)}
          acciones={null}
        >
          {versiones === null ? (
            <p className="ui-muted">Cargando versiones…</p>
          ) : versiones.length === 0 ? (
            <p className="ui-muted">Este formato no tiene versiones.</p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {versiones.map((version) => (
                <div key={version.numero} className="ui-item" style={{ padding: 10 }}>
                  <strong>Versión {version.numero}</strong>
                  <span className="ui-muted">
                    {' '}· {fechaLarga(version.fecha)} · {version.creada_por_nombre || 'Sistema'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}
    </Pantalla>
  )
}
