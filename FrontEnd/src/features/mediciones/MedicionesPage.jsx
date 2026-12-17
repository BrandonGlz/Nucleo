import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, Card, Icon, PeriodFilter, Skeleton, STATUS, StatusBadge } from '../../design-system/componentes/index.js'
import { Buscador } from '../../components/Buscador'
import { Select } from '../../components/Desplegable'
import { EsqueletoTabla } from '../../components/Esqueleto'
import { EstadoError } from '../../components/EstadoError'
import { Pantalla } from '../../components/Pantalla'
import { useAreasCat, useDispositivosCat, useUmbralesCat } from '../../hooks/useCatalogos'
import { useDatos } from '../../hooks/useDatos'
import * as lecturasApi from '../../services/lecturas'
import * as seguridad from '../../services/seguridad'
import { LECTURAS_EXPORTAR } from '../../api'
import { nivelLectura, pagina, rangoUmbral, UNIDAD, VARIABLE } from '../../utils/convertir'
import { avisoUltima, fechaCorta, horaSeg, miles, num, puntoSerie } from '../../utils/formato'
import { useSesion } from '../../context/SesionContext'
import { aviso } from '../../components/confirmacion'
import { cargarLecturas, paginaLecturas, paginaSiguiente } from './datos'
import { ultimaLectura, useUltimasLecturas } from '../panel/ultimasLecturas'
import './mediciones.css'

// El estado usa los códigos de la API; el selector del encabezado habla con sus etiquetas.
const PERIODO = { Hoy: 'hoy', '7 días': '7', '30 días': '30' }
const ETIQUETA_PERIODO = { hoy: 'Hoy', 7: '7 días', 30: '30 días' }
// La banda elige la variable por su nombre corto; la API usa el código.
const CODIGO_VARIABLE = Object.fromEntries(Object.entries(VARIABLE).map(([codigo, v]) => [v.corta, codigo]))
const ESTADOS = [
  { value: '', label: 'Todos los estados' },
  { value: 'normal', label: 'Normal' },
  { value: 'warning', label: 'Advertencia' },
  { value: 'critical', label: 'Peligro' },
]

// Histórico dibuja primero unas 50 filas y el resto en el cuadro siguiente: con caché, las 200
// lecturas no bloquean el primer pintado.
const FILAS_INICIALES = 50

// Silueta de los filtros del encabezado (dispositivo y periodo) mientras llegan los datos de la
// primera vista: así la pantalla cambia completa de una vez.
function EsqueletoFiltros({ conDispositivo = true }) {
  return (
    <div className="ui-panel-filtros ui-panel-filtros--esqueleto" aria-busy="true" aria-label="Cargando filtros">
      {conDispositivo && <Skeleton width={280} height="var(--control-alto)" className="ui-esqueleto-control" />}
      <Skeleton width={186} height="var(--control-alto)" className="ui-esqueleto-control" />
    </div>
  )
}

// Junta las lecturas de las tres variables que se midieron en el mismo momento en una fila.
function filasPorMomento(lecturas) {
  const grupos = new Map()
  for (const l of lecturas) {
    const g = grupos.get(l.fecha_hora) ?? { fecha_hora: l.fecha_hora, recibida_en: l.recibida_en }
    g[l.variable_codigo] = l.valor
    grupos.set(l.fecha_hora, g)
  }
  return [...grupos.values()].sort((a, b) => (a.fecha_hora < b.fecha_hora ? 1 : -1))
}

// Texto de la fila que usa el buscador de la tabla (hora y fecha de la medición).
const textoFila = (f) => `${horaSeg(f.fecha_hora)} ${fechaCorta(f.fecha_hora)}`

// Estado de la fila: el peor nivel de sus tres variables contra sus umbrales.
function estadoFila(fila, umbrales) {
  return ['TEMP', 'HUM', 'AIRE']
    .map((v) => nivelLectura(fila[v], umbrales?.find((x) => x.variable === v)))
    .reduce((a, b) => (a === 'critical' || b === 'critical' ? 'critical' : a === 'warning' || b === 'warning' ? 'warning' : 'normal'))
}

