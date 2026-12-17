import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import './detalleDispositivo.css'
import {
  Alert, Avatar, Battery, Button, Card, EmptyState, IconButton, IconCircle, Input, PeriodFilter, SignalBars, Skeleton,
  StatusBadge,
} from '../../design-system/componentes/index.js'
import { BotonVolver, Migas } from '../../components/BotonVolver'
import { EstadoError } from '../../components/EstadoError'
import { EsqueletoGrafica, EsqueletoLinea, EsqueletoTarjeta } from '../../components/Esqueleto'
import { Modal } from '../../components/Modal'
import { Pantalla } from '../../components/Pantalla'
import { aviso as avisar } from '../../components/confirmacion'
import { useSesion } from '../../context/SesionContext'
import {
  cambiarIntervaloDispositivo, cambiarNombreDispositivo, useAreasCat, useUmbralesCat,
} from '../../hooks/useCatalogos'
import { estadoForzado, useDatos } from '../../hooks/useDatos'
import { cargarNombres, olvidarNombres } from '../../navegacion/nombres'
import * as dispositivosApi from '../../services/dispositivos'
import * as lecturasApi from '../../services/lecturas'
import { enLinea, nivelLectura, statusDispositivo, pagina, puedeEditar, rangoUmbral, VARIABLE } from '../../utils/convertir'
import { haceCuanto, num } from '../../utils/formato'
import { fotoDe } from '../../utils/foto'
import { TarjetaGrafica } from '../panel/GraficaPanel'
import { useCursorPanel } from '../panel/utilidadesGraficas'
import { TarjetaSensores } from './TarjetaSensores'

const MIGA = <Migas a="/dispositivos" modulo="Dispositivos" />
const VOLVER = <BotonVolver a="/dispositivos" etiqueta="Volver a la página anterior" />
// En la banda negra «hace 38 s» no se parte entre número y unidad (quedaría la «s» sola).
const haceCuantoBanda = (iso) => haceCuanto(iso).replace(/hace (\d+) (s|min|h)/, 'hace\u00a0$1\u00a0$2')

async function cargar(numDisp) {
  // Umbrales y áreas salen de los catálogos compartidos (useAreasCat/useUmbralesCat): aquí solo
  // se piden el dispositivo y sus últimas lecturas, en paralelo.
  const [d, lecturas] = await Promise.all([
    dispositivosApi.detalle(numDisp),
    dispositivosApi.ultimasLecturas(numDisp),
  ])
  // Los encargados (nombre y foto) ya vienen en el dispositivo: no se pide /usuarios/,
  // que ANALISTA y OPER no pueden listar (regla 27).
  return { d, lecturas }
}

