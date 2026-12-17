/* eslint-disable react/set-state-in-effect -- el tablero y los filtros se inicializan al llegar la API */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { busquedaReal } from '../../navegacion/busqueda'
import { Button, Card, EmptyState, Input, Skeleton } from '../../design-system/componentes/index.js'
import { confirmar } from '../../components/confirmacion'
import { Desplegable } from '../../components/Desplegable'
import { Modal } from '../../components/Modal'
import { EstadoError } from '../../components/EstadoError'
import { Pantalla } from '../../components/Pantalla'
import { useSesion } from '../../context/SesionContext'
import { useDatos } from '../../hooks/useDatos'
import { useAreasCat, useDispositivosCat } from '../../hooks/useCatalogos'
import { useEsMovil } from '../../hooks/useMenuMovil'
import * as analiticaApi from '../../services/analitica'
import { EVENTO, escucharPanel } from '../../services/tiempoReal'
import { guardarArchivo } from '../../services/seguridad'
import { pagina } from '../../utils/convertir'
import { fechaLarga, periodo as periodoTexto } from '../../utils/formato'
import { BarraFiltros, SelectorPeriodo } from './BarraFiltros'
import { ControlZoom } from './ControlZoom'
import { LIMITES, TIPOS, metaSugerida } from './catalogo'
import { EditorTablero } from './EditorTablero'
import { Lienzo } from './Lienzo'
import { ListaTableros } from './ListaTableros'
import { PaginasTablero } from './PaginasTablero'
import { ModalCorreoTablero, ModalEnviosTablero } from './Envios'
import { Impresion } from './Impresion'
import { useEscena } from './useEscena'
import { acomodar, clonar, nuevoIdPagina, nuevoIdTarjeta, opcionesIniciales, primerHueco } from './editorRejilla'
import { generarPng, imprimirImagenes, nombrePng } from './exportar'
import { PERIODOS_BARRA, claveConsulta, filtrosDelTablero, leerUrl, parametrosUrl, rangoDePeriodo, variableElegida } from './datos'

const TABLERO_EJECUTIVO = 'Ejecutivo'

function useConsulta({ tarjetas, filtros, cruzado, activo, incluyeAhora, clavePagina, retraso = 0, enVivo = true }) {
  const sinCacheRef = useRef(false)
  const claveActual = claveConsulta({ activo, clavePagina, tarjetas, filtros, cruzado })
  // En edición los cambios se juntan durante `retraso` ms antes de consultar; el resto del tiempo
  // la clave es la de los datos actuales. La clave normalizada también identifica la caché.
  const [pagado, setPagado] = useState(() => ({ clave: claveActual, tarjetas, filtros, cruzado }))
  useEffect(() => {
    if (!retraso) {
      // eslint-disable-next-line react/set-state-in-effect
      if (pagado.clave !== claveActual) setPagado({ clave: claveActual, tarjetas, filtros, cruzado })
      return undefined
    }
    if (pagado.clave === claveActual) return undefined
    const timer = setTimeout(() => setPagado({ clave: claveActual, tarjetas, filtros, cruzado }), retraso)
    return () => clearTimeout(timer)
  }, [claveActual, retraso, pagado.clave, tarjetas, filtros, cruzado])
  const pendiente = Boolean(retraso) && pagado.clave !== claveActual
  const usados = retraso ? pagado : { clave: claveActual, tarjetas, filtros, cruzado }
  const consulta = useDatos(
    () => {
      const sinCache = sinCacheRef.current
      sinCacheRef.current = false
      if (!activo || !usados.tarjetas.length) return Promise.resolve(null)
      return analiticaApi.consultar({
        tarjetas: usados.tarjetas,
        filtros: usados.filtros,
        cruzado: usados.cruzado,
        sinCache,
      })
    },
    [usados.clave],
    { clave: 'analitica-consulta' },
  )
  const { recargar, reintentar } = consulta
  const [refrescando, setRefrescando] = useState(false)
  // Mientras se recalcula con los mismos filtros se conservan las cifras de la página; al cambiar
  // de tablero o página no se muestra lo del anterior.
  const [ultimo, setUltimo] = useState({ clave: null, datos: null })
  const datosVistos = useRef(consulta.datos)
  const actualRef = useRef({ datos: consulta.datos, estado: consulta.estado })

  useEffect(() => {
    actualRef.current = { datos: consulta.datos, estado: consulta.estado }
  }, [consulta.datos, consulta.estado])

  useEffect(() => {
    if (!consulta.datos || (consulta.estado !== 'listo' && consulta.estado !== 'vacio')) return
    const clave = clavePagina ?? null
    // eslint-disable-next-line react/set-state-in-effect
    setUltimo((previo) =>
      previo.datos === consulta.datos && previo.clave === clave
        ? previo
        : { clave, datos: consulta.datos },
    )
  }, [consulta.datos, consulta.estado, clavePagina])

  useEffect(() => {
    if (consulta.datos !== datosVistos.current || consulta.error) {
      datosVistos.current = consulta.datos
      if (refrescando) {
        // eslint-disable-next-line react/set-state-in-effect
        setRefrescando(false)
      }
    }
  }, [consulta.datos, consulta.error, refrescando])

  const refrescar = useCallback((opciones = {}) => {
    sinCacheRef.current = Boolean(opciones?.sinCache)
    datosVistos.current = actualRef.current.datos
    setRefrescando(true)
    if (actualRef.current.estado === 'error') reintentar()
    else recargar()
  }, [reintentar, recargar])

  useEffect(() => {
    if (!activo || !enVivo) return undefined
    const desuscribir = escucharPanel()
    let timer
    const alEvento = () => {
      if (document.visibilityState === 'hidden') return
      clearTimeout(timer)
      timer = setTimeout(refrescar, 5000)
    }
    const alVolver = () => {
      if (document.visibilityState === 'visible') refrescar()
    }
    window.addEventListener(EVENTO, alEvento)
    document.addEventListener('visibilitychange', alVolver)
    const intervalo = incluyeAhora ? setInterval(() => {
      if (document.visibilityState !== 'hidden') refrescar()
    }, 60000) : null
    return () => {
      desuscribir()
      clearTimeout(timer)
      clearInterval(intervalo)
      window.removeEventListener(EVENTO, alEvento)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [activo, incluyeAhora, enVivo, refrescar])

  const mismaPagina = (clavePagina ?? null) === ultimo.clave
  const datosPagina = consulta.datos ?? (mismaPagina ? ultimo.datos : null)
  const estado = pendiente || refrescando ? 'cargando' : consulta.estado
  return {
    estado,
    datos: datosPagina,
    error: consulta.error,
    refrescar,
  }
}

// Silueta del tablero predeterminado: 4 KPI, tendencia y medidor, y la fila de tres tarjetas.
function EsqueletoAnalitica({ listaAbierta }) {
  const tarjeta = (estilo, alto = 80, filas = 2) => (
    <div
      className={`ui-analitica__tarjeta ui-analitica__tarjeta--esqueleto${filas === 1 ? ' ui-analitica__tarjeta--kpi-corta' : ''}`}
      style={{ ...estilo, '--tarjeta-alto': String(filas) }}
      aria-hidden
    >
      <div className="ui-analitica__tarjeta-cabeza">
        <Skeleton width="46%" height={12} />
      </div>
      <div className="ui-analitica__tarjeta-cuerpo ui-analitica__cargando">
        <Skeleton width="36%" height={Math.min(28, alto * 0.2)} />
        <Skeleton width="58%" height={10} />
      </div>
    </div>
  )
  return (
    <Card className={`ui-analitica${listaAbierta ? ' is-lista-abierta' : ''}`} aria-busy="true" aria-label="Cargando Analítica">
      {listaAbierta && (
        <aside className="ui-analitica__lista">
          <div className="ui-analitica__lista-filtros">
            <Skeleton height={44} />
          </div>
          <div className="ui-analitica__lista-items">
            <Skeleton width="38%" height={10} />
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="ui-item ui-analitica__item ui-esqueleto-fila">
                <span className="ui-esqueleto-lineas">
                  <Skeleton width={`${58 + ((i * 7) % 26)}%`} height={12} />
                  <Skeleton width="78%" height={10} />
                </span>
              </div>
            ))}
          </div>
        </aside>
      )}
      <section className="ui-analitica__vista">
        <div className="ui-analitica__panel">
          <div className="ui-analitica__barra ui-esqueleto-barra">
            <Skeleton width={36} height={36} />
            <Skeleton width={142} height={36} />
            <Skeleton width={170} height={36} />
            <Skeleton width={112} height={36} />
            <Skeleton width={96} height={36} />
            <span className="ui-esqueleto-acciones">
              <Skeleton width={72} height={36} />
              <Skeleton width={36} height={36} />
            </span>
          </div>
          <div className="ui-analitica__area">
            <div className="ui-analitica__lienzo ui-analitica__lienzo--esqueleto">
              {tarjeta({ gridColumn: '1 / span 3', gridRow: '1 / span 1' }, 44, 1)}
              {tarjeta({ gridColumn: '4 / span 3', gridRow: '1 / span 1' }, 44, 1)}
              {tarjeta({ gridColumn: '7 / span 3', gridRow: '1 / span 1' }, 44, 1)}
              {tarjeta({ gridColumn: '10 / span 3', gridRow: '1 / span 1' }, 44, 1)}
              {tarjeta({ gridColumn: '1 / span 8', gridRow: '2 / span 3' }, 180, 3)}
              {tarjeta({ gridColumn: '9 / span 4', gridRow: '2 / span 2' }, 120, 2)}
              {tarjeta({ gridColumn: '1 / span 6', gridRow: '5 / span 2' }, 120, 2)}
              {tarjeta({ gridColumn: '7 / span 3', gridRow: '5 / span 2' }, 120, 2)}
              {tarjeta({ gridColumn: '10 / span 3', gridRow: '5 / span 2' }, 120, 2)}
            </div>
            <div className="ui-analitica__pie">
              <div className="ui-esqueleto-tabs">
                <Skeleton width="48%" height={36} />
                <Skeleton width="48%" height={36} />
              </div>
            </div>
          </div>
        </div>
      </section>
    </Card>
  )
}