export function MedicionesPage() {
  const { organizacion } = useSesion()
  // Catálogos compartidos + últimas lecturas del alcance, en paralelo al abrir la pantalla.
  // Las últimas solo se usan para saltarse la consulta previa de rangoConDatos cuando ya caen
  // dentro del periodo; no se refrescan en vivo aquí.
  const dispCat = useDispositivosCat()
  const areasCat = useAreasCat()
  const umbCat = useUmbralesCat()
  const ult = useUltimasLecturas({ cadaMs: null, enVivo: false })
  const datosListos = Boolean(dispCat.datos && areasCat.datos && umbCat.datos && ult.datos)
  const dispositivos = useMemo(() => (datosListos ? pagina(dispCat.datos) : []), [datosListos, dispCat.datos])
  const areas = useMemo(() => (datosListos ? pagina(areasCat.datos) : []), [datosListos, areasCat.datos])
  const [params] = useSearchParams()
  // «Ver en Histórico» de Nico llega con el dispositivo y el rango exactos de la respuesta.
  const rangoFijo = useMemo(() => {
    const desde = params.get('desde')
    const hasta = params.get('hasta')
    return desde && hasta ? { intervalo: 'hora', desde, hasta } : null
  }, [params])
  const [elegido, setDisp] = useState(() => params.get('dispositivo') ?? '')
  const [variable, setVariable] = useState('HUM')
  const [periodo, setPeriodo] = useState('hoy')
  const [busqueda, setBusqueda] = useState('')
  const [estadoTabla, setEstadoTabla] = useState('')
  const [exportando, setExportando] = useState(false)
  const [cargandoMas, setCargandoMas] = useState(false)
  // Mientras no se elige uno, se muestra el primer dispositivo del alcance del usuario.
  const disp = elegido || String(dispositivos[0]?.num ?? '')
  const lect = useDatos(
    () =>
      disp
        ? cargarLecturas(disp, variable, periodo, rangoFijo, ultimaLectura(ult.datos, disp, variable))
        : new Promise(() => {}),
    [disp, variable, periodo, rangoFijo],
    { clave: 'mediciones-lecturas' },
  )
  // Los umbrales del dispositivo salen del catálogo compartido; cambiar variable o periodo no
  // vuelve a pedirlos.
  const umbrales = useMemo(() => {
    if (!datosListos || !disp) return []
    return pagina(umbCat.datos).filter((u) => u.dispositivo === Number(disp))
  }, [datosListos, umbCat.datos, disp])
  const fuentes = [dispCat, areasCat, umbCat, ult]
  const conError = fuentes.filter((f) => f.estado === 'error')

  // CSV del dispositivo, la variable y el periodo elegidos (GET /lecturas/exportar/).
  const exportar = async () => {
    setExportando(true)
    try {
      const { desde } = lecturasApi.rangoPeriodo(periodo)
      await seguridad.descargarCsv(LECTURAS_EXPORTAR, { dispositivo: disp, variable, desde })
    } catch {
      aviso('No se pudo exportar. Intenta de nuevo.', { tipo: 'error' })
    } finally {
      setExportando(false)
    }
  }

  // Siguiente página del histórico; si mientras tanto cambiaron los filtros, se descarta.
  const cargarMas = async () => {
    const base = lect.datos
    setCargandoMas(true)
    try {
      const r = await paginaLecturas(disp, base.rango, base.siguiente)
      lect.actualizar((d) =>
        d === base ? { ...d, lecturas: [...d.lecturas, ...pagina(r)], siguiente: paginaSiguiente(r) } : d,
      )
    } catch {
      aviso('No se pudieron cargar más lecturas. Intenta de nuevo.', { tipo: 'error' })
    } finally {
      setCargandoMas(false)
    }
  }

  const actual = dispositivos.find((d) => d.num === Number(disp))
  const info = VARIABLE[variable]
  const unidad = UNIDAD[variable]
  const u = umbrales.find((x) => x.variable === variable)

  // Nombre del dispositivo con su área al final cuando el usuario tiene más de una.
  const etiquetaDispositivo = (d) => {
    const area = areas.find((a) => a.num === d.area)
    return `${d.nombre} · ${d.codigo_mqtt}${areas.length > 1 && area ? ` · ${area.nombre}` : ''}`
  }

  // Al cambiar los filtros del encabezado se limpian los de la tabla.
  const cambiarDispositivo = (e) => {
    setDisp(e.target.value)
    setBusqueda('')
    setEstadoTabla('')
  }
  const cambiarPeriodo = (v) => {
    setPeriodo(PERIODO[v])
    setBusqueda('')
    setEstadoTabla('')
  }

  const nombrePeriodo = rangoFijo ? 'el rango de la respuesta' : ETIQUETA_PERIODO[periodo].toLowerCase()
  const vista = useMemo(() => {
    if (!lect.datos) return null
    const serie = lect.datos.serie.map((p) => puntoSerie(p, periodo))
    const valores = lect.datos.serie.map((p) => Number(p.promedio))
    const max = Math.max(...valores)
    const min = Math.min(...valores)
    const prom = valores.reduce((a, b) => a + b, 0) / (valores.length || 1)
    const sobre = u ? lect.datos.serie.filter((p) => Number(p.promedio) > Number(u.peligro_max)) : []
    return { serie, max, min, prom, sobre, filas: filasPorMomento(lect.datos.lecturas) }
  }, [lect.datos, u, periodo])

  // Filtros de la tabla: trabajan sobre las filas ya cargadas, sin pedir nada a la API.
  const q = busqueda.trim().toLowerCase()
  const filtrandoTabla = q !== '' || estadoTabla !== ''
  const filasVisibles = (vista?.filas ?? []).filter(
    (f) => (!q || textoFila(f).toLowerCase().includes(q)) && (!estadoTabla || estadoFila(f, umbrales) === estadoTabla),
  )
  // Primeras ~50 filas al instante; el resto (y las que traiga «Cargar más») en el cuadro siguiente,
  // sin reiniciar el avance al buscar o filtrar.
  const claveVista = vista ? `${disp}|${variable}|${periodo}|${rangoFijo?.desde ?? ''}|${rangoFijo?.hasta ?? ''}` : null
  const [avance, setAvance] = useState({ clave: null, limite: FILAS_INICIALES })
  // Al cambiar la consulta (otro dispositivo, variable, periodo o rango) el avance vuelve a 50 en
  // el mismo render; buscar o filtrar no lo reinicia.
  if (vista && claveVista && avance.clave !== claveVista) {
    setAvance({ clave: claveVista, limite: FILAS_INICIALES })
  }
  const limiteFilas = avance.clave === claveVista ? avance.limite : FILAS_INICIALES
  const filasDibujadas = filasVisibles.slice(0, limiteFilas)
  useEffect(() => {
    if (!claveVista || !vista || avance.clave !== claveVista || avance.limite >= filasVisibles.length) return undefined
    let segundo = 0
    const primero = requestAnimationFrame(() => {
      segundo = requestAnimationFrame(() => {
        setAvance((a) => (a.clave === claveVista ? { ...a, limite: filasVisibles.length } : a))
      })
    })
    return () => {
      cancelAnimationFrame(primero)
      cancelAnimationFrame(segundo)
    }
  }, [claveVista, vista, avance.clave, avance.limite, filasVisibles.length])
  // Mientras no están todas las consultas de la primera vista la pantalla es solo su esqueleto:
  // el dispositivo, el periodo y las lecturas aparecen juntos. Después (otro dispositivo, variable o
  // periodo) los filtros reales se quedan (con el foco) y solo la tabla vuelve a su esqueleto.
  const [primeraVistaLista, setPrimeraVistaLista] = useState(false)
  if (vista && !primeraVistaLista) setPrimeraVistaLista(true)
  const cargando = !vista && !primeraVistaLista && lect.estado !== 'error' && !conError.length

  const controlesVariable = (
    <PeriodFilter
      label="Variable"
      options={['Temperatura', 'Humedad', 'Aire']}
      value={info.corta}
      onChange={(v) => setVariable(CODIGO_VARIABLE[v])}
    />
  )

  const cifras = vista?.serie.length
    ? {
        controles: controlesVariable,
        principal: {
          etiqueta: `${info.etiqueta} · ${nombrePeriodo} · ${actual?.nombre ?? ''}`,
          valor: num(vista.max, info.decimales),
          unidad,
          tonoUnidad: vista.sobre.length ? 'peligro' : undefined,
          tonoSub: vista.sobre.length ? 'peligro' : 'verde',
          sub: vista.sobre.length
            ? `Máximo · ${vista.sobre.length} ${periodo === '30' ? 'días' : 'horas'} sobre el máximo · desde ${vista.serie[lect.datos.serie.indexOf(vista.sobre[0])].time}`
            : `Máximo · en rango ${rangoUmbral(u, unidad)}`,
        },
        cifras: [
          { etiqueta: 'Mínimo', valor: num(vista.min, info.decimales), unidad },
          { etiqueta: 'Promedio', valor: num(vista.prom, info.decimales), unidad, tono: 'verde' },
          { etiqueta: 'Lecturas', valor: miles(Math.round(lect.datos.total / 3)), sub: `Cada ${actual?.intervalo_muestreo_seg ?? 60} s` },
        ],
      }
    : {
        cargando: !vista,
        controles: controlesVariable,
        principal: {
          etiqueta: info.etiqueta,
          valor: '--.-',
          tonoValor: 'apagado',
          sub: vista ? `Sin lecturas de ${actual?.nombre ?? 'este dispositivo'} en este periodo` : 'Cargando lecturas…',
        },
        cifras: [
          { etiqueta: 'Mínimo', valor: '—' },
          { etiqueta: 'Promedio', valor: '—' },
          { etiqueta: 'Lecturas', valor: '—', sub: '—' },
        ],
      }

  const filtros = (
    <div className="ui-panel-filtros">
      {(dispositivos.length > 1 || !datosListos) && (
        <Select
          icon="cpu"
          value={disp}
          title={actual ? etiquetaDispositivo(actual) : undefined}
          disabled={!dispositivos.length}
          onChange={cambiarDispositivo}
          options={
            dispositivos.length
              ? dispositivos.map((d) => ({ value: String(d.num), label: etiquetaDispositivo(d) }))
              : [{ value: '', label: 'Cargando dispositivo seleccionado…' }]
          }
        />
      )}
      <PeriodFilter value={ETIQUETA_PERIODO[periodo]} onChange={cambiarPeriodo} />
    </div>
  )

  return (
    <Pantalla
      eyebrow={cargando ? organizacion : `${organizacion} · lecturas cada ${actual?.intervalo_muestreo_seg ?? 60} s`}
      titulo="Histórico"
      acciones={
        cargando ? (
          <EsqueletoFiltros conDispositivo={!datosListos || dispositivos.length > 1} />
        ) : (
          filtros
        )
      }
      cifras={cifras}
    >
      {lect.estado === 'error' || conError.length ? (
        <EstadoError
          reintentar={() => {
            lect.reintentar()
            conError.forEach((f) => f.reintentar())
          }}
        />
      ) : (
        <Card className="nc-grow">
          <div className="nc-card__head ui-lecturas-cabeza" style={{ marginBottom: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3 className="nc-card__title">Lecturas</h3>
              {cargando ? (
                <p className="nc-card__sub ui-esqueleto-subtitulo">
                  <Skeleton width="46%" height={12} />
                </p>
              ) : (
                <p className="nc-card__sub">
                  {actual?.nombre ?? 'Cargando dispositivo'} · {nombrePeriodo} · hora de medición y de recepción en la plataforma
                  {lect.datos?.ultima && <span className="ui-aviso-ultima"> · {avisoUltima(lect.datos.ultima)}</span>}
                </p>
              )}
            </div>
            {cargando ? (
              <div
                className="ui-lecturas-filtros ui-lecturas-filtros--esqueleto"
                aria-busy="true"
                aria-label="Cargando filtros de la tabla"
              >
                <Skeleton width={220} height="var(--control-alto-sm)" className="ui-esqueleto-control" />
                <Skeleton width={156} height="var(--control-alto-sm)" className="ui-esqueleto-control" />
                <Skeleton width={72} height="var(--control-alto-sm)" className="ui-esqueleto-control" />
              </div>
            ) : (
              <div className="ui-lecturas-filtros">
                <Buscador size="sm" valor={busqueda} cambiar={setBusqueda} placeholder="Buscar hora o fecha…" ancho={220} />
                <Select size="sm" value={estadoTabla} onChange={(e) => setEstadoTabla(e.target.value)} options={ESTADOS} />
                <Button
                  variant="secondary"
                  size="sm"
                  icon="download"
                  className="ui-lecturas__csv"
                  aria-label={exportando ? 'Exportando lecturas a CSV' : 'Exportar lecturas a CSV'}
                  aria-busy={exportando || undefined}
                  disabled={!disp || exportando}
                  onClick={exportar}
                >
                  CSV
                </Button>
              </div>
            )}
          </div>
          {!vista ? (
            <EsqueletoTabla
              etiquetas={['Medición', 'Temperatura', 'Humedad', 'Aire', 'Estado']}
              filas={7}
              anchos={['64%', '54%', '52%', '44%', 70]}
              primera="doble"
              pastillas={[4]}
            />
          ) : (
          <>
          <ul className="ui-lecturas-lista" aria-label="Lecturas del periodo">
            {!filasVisibles.length && (
              <li className="ui-muted ui-lecturas-vacia">
                {vista.filas.length ? 'Ninguna medición cargada coincide con el filtro' : 'Sin lecturas en este periodo'}
              </li>
            )}
            {filasDibujadas.map((f) => {
              const peor = estadoFila(f, umbrales)
              const estado = STATUS[peor]
              return (
                <li key={f.fecha_hora} className="ui-lectura">
                  <div className="ui-lectura__cabeza">
                    <strong className="ui-num">{horaSeg(f.fecha_hora)}</strong>
                    <span className="ui-muted">{fechaCorta(f.fecha_hora)}</span>
                    <span className={`ui-lectura__estado is-${peor}`} role="img" aria-label={estado.label} title={estado.label}>
                      <Icon name={estado.icon} size={16} />
                    </span>
                  </div>
                  <div className="ui-lectura__datos">
                    <span className={variable === 'TEMP' ? 'ui-strong' : undefined}>{num(f.TEMP)} °C</span>
                    <span className={variable === 'HUM' ? 'ui-strong' : undefined}>{num(f.HUM)} %HR</span>
                    <span className={variable === 'AIRE' ? 'ui-strong' : undefined}>{num(f.AIRE, 0)} ppm</span>
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="nc-table-wrap nc-scroll ui-lecturas-tabla">
            <table className="nc-table">
              <thead>
                <tr>
                  <th>Medición</th>
                  <th>Temperatura</th>
                  <th>Humedad</th>
                  <th>Aire</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {vista && !filasVisibles.length && (
                  <tr>
                    <td colSpan={5} className="ui-muted" style={{ textAlign: 'center', padding: '32px 0' }}>
                      {vista.filas.length ? 'Ninguna medición cargada coincide con el filtro' : 'Sin lecturas en este periodo'}
                    </td>
                  </tr>
                )}
                {filasDibujadas.map((f) => {
                  const peor = estadoFila(f, umbrales)
                  const resalta = (v) => (v === variable ? 'ui-num ui-strong' : 'ui-num')
                  return (
                    <tr key={f.fecha_hora}>
                      <td className="ui-num">
                        <strong className="ui-strong">{horaSeg(f.fecha_hora)}</strong>
                        <span className="ui-muted"> · {fechaCorta(f.fecha_hora)}</span>
                        <div className="ui-muted" style={{ fontSize: 12 }}>
                          Recibida {horaSeg(f.recibida_en)}
                        </div>
                      </td>
                      <td className={resalta('TEMP')}>{num(f.TEMP)} °C</td>
                      <td className={resalta('HUM')}>{num(f.HUM)} %HR</td>
                      <td className={resalta('AIRE')}>{num(f.AIRE, 0)} ppm</td>
                      <td>
                        <StatusBadge status={peor} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          </>
          )}
          {vista && vista.filas.length > 0 && (
            <div className="ui-lecturas-pie">
              <span className="ui-muted">
                {filtrandoTabla
                  ? `${miles(filasVisibles.length)} de ${miles(vista.filas.length)} mediciones cargadas coinciden`
                  : lect.datos.siguiente
                    ? `Mostrando ${miles(vista.filas.length)} de ${miles(Math.round(lect.datos.total / 3))} mediciones`
                    : `${miles(vista.filas.length)} mediciones del periodo`}
              </span>
              {lect.datos.siguiente && (
                <Button variant="secondary" size="sm" icon="chevron-down" disabled={cargandoMas} onClick={cargarMas}>
                  {cargandoMas ? 'Cargando…' : 'Cargar más'}
                </Button>
              )}
            </div>
          )}
        </Card>
      )}
    </Pantalla>
  )
}