// Cifras: la variable en peor estado como principal y el resto a la derecha.
function cifrasDetalle({ d, lecturas, umbrales }, sinConexion) {
  const filas = lecturas.map((l) => {
    const u = umbrales.find((x) => x.variable === l.variable)
    return { l, u, nivel: nivelLectura(l.valor, u), info: VARIABLE[l.variable] }
  })
  const PESO = { critical: 2, warning: 1, normal: 0 }
  const principal = sinConexion ? filas[0] : [...filas].sort((a, b) => PESO[b.nivel] - PESO[a.nivel])[0]
  const fuera = !sinConexion && principal?.nivel !== 'normal'
  const bateria = {
    etiqueta: 'Batería', valor: d.nivel_bateria ?? '—', unidad: d.nivel_bateria == null ? '' : '%',
    sub: d.nivel_bateria == null
      ? 'Sin dato'
      : `${d.voltaje_bateria != null ? `${num(Number(d.voltaje_bateria), 2)} V · ` : ''}${d.nivel_bateria <= 15 ? 'Batería baja' : d.nivel_bateria <= 30 ? 'Cambiar pronto' : 'Bien'}`,
    tono: d.nivel_bateria == null ? 'tenue' : d.nivel_bateria <= 15 ? 'peligro' : undefined,
  }
  const muestreo = {
    etiqueta: 'Muestreo', valor: d.intervalo_muestreo_seg, unidad: 's',
    // El equipo aún no recibe su configuración: la plataforma se la vuelve a enviar sola.
    sub: d.configuracion_pendiente
      ? `El equipo mide cada ${d.intervalo_reportado_seg} s · configuración pendiente`
      : `Última lectura ${haceCuantoBanda(d.ultima_conexion)}`,
    tono: d.configuracion_pendiente ? 'peligro' : undefined,
  }
  // Equipo que aún no manda lecturas: la franja muestra su nombre sin cifra en vez de romper la pantalla.
  if (!principal) {
    return {
      principal: { etiqueta: d.nombre, valor: '--.-', tonoValor: 'apagado', sub: 'Sin lecturas guardadas' },
      cifras: [bateria, muestreo],
    }
  }
  return {
    principal: {
      etiqueta: `${principal.info.etiqueta} · ${d.nombre}`,
      valor: num(principal.l.valor, principal.info.decimales),
      unidad: principal.l.unidad,
      tonoValor: sinConexion ? 'tenue' : undefined,
      tonoUnidad: sinConexion ? 'tenue' : fuera ? 'peligro' : undefined,
      tonoSub: sinConexion ? undefined : fuera ? 'peligro' : 'verde',
      sub: sinConexion
        ? `Sin conexión · última lectura ${haceCuantoBanda(d.ultima_conexion)}`
        : `${fuera ? 'Fuera de rango' : 'En rango'} · ${rangoUmbral(principal.u, principal.l.unidad)}`,
    },
    cifras: [
      ...filas
        .filter((f) => f !== principal)
        .map((f) => ({
          etiqueta: f.info.corta,
          valor: num(f.l.valor, f.info.decimales),
          unidad: f.l.unidad,
          sub: sinConexion ? 'Última conocida' : rangoUmbral(f.u, f.l.unidad),
          tono: sinConexion ? 'tenue' : f.nivel === 'normal' ? 'verde' : 'peligro',
        })),
      bateria,
      ...(sinConexion ? [] : [muestreo]),
    ],
  }
}

// Gráficas del Panel (las mismas tarjetas, con el mismo cursor sincronizado) de las variables que mide
// el equipo, con un solo filtro de periodo. Las variables salen de sus últimas lecturas; si no mide
// alguna, su gráfica no se muestra y las demás se reparten el espacio.
const VARIABLES = ['TEMP', 'HUM', 'AIRE']
const PERIODO = { Hoy: 'hoy', '7 días': '7', '30 días': '30' }

async function cargarSeries(numDisp, variables, periodo, lecturas) {
  const ultimaDe = (v) => lecturas.filter((l) => l.variable === v).map((l) => l.fecha_hora).filter(Boolean).sort().at(-1) ?? null
  const series = await Promise.all(variables.map((v) => lecturasApi.serieConDatos(numDisp, v, periodo, ultimaDe(v))))
  return Object.fromEntries(variables.map((v, i) => [v, series[i]]))
}

function GraficasDetalle({ d, umbrales, lecturas, periodo }) {
  const cursor = useCursorPanel()
  const clave = PERIODO[periodo]
  const variables = VARIABLES.filter((v) => lecturas.some((l) => l.variable === v))
  const hist = useDatos(
    () => (variables.length ? cargarSeries(d.num, variables, clave, lecturas) : Promise.resolve({})),
    [d.num, clave, variables.join()],
    { clave: 'dispositivo-series' },
  )
  if (hist.estado === 'error') {
    return (
      <div className="ui-detalle-graficas ui-detalle-graficas--n1">
        <EstadoError reintentar={hist.reintentar} titulo="No pudimos cargar las gráficas" />
      </div>
    )
  }
  if (!variables.length) {
    return (
      <div className="ui-detalle-graficas ui-detalle-graficas--n1">
        <Card className="nc-grow">
          <div className="ui-centro">
            <EmptyState icon="activity" title="Sin lecturas" message={`${d.nombre} aún no ha enviado mediciones.`} />
          </div>
        </Card>
      </div>
    )
  }
  const datos = hist.estado === 'cargando' ? null : hist.datos
  return (
    <div className={`ui-detalle-graficas ui-detalle-graficas--n${variables.length}`}>
      {variables.map((v) => (
        <TarjetaGrafica
          key={v}
          variable={v}
          datos={datos?.[v]}
          umbral={umbrales.find((u) => u.variable === v)}
          dispositivo={d}
          periodo={clave}
          cursor={cursor}
        />
      ))}
    </div>
  )
}