export function AnaliticaPage() {
  const { organizacion, rol } = useSesion()
  const esMovil = useEsMovil()
  // Zoom del lienzo, el mismo al ver y al personalizar.
  const [zoom, setZoom] = useState(1)
  const escena = useEscena()
  const [searchParams, setSearchParams] = useSearchParams()
  const [inicial] = useState(() => leerUrl(searchParams))
  const [tableroNum, setTableroNum] = useState(inicial.tablero)
  const [paginaId, setPaginaId] = useState(inicial.pagina)
  const [filtros, setFiltros] = useState(inicial.filtros)
  const [cruzado, setCruzado] = useState(null)
  const [listaAbierta, setListaAbierta] = useState(() => window.innerWidth >= 1280)
  const [nuevoAbierto, setNuevoAbierto] = useState(false)
  const [nombreNuevo, setNombreNuevo] = useState('')
  const [desdeNuevo, setDesdeNuevo] = useState('')
  const [creando, setCreando] = useState(false)
  const [errorNuevo, setErrorNuevo] = useState('')
  const [aviso, setAviso] = useState('')
  const [hallazgos, setHallazgos] = useState({})
  const [generandoHallazgos, setGenerando] = useState({})
  const [errorHallazgos, setErrorHallazgos] = useState({})
  const [impresion, setImpresion] = useState(null)
  const [versionesAbiertas, setVersionesAbiertas] = useState(false)
  const [verArchivados, setVerArchivados] = useState(false)
  const [modalCorreo, setModalCorreo] = useState(null)
  const [modalEnvios, setModalEnvios] = useState(null)
  const [enviosHistorial, setEnviosHistorial] = useState(null)
  const [cargandoEnvios, setCargandoEnvios] = useState(false)
  const [errorEnvios, setErrorEnvios] = useState('')
  const [versiones, setVersiones] = useState(null)
  const [editando, setEditando] = useState(false)
  const [borrador, setBorrador] = useState(null)
  const [metaBorrador, setMetaBorrador] = useState({ nombre: '', descripcion: '' })
  const [seleccion, setSeleccion] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [errorEditor, setErrorEditor] = useState('')
  const [configAbierta, setConfigAbierta] = useState(false)
  const [errorConfig, setErrorConfig] = useState('')
  const [erroresConfig, setErroresConfig] = useState({})
  const lienzo = useRef(null)
  const impresionRef = useRef(null)
  const capturaRef = useRef(null)
  const guardiaHistorial = useRef(false)
  const editorRef = useRef({ editando: false, sucio: false })
  const navigate = useNavigate()
  const location = useLocation()

  const tablerosConsulta = useDatos(() => analiticaApi.tableros({ archivados: verArchivados }).then(pagina), [verArchivados], { clave: 'analitica-tableros' })
  const areasCat = useAreasCat()
  const dispositivosCat = useDispositivosCat()
  const tableros = useMemo(() => tablerosConsulta.datos || [], [tablerosConsulta.datos])
  // 7.3 · La lista y el selector solo muestran tableros de la organización. Las plantillas
  // viven únicamente en «Nuevo tablero › Empezar desde».
  const tablerosOrg = useMemo(() => tableros.filter((t) => !t.es_plantilla), [tableros])
  const plantillas = useMemo(() => tableros.filter((t) => t.es_plantilla), [tableros])
  const areas = useMemo(() => pagina(areasCat.datos), [areasCat.datos])
  const dispositivos = useMemo(() => pagina(dispositivosCat.datos), [dispositivosCat.datos])
  const tablero = tablerosOrg.find((t) => t.num === tableroNum)
  const paginas = tablero?.conf?.paginas || []
  const paginaActual = paginas.find((p) => p.id === paginaId) || paginas[0]
  const paginasEditor = borrador?.paginas || []
  const paginaEditor = paginasEditor.find((p) => p.id === paginaId) || paginasEditor[0]
  const paginaConsulta = editando ? paginaEditor : paginaActual
  const tarjetasVista = paginaActual?.tarjetas || []
  const tarjetasEditor = paginaEditor?.tarjetas || []
  const tarjetas = editando ? tarjetasEditor : tarjetasVista
  const sucio = Boolean(
    editando &&
      borrador &&
      tablero &&
      (JSON.stringify(borrador) !== JSON.stringify(tablero.conf) ||
        metaBorrador.nombre !== tablero.nombre ||
        metaBorrador.descripcion !== (tablero.descripcion || '')),
  )

  // eslint-disable-next-line react/set-state-in-effect
  useEffect(() => {
    if (!tablerosOrg.length) return
    const encontrado = tablerosOrg.find((t) => t.num === tableroNum)
    const predeterminado = tablerosOrg.find((t) => t.predeterminado)
    const ejecutivo = tablerosOrg.find((t) => t.nombre === TABLERO_EJECUTIVO)
    const elegido = encontrado || predeterminado || ejecutivo || tablerosOrg[0]
    if (elegido.num !== tableroNum) {
      setTableroNum(elegido.num)
      setPaginaId(elegido.conf?.paginas?.[0]?.id || null)
      // Los filtros que vienen en la URL mandan sobre los del tablero; así un periodo viejo
      // (24h, mes, mes_anterior, 90d) o un rango personalizado no se pierden al abrir el enlace.
      setFiltros((f) => ({
        ...filtrosDelTablero(elegido),
        ...(f.periodo ? { periodo: f.periodo } : {}),
        areas: f.areas ?? [],
        dispositivos: f.dispositivos ?? [],
        desde: f.desde ?? '',
        hasta: f.hasta ?? '',
      }))
      return
    }
    const paginasValidas = editando ? borrador?.paginas : elegido.conf?.paginas
    if (paginasValidas && !paginasValidas.some((p) => p.id === paginaId)) setPaginaId(paginasValidas[0]?.id || null)
    if (filtros.periodo == null) setFiltros((f) => ({ ...f, periodo: elegido.conf?.filtros?.periodo || '30d' }))
  }, [tablerosOrg, tableroNum, paginaId, filtros.periodo, editando, borrador])

  useEffect(() => {
    if (tablerosConsulta.estado === 'listo' && !tablerosOrg.length) {
      if (busquedaReal()) setSearchParams(new URLSearchParams(), { replace: true })
      return
    }
    if (!tableroNum || !paginaId || filtros.periodo == null) return
    setSearchParams(parametrosUrl({ tablero: tableroNum, pagina: paginaId, filtros }), { replace: true })
  }, [tableroNum, paginaId, filtros, setSearchParams, tablerosOrg.length, tablerosConsulta.estado])

  useEffect(() => {
    if (!cruzado) return undefined
    const alEscape = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setCruzado(null)
      }
    }
    document.addEventListener('keydown', alEscape)
    return () => document.removeEventListener('keydown', alEscape)
  }, [cruzado])

  const incluyeAhora = filtros.periodo !== 'mes_anterior'
  const consulta = useConsulta({
    tarjetas,
    filtros,
    cruzado,
    activo: Boolean(tablero && paginaConsulta && filtros.periodo != null),
    incluyeAhora,
    // El tablero forma parte de la clave: cambiar de tablero no deja las cifras del anterior.
    clavePagina: tablero ? `${tablero.num}:${paginaConsulta?.id}` : undefined,
    retraso: editando ? 400 : 0,
    enVivo: !editando,
  })
  const datosPagina = consulta.datos
  // Primera vista de la página: el esqueleto entero cubre también la selección del tablero por
  // omisión y la primera consulta; después (cambiar de página o de filtros) se conserva el marco.
  const [vistoDatos, setVistoDatos] = useState(false)
  if (datosPagina && !vistoDatos) setVistoDatos(true)
  const generado = datosPagina?.generado || null
  const rangoConsulta = datosPagina?.periodo || rangoDePeriodo(filtros.periodo, filtros)

  const textoError = (valor) => (Array.isArray(valor) ? valor[0] : typeof valor === 'string' ? valor : '')

  const mensajeError = (error) => {
    const datos = error?.datos
    if (datos && typeof datos === 'object') {
      const primero = Object.values(datos)
        .flatMap((valor) => (Array.isArray(valor) ? valor : [valor]))
        .find(Boolean)
      if (primero) return String(primero)
    }
    return error?.message || 'No se pudo guardar el tablero.'
  }

  const salirEdicion = () => {
    if (guardiaHistorial.current) {
      guardiaHistorial.current = false
      window.history.replaceState({ ...(window.history.state || {}), analiticaEditor: false }, '', window.location.href)
    }
    setEditando(false)
    setBorrador(null)
    setSeleccion(null)
    setErrorEditor('')
    setGuardando(false)
  }

  const confirmarSalida = async (mensaje) => {
    if (!sucio) return true
    const ok = await confirmar({
      titulo: 'Cambios sin guardar',
      mensaje,
      confirmar: 'Salir sin guardar',
      peligro: true,
    })
    return ok
  }

  const abrirConfiguracion = () => {
    setErrorConfig('')
    setErroresConfig({})
    setConfigAbierta(true)
  }

  const iniciarEdicion = async (objetivo = tablero) => {
    if (!objetivo || !['ADMIN', 'SUPER'].includes(rol)) return
    setErrorEditor('')
    try {
      let meta = objetivo
      if (objetivo.es_plantilla) {
        meta = await analiticaApi.crearTablero({ desde: objetivo.num })
        const lista = pagina(await analiticaApi.tableros({ archivados: verArchivados }))
        tablerosConsulta.actualizar(() => lista)
      }
      const conf = JSON.parse(JSON.stringify(meta.conf))
      const idPagina = conf.paginas.some((p) => p.id === paginaId) ? paginaId : conf.paginas[0]?.id || null
      if (tablero?.num !== meta.num) {
        setTableroNum(meta.num)
        setFiltros(filtrosDelTablero(meta))
        setCruzado(null)
      }
      setBorrador(conf)
      setMetaBorrador({ nombre: meta.nombre, descripcion: meta.descripcion || '' })
      setPaginaId(idPagina)
      setSeleccion(null)
      // Al editar, la lista de tableros se cierra para dejarle el espacio al lienzo y al panel.
      setListaAbierta(false)
      setEditando(true)
    } catch (error) {
      setAviso({ texto: mensajeError(error), error: true })
    }
  }

  const guardarEdicion = async () => {
    if (!tablero || !borrador) return
    if (!sucio) {
      salirEdicion()
      return
    }
    setGuardando(true)
    setErrorEditor('')
    try {
      const cambios = {
        conf: borrador,
        nombre: metaBorrador.nombre.trim(),
        descripcion: metaBorrador.descripcion,
      }
      const respuesta = await analiticaApi.actualizarTablero(tablero.num, cambios)
      const lista = pagina(await analiticaApi.tableros({ archivados: verArchivados }))
      tablerosConsulta.actualizar(() => lista)
      const actual = lista.find((t) => t.num === respuesta.num) || respuesta
      salirEdicion()
      setTableroNum(actual.num)
      setPaginaId(actual.conf?.paginas?.[0]?.id || null)
      setFiltros(filtrosDelTablero(actual))
      setCruzado(null)
      setAviso('Tablero guardado.')
    } catch (error) {
      const datos = error?.datos || {}
      if (datos.nombre || datos.descripcion || datos.conf) {
        setConfigAbierta(true)
        setErrorConfig(textoError(datos.conf))
        setErroresConfig({
          nombre: textoError(datos.nombre),
          descripcion: textoError(datos.descripcion),
        })
      } else {
        setErrorEditor(mensajeError(error))
      }
    } finally {
      setGuardando(false)
    }
  }

  const cancelarEdicion = async () => {
    if (!(await confirmarSalida('Si sales ahora perderás los cambios que no guardaste.'))) return
    salirEdicion()
    setPaginaId(tablero?.conf?.paginas?.[0]?.id || null)
  }

  const actualizarPaginaBorrador = (fn) => {
    setBorrador((previo) => {
      if (!previo) return previo
      const copia = clonar(previo)
      const pagina = copia.paginas.find((p) => p.id === paginaId) || copia.paginas[0]
      if (!pagina) return previo
      fn(pagina, copia)
      return copia
    })
  }

  const cambiarTarjeta = (id, cambios) => {
    actualizarPaginaBorrador((pagina) => {
      const tarjeta = pagina.tarjetas.find((t) => t.id === id)
      if (!tarjeta) return
      const { opciones, meta, ...resto } = cambios
      Object.assign(tarjeta, resto)
      if (opciones) tarjeta.opciones = { ...tarjeta.opciones, ...opciones }
      if (meta === null) delete tarjeta.meta
      else if (meta) tarjeta.meta = { ...tarjeta.meta, ...meta }
      if (cambios.apariencia === null) delete tarjeta.apariencia
      if (cambios.colores === undefined && 'colores' in cambios) delete tarjeta.colores
    })
  }

  const agregarTarjeta = (tipo, destino = null) => {
    const pagina = paginaEditor
    const definicion = TIPOS[tipo]
    if (!pagina || !definicion) return { error: 'Ese tipo de tarjeta no existe.' }
    if (pagina.tarjetas.length >= LIMITES.tarjetas) return { error: 'Esta página ya tiene 12 tarjetas.' }
    const [w, h] = definicion.minimo
    let x
    let y
    if (destino) {
      x = Math.max(0, Math.min(LIMITES.columnas - w, Number(destino.x) || 0))
      y = Math.max(0, Math.min(LIMITES.filas - h, Number(destino.y) || 0))
    } else {
      const hueco = primerHueco(pagina.tarjetas, w, h, tipo)
      if (!hueco) return { error: 'No hay espacio en esta página.' }
      x = hueco.x
      y = hueco.y
    }
    const id = nuevoIdTarjeta(borrador)
    const tarjeta = {
      id,
      tipo,
      x,
      y,
      w,
      h,
      titulo: definicion.nombre,
      opciones: opcionesIniciales(tipo),
    }
    const meta = metaSugerida(tipo, tarjeta.opciones)
    if (meta) tarjeta.meta = meta
    const resultado = destino ? acomodar([...pagina.tarjetas, tarjeta], id, x, y, w, h) : null
    if (destino && !resultado) return { error: 'No cabe en esta página.' }
    actualizarPaginaBorrador((actual) => {
      if (resultado) actual.tarjetas = resultado
      else actual.tarjetas.push(tarjeta)
    })
    setSeleccion(id)
    return { id }
  }

  const moverTarjeta = (id, x, y) => {
    actualizarPaginaBorrador((pagina) => {
      const tarjeta = pagina.tarjetas.find((t) => t.id === id)
      if (!tarjeta) return
      const resultado = acomodar(pagina.tarjetas, id, x, y, tarjeta.w, tarjeta.h)
      if (resultado) pagina.tarjetas = resultado
    })
  }

  // x/y opcionales: el formulario recorre la tarjeta si con el tamaño nuevo se saldría de la página.
  // Devuelve false si no hay acomodo posible.
  const redimensionarTarjeta = (id, w, h, x = null, y = null) => {
    const actual = paginaEditor?.tarjetas?.find((t) => t.id === id)
    if (!actual) return false
    const nx = x ?? actual.x
    const ny = y ?? actual.y
    if (!acomodar(paginaEditor.tarjetas, id, nx, ny, w, h)) return false
    actualizarPaginaBorrador((pagina) => {
      const resultado = acomodar(pagina.tarjetas, id, nx, ny, w, h)
      if (resultado) pagina.tarjetas = resultado
    })
    return true
  }

  const validarTarjeta = (id, x, y, w, h) => {
    const pagina = paginaEditor
    if (!pagina) return false
    const cabe = acomodar(pagina.tarjetas, id, x, y, w, h) !== null
    if (!cabe) setErrorEditor('No cabe en esta página.')
    else if (errorEditor === 'No cabe en esta página.') setErrorEditor('')
    return cabe
  }

  const quitarTarjeta = async (id) => {
    const pagina = paginaEditor
    const tarjeta = pagina?.tarjetas?.find((t) => t.id === id)
    if (!tarjeta) return
    const ok = await confirmar({
      titulo: 'Quitar tarjeta',
      mensaje: `¿Quitar «${tarjeta.titulo}» de esta página?`,
      confirmar: 'Quitar',
      peligro: true,
    })
    if (!ok) return
    actualizarPaginaBorrador((actual) => {
      actual.tarjetas = actual.tarjetas.filter((t) => t.id !== id)
    })
    setSeleccion(null)
  }

  const seleccionarTablero = async (siguiente) => {
    if (!siguiente) return
    if (editando) {
      const ok = await confirmarSalida('Cambiar de tablero descarta los cambios que no guardaste.')
      if (!ok) return
      salirEdicion()
    }
    const aplicar = () => {
      setTableroNum(siguiente.num)
      setPaginaId(siguiente.conf?.paginas?.[0]?.id || null)
      setFiltros(filtrosDelTablero(siguiente))
      setCruzado(null)
    }
    // En tabletas angostas y el celular la lista es una vista: al elegir se vuelve al lienzo.
    if (window.innerWidth < 1024) setListaAbierta(false)
    // El lienzo sale y entra el nuevo; si ya es el tablero abierto no hay nada que animar.
    if (siguiente.num === tableroNum) aplicar()
    else escena.cambiar(aplicar)
  }
  const cambiarPagina = (id) => {
    const aplicar = () => {
      setPaginaId(id)
      setCruzado(null)
      setSeleccion(null)
    }
    if (editando || id === paginaId) aplicar()
    else escena.cambiar(aplicar)
  }

  const agregarPagina = () => {
    if (!borrador) return { error: 'No hay un tablero en edición.' }
    if (borrador.paginas.length >= LIMITES.paginas) return { error: `Máximo ${LIMITES.paginas} páginas.` }
    const usados = new Set(borrador.paginas.map((p) => p.nombre))
    let numero = borrador.paginas.length + 1
    while (usados.has(`Página ${numero}`)) numero += 1
    const id = nuevoIdPagina(borrador)
    setBorrador((previo) => {
      if (!previo) return previo
      const copia = clonar(previo)
      copia.paginas.push({ id, nombre: `Página ${numero}`, tarjetas: [] })
      return copia
    })
    setPaginaId(id)
    setSeleccion(null)
    return { id }
  }

  const renombrarPagina = (id, nombre) => {
    const limpio = String(nombre || '').trim()
    if (!limpio) return 'La página necesita un nombre.'
    if (limpio.length > LIMITES.nombrePagina) return `El nombre no puede pasar de ${LIMITES.nombrePagina} caracteres.`
    setBorrador((previo) => {
      if (!previo) return previo
      const copia = clonar(previo)
      const pagina = copia.paginas.find((p) => p.id === id)
      if (pagina) pagina.nombre = limpio
      return copia
    })
    return null
  }

  const moverPagina = (id, delta) => {
    setBorrador((previo) => {
      if (!previo) return previo
      const copia = clonar(previo)
      const indice = copia.paginas.findIndex((p) => p.id === id)
      const destino = indice + delta
      if (indice < 0 || destino < 0 || destino >= copia.paginas.length) return previo
      const [pagina] = copia.paginas.splice(indice, 1)
      copia.paginas.splice(destino, 0, pagina)
      return copia
    })
  }

  const eliminarPagina = async (id) => {
    if (!borrador || borrador.paginas.length <= 1) return { error: 'El tablero debe conservar al menos una página.' }
    const pagina = borrador.paginas.find((p) => p.id === id)
    if (!pagina) return { error: 'La página no existe.' }
    const ok = await confirmar({
      titulo: 'Eliminar página',
      mensaje: `¿Eliminar «${pagina.nombre}» y sus ${pagina.tarjetas.length} tarjeta(s)?`,
      confirmar: 'Eliminar',
      peligro: true,
    })
    if (!ok) return { error: null }
    const indice = borrador.paginas.findIndex((p) => p.id === id)
    setBorrador((previo) => {
      if (!previo) return previo
      const copia = clonar(previo)
      copia.paginas = copia.paginas.filter((p) => p.id !== id)
      return copia
    })
    if (paginaId === id) {
      const siguiente = borrador.paginas[Math.max(0, indice - 1)] || borrador.paginas[indice + 1]
      setPaginaId(siguiente?.id || null)
      setSeleccion(null)
    }
    return { error: null }
  }
  const cambiarFiltros = (cambios) => {
    setFiltros((f) => {
      const siguiente = { ...f, ...cambios }
      if (cambios.areas) {
        siguiente.dispositivos = (cambios.dispositivos || f.dispositivos).filter((num) => {
          const d = dispositivos.find((item) => item.num === num)
          return d && (!cambios.areas.length || cambios.areas.includes(d.area))
        })
      }
      return siguiente
    })
  }
  const seleccionarCruzado = (tarjeta, seleccion) => {
    if (!seleccion?.dimension || seleccion.valor == null) return
    setCruzado((actual) => {
      if (actual && actual.dimension === seleccion.dimension && String(actual.valor) === String(seleccion.valor)) return null
      return { ...seleccion, origen: tarjeta.id }
    })
  }
  const etiquetaCruzado = useMemo(() => {
    if (!cruzado) return ''
    if (cruzado.dimension === 'area') return areas.find((a) => String(a.num) === String(cruzado.valor))?.nombre || `Área ${cruzado.valor}`
    if (cruzado.dimension === 'dispositivo') return dispositivos.find((d) => String(d.num) === String(cruzado.valor))?.nombre || `Dispositivo ${cruzado.valor}`
    if (cruzado.dimension === 'variable') return variableElegida(cruzado.valor)
    return String(cruzado.valor)
  }, [cruzado, areas, dispositivos])

  const nombreDimensionCruzado = { area: 'Área', dispositivo: 'Dispositivo', variable: 'Variable', nivel: 'Nivel', estado: 'Estado', tipo: 'Tipo' }[cruzado?.dimension] || 'Filtro'
  const resumenFiltros = useMemo(() => {
    const partes = []
    if (filtros.areas.length) {
      const nombres = filtros.areas.map((num) => areas.find((a) => a.num === num)?.nombre).filter(Boolean)
      if (nombres.length) partes.push(`Áreas: ${nombres.join(', ')}`)
    }
    if (filtros.dispositivos.length) {
      const nombres = filtros.dispositivos.map((num) => dispositivos.find((d) => d.num === num)?.nombre).filter(Boolean)
      if (nombres.length) partes.push(`Dispositivos: ${nombres.join(', ')}`)
    }
    if (cruzado) partes.push(`${nombreDimensionCruzado}: ${etiquetaCruzado}`)
    return partes.join(' · ')
  }, [filtros.areas, filtros.dispositivos, areas, dispositivos, cruzado, etiquetaCruzado, nombreDimensionCruzado])

  const periodoExportacion = datosPagina
    ? periodoTexto(datosPagina.periodo.inicio, datosPagina.periodo.fin)
    : rangoConsulta
      ? periodoTexto(rangoConsulta.inicio, rangoConsulta.fin)
      : ''

  // Proporción con la que se ve el lienzo ahora (para «Ajustar a la pantalla» en la imagen).
  const razonEnPantalla = () => {
    const r = document.querySelector('.ui-analitica__lienzo:not(.ui-analitica__lienzo--impreso)')?.getBoundingClientRect()
    // Apaisada siempre (entre 3:2 y 16:9): con el panel de tableros abierto el lienzo queda casi
    // cuadrado y la hoja horizontal del PDF lo encogería.
    return r && r.width && r.height ? Math.min(16 / 9, Math.max(1.5, r.width / r.height)) : null
  }

  // 7.7/7.8 · Captura las páginas con su cabecera sin descargarlas (PNG y correo).
  const capturarPaginas = (paginasDatos, accion) =>
    new Promise((resolve, reject) => {
      capturaRef.current = { resolve, reject }
      setImpresion({
        modo: 'captura',
        accion,
        lienzo: tablero?.conf?.lienzo || null,
        razonPantalla: razonEnPantalla(),
        paginas: paginasDatos,
        tablero: tablero?.nombre,
        organizacion,
        filtros: resumenFiltros,
        periodo: periodoExportacion,
      })
    })

  useEffect(() => {
    if (impresion?.modo !== 'captura' || !impresionRef.current) return undefined
    let vivo = true
    const timer = setTimeout(async () => {
      try {
        const nodos = [...impresionRef.current.querySelectorAll('.ui-analitica__hoja-impresa')]
        if (!nodos.length) throw new Error('No hay páginas para exportar.')
        const blobs = []
        for (const nodo of nodos) blobs.push(await generarPng(nodo))
        if (vivo) capturaRef.current?.resolve({ blobs, accion: impresion.accion })
      } catch (error) {
        if (vivo) capturaRef.current?.reject(error)
      } finally {
        if (vivo) {
          capturaRef.current = null
          setImpresion(null)
        }
      }
    }, 450)
    return () => {
      vivo = false
      clearTimeout(timer)
    }
  }, [impresion])

  const exportar = async (tipo) => {
    try {
      setAviso('')
      if (tipo === 'png') {
        const datos = datosPagina || (await analiticaApi.consultar({ tarjetas: paginaActual.tarjetas, filtros, cruzado }))
        const { blobs } = await capturarPaginas([{ pagina: paginaActual, datos }], 'png')
        guardarArchivo(blobs[0], nombrePng(tablero?.nombre, paginaActual?.nombre))
      } else {
        setAviso(`Preparando el PDF (${paginas.length} ${paginas.length === 1 ? 'página' : 'páginas'})…`)
        const paginasDatos = await Promise.all(
          paginas.map((p) => analiticaApi.consultar({ tarjetas: p.tarjetas, filtros, cruzado }).then((datos) => ({ pagina: p, datos }))),
        )
        // El PDF usa las mismas capturas del PNG para verse igual que la pantalla.
        const { blobs } = await capturarPaginas(paginasDatos, 'pdf')
        setAviso('')
        await imprimirImagenes(blobs, `Analítica · ${tablero?.nombre || 'Tablero'}`)
      }
    } catch (error) {
      setAviso({ texto: error.message || 'No se pudo exportar.', error: true })
    }
  }

  const enviarTableroPorCorreo = async ({ destinatarios, asunto }) => {
    const paginasDatos = await Promise.all(
      paginas.map((p) => analiticaApi.consultar({ tarjetas: p.tarjetas, filtros, cruzado }).then((datos) => ({ pagina: p, datos }))),
    )
    const { blobs } = await capturarPaginas(paginasDatos, 'correo')
    const formulario = new FormData()
    formulario.append('destinatarios', JSON.stringify(destinatarios))
    formulario.append('filtros', JSON.stringify(filtros))
    if (asunto) formulario.append('asunto', asunto)
    blobs.forEach((blob, indice) => formulario.append('paginas', blob, `pagina-${indice + 1}.png`))
    await analiticaApi.enviarTablero(modalCorreo.num, formulario)
    setModalCorreo(null)
    setAviso('Tablero enviado por correo.')
  }

  const abrirHistorialEnvios = async (destino) => {
    if (!destino) return
    setModalEnvios(destino)
    setEnviosHistorial(null)
    setErrorEnvios('')
    setCargandoEnvios(true)
    try {
      setEnviosHistorial(await analiticaApi.enviosTablero(destino.num))
    } catch {
      setErrorEnvios('No se pudo cargar el historial de envíos.')
    } finally {
      setCargandoEnvios(false)
    }
  }

  const actualizarAhora = () => {
    consulta.refrescar({ sinCache: true })
    setAviso('Actualizado ahora.')
  }

  const cambiarPredeterminado = async (destino) => {
    if (!destino) return
    try {
      await analiticaApi.predeterminarTablero(destino.num)
      const lista = pagina(await analiticaApi.tableros({ archivados: verArchivados }))
      tablerosConsulta.actualizar(() => lista)
      setAviso(`«${destino.nombre}» es el tablero predeterminado.`)
    } catch (error) {
      setAviso({ texto: mensajeError(error), error: true })
    }
  }

  const archivarTablero = async (destino) => {
    if (!destino) return
    const ok = await confirmar({
      titulo: 'Archivar tablero',
      mensaje: `¿Archivar «${destino.nombre}»? Dejará de aparecer en la lista y podrás restaurarlo.`,
      confirmar: 'Archivar',
      peligro: true,
    })
    if (!ok) return
    try {
      await analiticaApi.eliminarTablero(destino.num)
      const todas = pagina(await analiticaApi.tableros({ archivados: true }))
      const activos = todas.filter((t) => !t.es_plantilla && t.activo)
      // Si era el último tablero activo, muestra los archivados para poder restaurarlo.
      if (!activos.length) setVerArchivados(true)
      tablerosConsulta.actualizar(() => todas.filter((t) => t.es_plantilla || t.activo || !activos.length))
      if (tablero?.num === destino.num) {
        const siguiente = activos.find((t) => t.predeterminado) || activos.find((t) => t.nombre === TABLERO_EJECUTIVO) || activos[0]
        salirEdicion()
        setConfigAbierta(false)
        setVersionesAbiertas(false)
        setTableroNum(siguiente?.num || null)
        setPaginaId(siguiente?.conf?.paginas?.[0]?.id || null)
        setFiltros(siguiente ? filtrosDelTablero(siguiente) : filtrosDelTablero(null))
      }
      setAviso(activos.length ? 'Tablero archivado.' : 'Tablero archivado. Se muestran los archivados para restaurarlo.')
    } catch (error) {
      setAviso({ texto: mensajeError(error), error: true })
    }
  }

  const restaurarTableroArchivado = async (destino) => {
    if (!destino) return
    try {
      await analiticaApi.restaurarArchivo(destino.num)
      const lista = pagina(await analiticaApi.tableros({ archivados: verArchivados }))
      tablerosConsulta.actualizar(() => lista)
      setAviso(`«${destino.nombre}» se restauró.`)
    } catch (error) {
      setAviso({ texto: mensajeError(error), error: true })
    }
  }

  const personalizarTablero = async (destino) => {
    if (!destino) return
    if (destino.num !== tablero?.num) {
      setTableroNum(destino.num)
      setPaginaId(destino.conf?.paginas?.[0]?.id || null)
      setFiltros(filtrosDelTablero(destino))
    }
    await iniciarEdicion(destino)
  }

  const duplicarTablero = async (destino) => {
    if (!destino) return
    try {
      const creado = await analiticaApi.crearTablero({ desde: destino.num })
      const lista = pagina(await analiticaApi.tableros({ archivados: verArchivados }))
      tablerosConsulta.actualizar(() => lista)
      const copia = lista.find((t) => t.num === creado.num) || creado
      setTableroNum(copia.num)
      setPaginaId(copia.conf?.paginas?.[0]?.id || null)
      setFiltros(filtrosDelTablero(copia))
      setAviso(`Se creó una copia de «${destino.nombre}».`)
      if (!esMovil) await iniciarEdicion(copia)
    } catch (error) {
      setAviso({ texto: mensajeError(error), error: true })
    }
  }

  const accionTablero = (accion, destino) => {
    if (accion === 'personalizar') personalizarTablero(destino)
    else if (accion === 'duplicar') duplicarTablero(destino)
    else if (accion === 'envios') abrirHistorialEnvios(destino)
    else if (accion === 'actualizar') {
      if (destino.num !== tablero?.num) {
        setTableroNum(destino.num)
        setPaginaId(destino.conf?.paginas?.[0]?.id || null)
        setFiltros(filtrosDelTablero(destino))
      }
      consulta.refrescar({ sinCache: true })
      setAviso('Actualizado ahora.')
    } else if (accion === 'predeterminar') cambiarPredeterminado(destino)
    else if (accion === 'archivar') archivarTablero(destino)
    else if (accion === 'restaurar') restaurarTableroArchivado(destino)
  }
  const cambiarFiltrosTablero = (cambios) => {
    setBorrador((previo) => {
      if (!previo) return previo
      const copia = clonar(previo)
      copia.filtros = { ...copia.filtros, ...cambios }
      return copia
    })
    setErrorConfig('')
  }

  const marcarPredeterminado = async () => {
    if (!tablero) return
    setErrorConfig('')
    try {
      await analiticaApi.predeterminarTablero(tablero.num)
      const lista = pagina(await analiticaApi.tableros({ archivados: verArchivados }))
      tablerosConsulta.actualizar(() => lista)
      setAviso('Tablero marcado como predeterminado.')
    } catch (error) {
      setErrorConfig(mensajeError(error))
    }
  }

  const restaurarVersion = async (numero) => {
    if (!tablero) return
    const ok = await confirmar({
      titulo: `Restaurar versión ${numero}`,
      mensaje: 'Se creará una versión nueva igual a la elegida. Los cambios actuales no se pierden si ya están guardados.',
      confirmar: 'Restaurar',
    })
    if (!ok) return
    try {
      const actual = await analiticaApi.restaurarTablero(tablero.num, numero)
      const lista = pagina(await analiticaApi.tableros({ archivados: verArchivados }))
      tablerosConsulta.actualizar(() => lista)
      setVersionesAbiertas(false)
      setConfigAbierta(false)
      salirEdicion()
      setTableroNum(actual.num)
      setPaginaId(actual.conf?.paginas?.[0]?.id || null)
      setFiltros(filtrosDelTablero(actual))
      setAviso(`Versión ${numero} restaurada.`)
    } catch (error) {
      setErrorEditor(mensajeError(error))
    }
  }

  const verVersiones = async () => {
    setVersionesAbiertas(true)
    setVersiones(null)
    try {
      setVersiones(await analiticaApi.versionesTablero(tablero.num))
    } catch {
      setVersiones([])
    }
  }
  const exportarCsv = async (tarjeta) => {
    try {
      setAviso('')
      await analiticaApi.descargarCsvTarjeta({ tarjeta, filtros, cruzado })
    } catch (error) {
      setAviso({ texto: error.message || 'No se pudo descargar el CSV.', error: true })
    }
  }
  const crearNuevo = async () => {
    const nombre = nombreNuevo.trim()
    if (!nombre) {
      setErrorNuevo('Escribe un nombre para el tablero.')
      return
    }
    setCreando(true)
    setErrorNuevo('')
    try {
      const creado = await analiticaApi.crearTablero({ nombre, desde: desdeNuevo ? Number(desdeNuevo) : undefined })
      const lista = pagina(await analiticaApi.tableros({ archivados: verArchivados }))
      tablerosConsulta.actualizar(() => lista)
      const actual = lista.find((t) => t.num === creado.num) || creado
      setNuevoAbierto(false)
      setNombreNuevo('')
      setDesdeNuevo('')
      // 7.3 · Crear desde una plantilla (o en blanco) abre el editor; en el celular solo se muestra.
      if (esMovil) {
        setTableroNum(actual.num)
        setPaginaId(actual.conf?.paginas?.[0]?.id || null)
        setFiltros(filtrosDelTablero(actual))
      } else {
        await iniciarEdicion(actual)
      }
    } catch (error) {
      setErrorNuevo(mensajeError(error))
    } finally {
      setCreando(false)
    }
  }
  const generarHallazgos = async (tarjeta) => {
    setGenerando((m) => ({ ...m, [tarjeta.id]: true }))
    setErrorHallazgos((m) => ({ ...m, [tarjeta.id]: null }))
    try {
      const respuesta = await analiticaApi.hallazgos({ tarjetas, filtros, cruzado })
      setHallazgos((m) => ({ ...m, [tarjeta.id]: respuesta }))
    } catch {
      setErrorHallazgos((m) => ({ ...m, [tarjeta.id]: true }))
    } finally {
      setGenerando((m) => ({ ...m, [tarjeta.id]: false }))
    }
  }

  useEffect(() => {
    editorRef.current = { editando, sucio }
  }, [editando, sucio])

  // El botón Atrás también pide confirmación: una entrada centinela en el historial.
  useEffect(() => {
    if (!editando || !sucio || guardiaHistorial.current) return undefined
    window.history.pushState({ ...(window.history.state || {}), analiticaEditor: true }, '', window.location.href)
    guardiaHistorial.current = true
    return undefined
  }, [editando, sucio])

  useEffect(() => {
    const alVolver = async () => {
      if (!guardiaHistorial.current) return
      const estado = editorRef.current
      if (!estado.editando || !estado.sucio) {
        guardiaHistorial.current = false
        return
      }
      const ok = await confirmar({
        titulo: 'Cambios sin guardar',
        mensaje: 'Si sales ahora perderás los cambios que no guardaste.',
        confirmar: 'Salir sin guardar',
        peligro: true,
      })
      if (ok) {
        guardiaHistorial.current = false
        setEditando(false)
        setBorrador(null)
        setSeleccion(null)
        setErrorEditor('')
        window.history.back()
      } else {
        window.history.pushState({ ...(window.history.state || {}), analiticaEditor: true }, '', window.location.href)
      }
    }
    window.addEventListener('popstate', alVolver)
    return () => window.removeEventListener('popstate', alVolver)
  }, [])

  useEffect(() => {
    if (!editando || !sucio) return undefined
    const alSalir = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', alSalir)
    return () => window.removeEventListener('beforeunload', alSalir)
  }, [editando, sucio])

  // Los enlaces del marco son <a>: se interceptan en captura para no perder el borrador.
  useEffect(() => {
    if (!editando || !sucio) return undefined
    const alClick = async (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const enlace = e.target.closest?.('a[href]')
      if (!enlace || enlace.target || enlace.hasAttribute('download')) return
      const url = new URL(enlace.href, window.location.href)
      if (url.origin !== window.location.origin) return
      const destino = `${url.pathname}${url.search}`
      if (destino === `${window.location.pathname}${window.location.search}`) return
      e.preventDefault()
      e.stopPropagation()
      const ok = await confirmar({
        titulo: 'Cambios sin guardar',
        mensaje: 'Si sales ahora perderás los cambios que no guardaste.',
        confirmar: 'Salir sin guardar',
        peligro: true,
      })
      if (!ok) return
      if (guardiaHistorial.current) {
        guardiaHistorial.current = false
        window.history.replaceState({ ...(window.history.state || {}), analiticaEditor: false }, '', window.location.href)
      }
      setEditando(false)
      setBorrador(null)
      setSeleccion(null)
      setErrorEditor('')
      navigate(`${destino}${url.hash}`)
    }
    document.addEventListener('click', alClick, true)
    return () => document.removeEventListener('click', alClick, true)
  }, [editando, sucio, navigate, location.pathname, location.search])

  const puedeEditar = ['ADMIN', 'SUPER'].includes(rol)
  const puedeEnviar = ['ADMIN', 'SUPER', 'ANALISTA'].includes(rol)
  const nTableros = tablerosOrg.length
  const eyebrow = tablerosConsulta.estado === 'listo'
    ? [organizacion, `${nTableros} ${nTableros === 1 ? 'tablero' : 'tableros'}`].filter(Boolean).join(' · ')
    : organizacion
  const modalNuevo = nuevoAbierto ? (
    <Modal
      titulo="Nuevo tablero"
      sub="Elige un nombre y, si quieres, una plantilla para empezar."
      cerrar={() => setNuevoAbierto(false)}
      cerrarConEscape
      acciones={<Button onClick={crearNuevo} disabled={creando}>{creando ? 'Creando…' : 'Crear tablero'}</Button>}
    >
      <div className="ui-analitica__nuevo">
        <Input label="Nombre" value={nombreNuevo} maxLength={80} onChange={(e) => setNombreNuevo(e.target.value)} placeholder="Mi tablero" />
        <Desplegable
          label="Empezar desde"
          value={desdeNuevo}
          onChange={setDesdeNuevo}
          options={[{ value: '', label: 'En blanco' }, ...plantillas.map((t) => ({ value: t.num, label: t.nombre }))]}
        />
        {errorNuevo && <p className="ui-analitica__error">{errorNuevo}</p>}
      </div>
    </Modal>
  ) : null
  if (tablerosConsulta.estado === 'error') {
    return <Pantalla eyebrow={eyebrow} titulo="Analítica"><EstadoError reintentar={tablerosConsulta.reintentar} /></Pantalla>
  }
  // La primera vista se pinta completa de una vez: mientras no están los tableros y la consulta
  // del tablero elegido (o la selección inicial del predeterminado) se ve el esqueleto entero,
  // sin una pantalla a medias con tarjetas en esqueleto y «Cargando…».
  const esperandoPrimeraVista =
    !vistoDatos &&
    tablerosOrg.length > 0 &&
    !consulta.error &&
    !editando &&
    (!tablero || (Boolean(paginaConsulta) && consulta.estado === 'cargando' && !datosPagina))
  if ((!tablerosOrg.length && tablerosConsulta.estado === 'cargando') || esperandoPrimeraVista) {
    return (
      <Pantalla eyebrow={eyebrow} titulo="Analítica">
        <EsqueletoAnalitica listaAbierta={listaAbierta} />
      </Pantalla>
    )
  }
  if (!tablerosOrg.length) {
    return (
      <Pantalla eyebrow={eyebrow} titulo="Analítica">
        <EmptyState
          icon={verArchivados ? 'archive-restore' : 'layout-dashboard'}
          title={verArchivados ? 'No hay tableros archivados' : 'Aún no hay tableros'}
          message={verArchivados
            ? 'Los tableros que archives aparecerán aquí para que puedas restaurarlos.'
            : puedeEditar ? 'Crea el primero para empezar a consultar los datos de tu organización.' : 'Cuando tu organización cree uno, aparecerá aquí.'}
          action={puedeEditar ? (
            <div className="ui-analitica__vacio-acciones">
              <Button className="ui-analitica__nuevo-tablero" icon="plus" onClick={() => setNuevoAbierto(true)}>Nuevo tablero</Button>
              {/* Aunque no queden tableros activos, los archivados se pueden recuperar desde aquí. */}
              {verArchivados ? (
                <Button variant="secondary" onClick={() => setVerArchivados(false)}>Ver activos</Button>
              ) : (
                <Button variant="secondary" icon="archive-restore" onClick={() => setVerArchivados(true)}>Ver archivados</Button>
              )}
            </div>
          ) : undefined}
        />
        {modalNuevo}
      </Pantalla>
    )
  }
  const botonesEdicion = puedeEditar ? (
    editando ? (
      <>
        <Button icon="save" onClick={guardarEdicion} disabled={guardando || !sucio}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
        <Button variant="secondary" onClick={cancelarEdicion} disabled={guardando}>Cancelar</Button>
      </>
    ) : (
      <Button className="ui-analitica__nuevo-tablero" icon="plus" onClick={() => setNuevoAbierto(true)}>Nuevo tablero</Button>
    )
  ) : null
  // En escritorio el periodo (Hoy/7/30) va en la cabecera y deja libre la barra del tablero.
  const periodoCabecera = !esMovil && tablero && filtros.periodo != null ? (
    <SelectorPeriodo filtros={filtros} alCambiarFiltros={cambiarFiltros} className="ui-analitica__periodo-cabecera" />
  ) : null
  const acciones = periodoCabecera || botonesEdicion ? <>{periodoCabecera}{botonesEdicion}</> : undefined
  return (
    <Pantalla eyebrow={eyebrow} titulo="Analítica" acciones={acciones}>
      <Card className={`ui-analitica${listaAbierta ? ' is-lista-abierta' : ''}`}>
        <ListaTableros
          tableros={tablerosOrg}
          actual={tablero}
          onSelect={seleccionarTablero}
          abierta={listaAbierta}
          alCerrar={() => setListaAbierta(false)}
          archivados={verArchivados}
          alAlternarArchivados={() => setVerArchivados((v) => !v)}
          alAccion={accionTablero}
          puedeEditar={puedeEditar}
        />
        <section className="ui-analitica__vista">
          <div className="ui-analitica__panel">
          <BarraFiltros
            tablero={tablero}
            tableros={tablerosOrg}
            filtros={filtros}
            areas={areas}
            dispositivos={dispositivos}
            cruzado={cruzado}
            etiquetaCruzado={etiquetaCruzado}
            listaAbierta={listaAbierta}
            rango={rangoConsulta}
            alAlternarLista={() => setListaAbierta((v) => !v)}
            alCambiarTablero={seleccionarTablero}
            alCambiarFiltros={cambiarFiltros}
            alQuitarCruzado={() => setCruzado(null)}
            alExportar={exportar}
            alRefrescar={actualizarAhora}
            alVerVersiones={verVersiones}
            alEnviar={() => setModalCorreo(tablero)}
            alPredeterminar={() => cambiarPredeterminado(tablero)}
            alArchivar={() => archivarTablero(tablero)}
            generado={generado}
            actualizando={consulta.estado === 'cargando' && !datosPagina}
            puedeEditar={puedeEditar}
            puedeEnviar={puedeEnviar}
            editando={editando}
            alEditar={() => iniciarEdicion()}
          />
          {aviso && (typeof aviso === 'string' ? (
            <div className="ui-analitica__aviso ui-analitica__aviso--ok" role="status">{aviso}</div>
          ) : (
            <div className="ui-analitica__aviso" role="alert">{aviso.texto}</div>
          ))}
          {errorEditor && <div className="ui-analitica__aviso" role="alert">{errorEditor}</div>}
          {consulta.error && !datosPagina ? (
            <EstadoError reintentar={consulta.refrescar} />
          ) : editando ? (
            <EditorTablero
              pagina={paginaEditor}
              datosPagina={datosPagina}
              cargando={!datosPagina}
              paginas={paginasEditor}
              paginaId={paginaId}
              alCambiarPagina={cambiarPagina}
              seleccion={seleccion}
              alSeleccionar={setSeleccion}
              alMoverTarjeta={moverTarjeta}
              alRedimensionarTarjeta={redimensionarTarjeta}
              alQuitarTarjeta={quitarTarjeta}
              alValidarTarjeta={validarTarjeta}
              alCambiarTarjeta={cambiarTarjeta}
              zoom={zoom}
              alCambiarZoom={setZoom}
              lienzo={borrador?.lienzo || null}
              alCambiarLienzo={(lienzo) => setBorrador((previo) => {
                const siguiente = { ...previo }
                if (lienzo) siguiente.lienzo = lienzo
                else delete siguiente.lienzo
                return siguiente
              })}
              alAgregarTarjeta={agregarTarjeta}
              alConfigurar={abrirConfiguracion}
              alAgregarPagina={agregarPagina}
              alRenombrarPagina={renombrarPagina}
              alMoverPagina={moverPagina}
              alEliminarPagina={eliminarPagina}
            />
          ) : (
            <Lienzo
              pagina={paginaActual}
              datosPagina={datosPagina}
              cargando={!datosPagina}
              actualizando={consulta.estado === 'cargando' && Boolean(datosPagina)}
              cruzado={cruzado}
              alSeleccionar={seleccionarCruzado}
              alQuitarFiltro={() => setCruzado(null)}
              alExportar={exportarCsv}
              alGenerarHallazgos={generarHallazgos}
              generandoHallazgos={generandoHallazgos}
              hallazgos={hallazgos}
              errorHallazgos={errorHallazgos}
              alReintentar={consulta.refrescar}
              innerRef={lienzo}
              pie={paginas.length > 1 || !esMovil ? (
                <>
                  {paginas.length > 1 ? <PaginasTablero paginas={paginas} actual={paginaActual?.id} onCambiar={cambiarPagina} /> : <span />}
                  {!esMovil && <ControlZoom zoom={zoom} alCambiar={setZoom} className="ui-analitica__zoom-vista" />}
                </>
              ) : null}
              zoom={esMovil ? 1 : zoom}
              lienzo={tablero?.conf?.lienzo || null}
              alCambiarZoom={esMovil ? undefined : setZoom}
              escena={`${tablero?.num}:${paginaActual?.id}`}
              saliendoEscena={escena.saliendo}
              alPersonalizar={puedeEditar && !esMovil && tablero?.activo ? () => iniciarEdicion() : undefined}
            />
          )}
          </div>
        </section>
      </Card>
      {impresion && (
        <Impresion
          {...impresion}
          ref={impresionRef}
          hallazgos={hallazgos}
          captura={impresion.modo === 'captura'}
        />
      )}
      {modalCorreo && (
        <ModalCorreoTablero
          tablero={modalCorreo}
          paginas={paginas.length}
          alCerrar={() => setModalCorreo(null)}
          alEnviar={enviarTableroPorCorreo}
        />
      )}
      {modalEnvios && (
        <ModalEnviosTablero
          tablero={modalEnvios}
          envios={enviosHistorial}
          cargando={cargandoEnvios}
          error={errorEnvios}
          alCerrar={() => setModalEnvios(null)}
        />
      )}
      {configAbierta && tablero && borrador && (
        <Modal
          titulo="Configurar tablero"
          sub={tablero.nombre}
          cerrar={() => setConfigAbierta(false)}
          cerrarConEscape
          acciones={<Button variant="secondary" onClick={() => setConfigAbierta(false)}>Listo</Button>}
        >
          <div className="ui-editor__config">
            <Input label="Nombre" value={metaBorrador.nombre} maxLength={80} error={erroresConfig.nombre} onChange={(e) => { setErroresConfig((x) => ({ ...x, nombre: '' })); setMetaBorrador((m) => ({ ...m, nombre: e.target.value })) }} />
            <Input label="Descripción" value={metaBorrador.descripcion} maxLength={200} error={erroresConfig.descripcion} onChange={(e) => { setErroresConfig((x) => ({ ...x, descripcion: '' })); setMetaBorrador((m) => ({ ...m, descripcion: e.target.value })) }} />
            <div className="ui-editor__tamano">
              <Desplegable
                label="Periodo por omisión"
                value={borrador.filtros?.periodo || '7d'}
                onChange={(valor) => cambiarFiltrosTablero({ periodo: valor })}
                options={[
                  ...PERIODOS_BARRA.map(([value, label]) => ({ value, label })),
                  ...(PERIODOS_BARRA.some(([value]) => value === (borrador.filtros?.periodo || '7d'))
                    ? []
                    : [{ value: borrador.filtros?.periodo || '7d', label: 'Personalizado (heredado)' }]),
                ]}
              />
            </div>
            {errorConfig && <p className="ui-analitica__error" role="alert">{errorConfig}</p>}
            <div className="ui-editor__config-acciones">
              <Button variant="secondary" size="sm" icon="layout-dashboard" onClick={marcarPredeterminado} disabled={tablero.predeterminado}>
                {tablero.predeterminado ? 'Predeterminado' : 'Marcar como predeterminado'}
              </Button>
              <Button variant="secondary" size="sm" icon="history" onClick={() => { setConfigAbierta(false); verVersiones() }}>
                Versiones
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {versionesAbiertas && (
        <Modal titulo="Versiones del tablero" sub={tablero?.nombre} cerrar={() => setVersionesAbiertas(false)} cerrarConEscape acciones={null}>
          {versiones === null ? (
            <p className="ui-muted">Cargando versiones…</p>
          ) : versiones.length === 0 ? (
            <p className="ui-muted">Este tablero no tiene versiones.</p>
          ) : (
            <div className="ui-analitica__versiones">
              {versiones.map((version) => (
                <div key={version.numero} className="ui-analitica__version">
                  <span className="ui-analitica__version-texto">
                    <strong>Versión {version.numero}</strong>
                    <span>· {fechaLarga(version.fecha)} · {version.creada_por_nombre || 'Sistema'}</span>
                  </span>
                  {puedeEditar && !tablero?.es_plantilla && (
                    <Button variant="secondary" size="sm" onClick={() => restaurarVersion(version.numero)}>Restaurar</Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}
      {modalNuevo}
    </Pantalla>
  )
}