// Silueta del detalle completo mientras carga: ficha, tres gráficas (2/3) y sensores (1/3), igual que
// la pantalla final, para que nada aparezca de golpe fuera del esqueleto.
function EsqueletoDetalle() {
  return (
    <>
      <Card>
        <div className="ui-ficha ui-detalle-dispositivo__ficha" aria-busy="true" aria-label="Cargando dispositivo">
          <Skeleton variant="circle" width={48} height={48} />
          <div className="ui-detalle-dispositivo__identidad" style={{ gap: 8 }}>
            <Skeleton width={220} height={18} />
            <Skeleton width={320} height={12} />
          </div>
        </div>
      </Card>
      <div className="ui-fila ui-detalle-cuerpo">
        <div className="ui-detalle-graficas ui-detalle-graficas--n3">
          {['TEMP', 'HUM', 'AIRE'].map((v) => (
            <Card key={v} className="nc-grow">
              <EsqueletoLinea ancho="30%" alto={14} />
              <EsqueletoGrafica alto={120} />
            </Card>
          ))}
        </div>
        <div className="ui-col">
          <EsqueletoTarjeta lineas={8} className="nc-grow" />
        </div>
      </div>
    </>
  )
}

export function DetalleDispositivo() {
  const { num: numDisp } = useParams()
  const navegar = useNavigate()
  const { rol } = useSesion()
  const detalle = useDatos(() => cargar(numDisp), [numDisp], { clave: 'dispositivo-detalle', cadaMs: 30000, enVivo: true })
  const areasCat = useAreasCat()
  const umbCat = useUmbralesCat()
  const conError = [areasCat, umbCat].filter((f) => f.estado === 'error')
  const { actualizar } = detalle
  const datos = useMemo(() => {
    if (!detalle.datos || !areasCat.datos || !umbCat.datos) return null
    const umbrales = pagina(umbCat.datos).filter((u) => u.dispositivo === Number(numDisp))
    const area = pagina(areasCat.datos).find((a) => a.num === detalle.datos.d.area)
    return { ...detalle.datos, umbrales, area }
  }, [detalle.datos, areasCat.datos, umbCat.datos, numDisp])
  const [periodo, setPeriodo] = useState('Hoy')
  const [intervalo, setIntervalo] = useState(null)
  const [aviso, setAviso] = useState(null)
  const [renombrando, setRenombrando] = useState(false)
  const [nombreBorrador, setNombreBorrador] = useState('')
  const [errorNombre, setErrorNombre] = useState('')
  const [guardandoNombre, setGuardandoNombre] = useState(false)

  if (detalle.estado === 'error' || conError.length) {
    return (
      <Pantalla eyebrow={MIGA} titulo="Detalle de dispositivo" volver={VOLVER}>
        <EstadoError
          reintentar={() => {
            if (detalle.estado === 'error') detalle.reintentar()
            conError.forEach((f) => f.reintentar())
          }}
          titulo="No encontramos este dispositivo"
        />
      </Pantalla>
    )
  }
  if (detalle.estado === 'cargando' || !datos) {
    return (
      <Pantalla
        eyebrow={MIGA}
        titulo="Detalle de dispositivo"
        volver={VOLVER}
        cifras={{ cargando: true, principal: { etiqueta: 'Medición', valor: '--.-', tonoValor: 'apagado' }, cifras: ['c1', 'c2', 'c3', 'c4'].map((etiqueta) => ({ etiqueta })) }}
      >
        <EsqueletoDetalle />
      </Pantalla>
    )
  }

  const { d, umbrales, area } = datos
  const encargados = d.encargados ?? []
  const sinConexion = !enLinea(d) || estadoForzado() === 'sinConexion'
  const editable = puedeEditar(rol) && !sinConexion
  const valorIntervalo = intervalo ?? String(d.intervalo_muestreo_seg)
  const errorIntervalo = Number(valorIntervalo) >= 5 && Number(valorIntervalo) <= 120 ? undefined : 'Usa un valor entre 5 y 120 s.'

  const guardarIntervalo = async () => {
    setAviso(null)
    try {
      // El helper invalida el catálogo de dispositivos para que las demás pantallas lo refresquen.
      const nuevo = await cambiarIntervaloDispositivo(d.num, Number(valorIntervalo))
      actualizar((x) => ({ ...x, d: { ...x.d, intervalo_muestreo_seg: nuevo.intervalo_muestreo_seg } }))
      setIntervalo(null)
      setAviso('Intervalo guardado.')
    } catch {
      setAviso('No se pudo guardar el intervalo.')
    }
  }

  const abrirRenombrar = () => {
    setNombreBorrador(d.nombre)
    setErrorNombre('')
    setGuardandoNombre(false)
    setRenombrando(true)
  }

  const guardarNombre = async () => {
    const nombre = nombreBorrador.trim()
    if (!nombre) {
      setErrorNombre('Escribe un nombre para el dispositivo.')
      return
    }
    setGuardandoNombre(true)
    setErrorNombre('')
    try {
      // El helper invalida el catálogo de dispositivos para que la lista y los selectores tomen el nuevo nombre.
      const nuevo = await cambiarNombreDispositivo(d.num, nombre)
      actualizar((x) => ({ ...x, d: { ...x.d, nombre: nuevo.nombre } }))
      setRenombrando(false)
      setGuardandoNombre(false)
      olvidarNombres()
      // Vuelve a cargar los nombres para que la dirección visible deje el nombre anterior.
      cargarNombres('dispositivos', { forzar: true })
      avisar('Nombre guardado.')
    } catch (error) {
      setErrorNombre(error?.datos?.nombre?.[0] ?? 'No se pudo guardar el nombre.')
      setGuardandoNombre(false)
    }
  }

  return (
    <Pantalla
      eyebrow={<Migas a="/dispositivos" modulo="Dispositivos" actual={d.codigo_mqtt} />}
      titulo="Detalle de dispositivo"
      volver={VOLVER}
      acciones={
        <div className="ui-panel-filtros">
          <PeriodFilter value={periodo} onChange={setPeriodo} />
          {puedeEditar(rol) && (
            <Button variant="secondary" icon="sliders-horizontal" onClick={() => navegar(`/umbrales?dispositivo=${d.num}`)}>
              Editar umbrales
            </Button>
          )}
        </div>
      }
      cifras={cifrasDetalle(datos, sinConexion)}
    >
      <Card>
        <div className="ui-ficha ui-detalle-dispositivo__ficha">
          <IconCircle name="cpu" size="lg" tone="ink" />
          <div className="ui-detalle-dispositivo__identidad">
            <div className="ui-detalle-dispositivo__nombre-fila">
              <strong className="ui-ficha__nombre ui-detalle-dispositivo__nombre" title={d.nombre}>{d.nombre}</strong>
              {rol === 'ADMIN' && (
                <span className="ui-detalle-dispositivo__accion">
                  <IconButton
                    icon="pencil"
                    label="Renombrar dispositivo"
                    title="Renombrar dispositivo"
                    variant="ghost"
                    size="sm"
                    onClick={abrirRenombrar}
                  />
                </span>
              )}
              <StatusBadge {...(sinConexion ? { status: 'offline', label: 'Sin conexión' } : statusDispositivo(d, datos.lecturas, umbrales))} />
            </div>
            <span className="ui-muted" style={{ fontSize: 14 }}>
              {d.codigo_mqtt} · {area?.nombre} · cada {d.intervalo_muestreo_seg} s
            </span>
          </div>
          <div style={{ flex: 1 }} />
          <div className="ui-ficha__datos">
            <div className="ui-dato">
              <span className="ui-eyebrow">Batería</span>
              <Battery level={d.nivel_bateria} />
            </div>
            <div className="ui-dato">
              <span className="ui-eyebrow">Señal</span>
              <SignalBars level={sinConexion ? 0 : 3} showLabel />
            </div>
            <div className="ui-dato">
              <span className="ui-eyebrow">Última lectura</span>
              <strong>{haceCuanto(d.ultima_conexion)}</strong>
            </div>
            <div className="ui-dato ui-dato--encargados">
              <span className="ui-eyebrow">Encargados</span>
              {encargados.length ? (
                <ul className="ui-detalle-encargados">
                  {encargados.map((persona) => (
                    <li key={persona.num}>
                      <Avatar name={persona.nombre} src={fotoDe(persona)} size={24} />
                      <strong title={persona.nombre}>{persona.nombre}</strong>
                      <span className="ui-muted ui-ficha__rol">
                        · {persona.rol === 'SUPER' ? 'Supervisor' : 'Operador'}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <strong>Sin encargados</strong>
              )}
            </div>
          </div>
        </div>
      </Card>
      {sinConexion && (
        <Alert level="offline" title={`Sin conexión · última lectura ${haceCuanto(d.ultima_conexion).toLowerCase()}`}>
          El dispositivo sigue alertando con LED y buzzer aunque no llegue a la plataforma. Los valores que ves son la última lectura conocida.
        </Alert>
      )}
      {/* Gráficas a la izquierda (2/3); sensores e intervalo a la derecha (1/3) */}
      <div className="ui-fila ui-detalle-cuerpo">
        <GraficasDetalle d={d} umbrales={umbrales} lecturas={datos.lecturas} periodo={periodo} />
        <div className="ui-col">
          <TarjetaSensores
            d={d}
            lecturas={datos.lecturas}
            sinConexion={sinConexion}
            editable={puedeEditar(rol)}
            alGuardarSensor={(s) =>
              actualizar((x) => ({ ...x, d: { ...x.d, sensores: x.d.sensores.map((y) => (y.num === s.num ? { ...y, ...s } : y)) } }))
            }
          />
          {editable && (
            <Card className="ui-intervalo">
              <div className="nc-card__head" style={{ marginBottom: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3 className="nc-card__title">Intervalo de muestreo</h3>
                  <p className={`nc-card__sub${aviso ? '' : ' ui-intervalo__resumen'}`}>{aviso ?? `Cada ${d.intervalo_muestreo_seg} s`}</p>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Input
                    label="Enviar lecturas cada"
                    type="number"
                    min={5}
                    max={120}
                    value={valorIntervalo}
                    onChange={(e) => setIntervalo(e.target.value)}
                    suffix="s"
                    error={intervalo != null ? errorIntervalo : undefined}
                    hint="Usa un valor entre 5 y 120 s."
                  />
                </div>
                <div className="ui-intervalo__boton">
                  <Button
                    aria-label="Guardar intervalo"
                    disabled={intervalo == null || !!errorIntervalo}
                    onClick={guardarIntervalo}
                  >
                    Guardar<span className="ui-intervalo__largo"> intervalo</span>
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
      {renombrando && (
        <Modal
          titulo="Renombrar dispositivo"
          sub="Solo el administrador puede cambiar el nombre del equipo."
          cerrar={() => setRenombrando(false)}
          acciones={
            <Button onClick={guardarNombre} disabled={guardandoNombre || !nombreBorrador.trim()}>
              {guardandoNombre ? 'Guardando…' : 'Guardar'}
            </Button>
          }
        >
          <Input
            label="Nombre"
            value={nombreBorrador}
            maxLength={60}
            error={errorNombre}
            onChange={(e) => {
              setErrorNombre('')
              setNombreBorrador(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                if (!guardandoNombre && nombreBorrador.trim()) guardarNombre()
              }
            }}
          />
        </Modal>
      )}
    </Pantalla>
  )
}
