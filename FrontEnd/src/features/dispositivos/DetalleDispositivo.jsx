import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import './detalleDispositivo.css'
import {
  Alert, Avatar, Badge, Battery, Button, Card, IconButton, IconCircle, Input, PeriodFilter, SignalBars, Skeleton,
  StatusBadge,
} from '../../design-system/componentes/index.js'
import { GraficaAjustable } from '../../components/GraficaAjustable'
import { BotonVolver, Migas } from '../../components/BotonVolver'
import { EstadoError } from '../../components/EstadoError'
import { Modal } from '../../components/Modal'
import { Pantalla } from '../../components/Pantalla'
import { aviso as avisar } from '../../components/confirmacion'
import { useSesion } from '../../context/SesionContext'
import { estadoForzado, useDatos } from '../../hooks/useDatos'
import { cargarNombres, olvidarNombres } from '../../navegacion/nombres'
import * as dispositivosApi from '../../services/dispositivos'
import * as lecturasApi from '../../services/lecturas'
import * as organizacionesApi from '../../services/organizaciones'
import * as umbralesApi from '../../services/umbrales'
import {
  enLinea, nivelLectura, statusDispositivo, pagina, puedeEditar, rangoUmbral, UNIDAD, VARIABLE,
} from '../../utils/convertir'
import { avisoUltima, fechaLarga, haceCuanto, miles, num, puntoSerie } from '../../utils/formato'
import { fotoDe } from '../../utils/foto'

// Estado de cada sensor: primero lo que se registró de él (falla o calibración pendiente) y luego si
// está respondiendo, según su última lectura. Sin conexión no hay forma de saberlo: «Sin datos recientes».
const ESTADO_SENSOR = {
  responde: ['success', 'circle-check', 'Respondiendo'],
  calentando: ['warning', 'clock', 'Calentando'],
  sinDatos: ['offline', 'wifi-off', 'Sin datos recientes'],
  CALIB: ['warning', 'wrench', 'Requiere calibración'],
  FALLA: ['danger', 'octagon-alert', 'Falla'],
}
// Una lectura es reciente si llegó dentro de tres intervalos de muestreo (al menos 2 min).
// Con la configuración pendiente el equipo mide con su propio intervalo: cuenta el más largo.
const intervaloEfectivo = (d) => Math.max(d.intervalo_muestreo_seg, d.intervalo_reportado_seg ?? 0)
const esReciente = (iso, intervaloSeg) => !!iso && Date.now() - new Date(iso).getTime() <= Math.max(3 * intervaloSeg, 120) * 1000

function estadoSensor(s, d, lecturas, sinConexion) {
  const ultima = lecturas
    .filter((l) => l.sensor_modelo === s.modelo)
    .reduce((max, l) => (!max || l.fecha_hora > max ? l.fecha_hora : max), null)
  if (s.estado_sensor === 'FALLA' || s.estado_sensor === 'CALIB') return { clave: s.estado_sensor, ultima }
  if (sinConexion) return { clave: 'sinDatos', ultima }
  // El CCS811 no entrega lecturas estabilizadas en sus primeros 20 min tras arrancar.
  if (s.modelo === 'CCS811' && d.estado_dispositivo === 'CALENT' && !esReciente(ultima, intervaloEfectivo(d))) {
    return { clave: 'calentando', ultima }
  }
  return { clave: esReciente(ultima, intervaloEfectivo(d)) ? 'responde' : 'sinDatos', ultima }
}

// Versión de firmware del equipo contra la publicada para la actualización remota.
function estadoFirmware(d) {
  if (!d.version_firmware) return { tone: 'neutral', icon: 'cpu', label: 'Sin informar' }
  if (!d.version_firmware_publicada) return null
  return d.version_firmware === d.version_firmware_publicada
    ? { tone: 'success', icon: 'circle-check', label: 'Al día' }
    : { tone: 'warning', icon: 'download', label: `Actualización disponible · ${d.version_firmware_publicada}` }
}
const MIGA = <Migas a="/dispositivos" modulo="Dispositivos" />
const VOLVER = <BotonVolver a="/dispositivos" etiqueta="Volver a la página anterior" />
const VAR_POR_SENSOR = { DHT22: 'thermometer', 'MQ-135': 'wind', CCS811: 'wind' }

// Acondicionamiento de 48 h del CCS811 antes de su primera puesta en servicio (SRS 3.2.1).
const DIA_MS = 24 * 3600 * 1000
const aFecha = (yyyymmdd) => fechaLarga(yyyymmdd + 'T12:00:00')
const hoyLocal = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function textoAcondicionamiento(s) {
  if (s.inicio_acondicionamiento && s.fecha_acondicionamiento) {
    return `Acondicionado 48 h · ${aFecha(s.inicio_acondicionamiento)} – ${aFecha(s.fecha_acondicionamiento)}`
  }
  if (s.fecha_acondicionamiento) return `Acondicionado el ${aFecha(s.fecha_acondicionamiento)}`
  return 'Acondicionamiento de 48 h sin registrar'
}
function erroresAcondicionamiento(inicio, fin) {
  const hoy = hoyLocal()
  const e = {}
  if (!inicio) e.inicio = 'Indica cuándo empezó.'
  else if (inicio > hoy) e.inicio = 'No puede ser una fecha futura.'
  if (!fin) e.fin = 'Indica cuándo terminó.'
  else if (fin > hoy) e.fin = 'No puede ser una fecha futura.'
  else if (inicio && !e.inicio && (Date.parse(fin) - Date.parse(inicio)) / DIA_MS < 2) e.fin = 'Deben pasar al menos 48 horas (dos días).'
  return e
}

// Cambio preventivo de cada sensor a las 20 000 h de uso (SRS 3.3.5): 20 000 h ≈ 833 días.
const HORAS_VIDA_SENSOR = 20000
const DIAS_VIDA_SENSOR = 833
const DIAS_AVISO_SENSOR = 30
function estadoVidaSensor(s) {
  if (!s.fecha_puesta_servicio) return { texto: 'Puesta en servicio sin registrar', tono: 'warning' }
  const inicio = `${s.fecha_puesta_servicio}T12:00:00`
  const dias = Math.max(0, Math.round((Date.parse(`${hoyLocal()}T12:00:00`) - Date.parse(inicio)) / DIA_MS))
  const faltan = DIAS_VIDA_SENSOR - dias
  return {
    texto: `Desde ${fechaLarga(inicio)} · ${miles(s.horas_servicio ?? dias * 24)} de ${miles(s.horas_vida_util ?? HORAS_VIDA_SENSOR)} h de uso`,
    tono: faltan <= 0 ? 'danger' : faltan <= DIAS_AVISO_SENSOR ? 'warning' : null,
  }
}

function CampoFecha({ etiqueta, valor, cambiar, error }) {
  return (
    <label className={`nc-field${error ? ' is-error' : ''}`}>
      <span className="nc-field__label">{etiqueta}</span>
      <span className={`nc-input${error ? ' is-error' : ''}`}>
        <input type="date" value={valor} max={hoyLocal()} aria-invalid={error ? true : undefined} onChange={(e) => cambiar(e.target.value)} />
      </span>
      {error && <span className="nc-field__msg nc-field__msg--error">{error}</span>}
    </label>
  )
}

function ModalAcondicionamiento({ sensor, cerrar, alGuardar }) {
  const [inicio, setInicio] = useState(sensor.inicio_acondicionamiento ?? '')
  const [fin, setFin] = useState(sensor.fecha_acondicionamiento ?? '')
  const [tocado, setTocado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [errorApi, setErrorApi] = useState(null)
  const errores = tocado ? erroresAcondicionamiento(inicio, fin) : {}
  const guardar = async () => {
    setTocado(true)
    if (Object.keys(erroresAcondicionamiento(inicio, fin)).length) return
    setEnviando(true)
    setErrorApi(null)
    try {
      alGuardar(await dispositivosApi.registrarAcondicionamiento(sensor.num, { inicio, fin }))
      cerrar()
    } catch (e) {
      const d = e?.datos ?? {}
      setErrorApi([d.inicio_acondicionamiento, d.fecha_acondicionamiento].flat().filter(Boolean)[0] ?? 'No se pudo guardar el acondicionamiento.')
      setEnviando(false)
    }
  }
  return (
    <Modal
      titulo="Acondicionamiento del CCS811"
      sub="Antes de su primera puesta en servicio, el sensor de aire pasa 48 horas encendido para estabilizarse."
      tamano="chico"
      cerrar={cerrar}
      acciones={
        <Button icon="circle-check" disabled={enviando} onClick={guardar}>
          Guardar
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="ui-grid-2">
          <CampoFecha etiqueta="Inicio" valor={inicio} cambiar={setInicio} error={errores.inicio} />
          <CampoFecha etiqueta="Fin" valor={fin} cambiar={setFin} error={errores.fin} />
        </div>
        {errorApi && <Alert level="danger" title={errorApi} />}
      </div>
    </Modal>
  )
}

function ModalCambioSensor({ sensor, cerrar, alGuardar }) {
  const [fecha, setFecha] = useState(sensor.fecha_puesta_servicio ?? '')
  const [tocado, setTocado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [errorApi, setErrorApi] = useState(null)
  const error = !fecha ? 'Indica la fecha de la puesta en servicio.' : fecha > hoyLocal() ? 'No puede ser una fecha futura.' : undefined
  const guardar = async () => {
    setTocado(true)
    if (error) return
    setEnviando(true)
    setErrorApi(null)
    try {
      alGuardar(await dispositivosApi.registrarCambioSensor(sensor.num, fecha))
      cerrar()
    } catch (e) {
      setErrorApi(e?.datos?.fecha_puesta_servicio ?? 'No se pudo guardar el cambio de sensor.')
      setEnviando(false)
    }
  }
  return (
    <Modal
      titulo="Cambio de sensor"
      sub={`Registra la fecha de la nueva puesta en servicio del ${sensor.modelo}. La cuenta de 20 000 horas vuelve a cero.`}
      tamano="chico"
      cerrar={cerrar}
      acciones={
        <Button icon="circle-check" disabled={enviando} onClick={guardar}>
          Guardar
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <CampoFecha etiqueta="Puesta en servicio" valor={fecha} cambiar={setFecha} error={tocado ? error : undefined} />
        {errorApi && <Alert level="danger" title={errorApi} />}
      </div>
    </Modal>
  )
}

async function cargar(numDisp) {
  const [d, lecturas, umb, areas] = await Promise.all([
    dispositivosApi.detalle(numDisp),
    dispositivosApi.ultimasLecturas(numDisp),
    umbralesApi.lista(numDisp),
    organizacionesApi.areas(),
  ])
  // El nombre y la foto del operador ya vienen en el dispositivo: no se pide /usuarios/,
  // que ANALISTA y OPER no pueden listar (regla 27).
  const operador = d.operador
    ? { nombre: d.operador_nombre || 'Operador', foto_url: d.operador_foto || undefined }
    : null
  return { d, lecturas, umbrales: pagina(umb), area: pagina(areas).find((a) => a.num === d.area), operador }
}

// Cifras: la variable en peor estado como principal y el resto a la derecha.
function cifrasDetalle({ d, lecturas, umbrales }, sinConexion) {
  const filas = lecturas.map((l) => {
    const u = umbrales.find((x) => x.variable === l.variable)
    return { l, u, nivel: nivelLectura(l.valor, u), info: VARIABLE[l.variable] }
  })
  const PESO = { critical: 2, warning: 1, normal: 0 }
  const principal = sinConexion ? filas[0] : [...filas].sort((a, b) => PESO[b.nivel] - PESO[a.nivel])[0]
  const fuera = !sinConexion && principal.nivel !== 'normal'
  return {
    principal: {
      etiqueta: `${principal.info.etiqueta} · ${d.nombre}`,
      valor: num(principal.l.valor, principal.info.decimales),
      unidad: principal.l.unidad,
      tonoValor: sinConexion ? 'tenue' : undefined,
      tonoUnidad: sinConexion ? 'tenue' : fuera ? 'peligro' : undefined,
      tonoSub: sinConexion ? undefined : fuera ? 'peligro' : 'verde',
      sub: sinConexion
        ? `Sin conexión · última lectura ${haceCuanto(d.ultima_conexion)}`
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
      {
        etiqueta: 'Batería', valor: d.nivel_bateria ?? '—', unidad: d.nivel_bateria == null ? '' : '%',
        sub: d.nivel_bateria == null
          ? 'Sin dato'
          : `${d.voltaje_bateria != null ? `${num(Number(d.voltaje_bateria), 2)} V · ` : ''}${d.nivel_bateria <= 15 ? 'Batería baja' : d.nivel_bateria <= 30 ? 'Cambiar pronto' : 'Bien'}`,
        tono: d.nivel_bateria == null ? 'tenue' : d.nivel_bateria <= 15 ? 'peligro' : undefined,
      },
      ...(sinConexion ? [] : [{
        etiqueta: 'Muestreo', valor: d.intervalo_muestreo_seg, unidad: 's',
        // El equipo aún no recibe su configuración: la plataforma se la vuelve a enviar sola.
        sub: d.configuracion_pendiente
          ? `El equipo mide cada ${d.intervalo_reportado_seg} s · configuración pendiente`
          : `Última lectura ${haceCuanto(d.ultima_conexion)}`,
        tono: d.configuracion_pendiente ? 'peligro' : undefined,
      }]),
    ],
  }
}

function Grafica({ d, umbrales, variable }) {
  const [periodo, setPeriodo] = useState('Hoy')
  const clave = { Hoy: 'hoy', '7 días': '7', '30 días': '30' }[periodo]
  const { datos } = useDatos(() => lecturasApi.serieConDatos(d.num, variable, clave), [d.num, variable, clave], { clave: 'dispositivo-serie' })
  const u = umbrales.find((x) => x.variable === variable)
  const info = VARIABLE[variable]
  const data = (datos?.puntos ?? []).map((p) => puntoSerie(p, clave))
  return (
    <Card className="nc-grow">
      <div className="nc-card__head" style={{ marginBottom: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 className="nc-card__title">{info.etiqueta} · {periodo.toLowerCase()}</h3>
          <p className="nc-card__sub">
            Umbral {rangoUmbral(u, UNIDAD[variable])}
            {datos?.ultima && <span className="ui-aviso-ultima"> · {avisoUltima(datos.ultima)}</span>}
          </p>
        </div>
        <PeriodFilter value={periodo} onChange={setPeriodo} />
      </div>
      {datos ? (
        <GraficaAjustable
          data={data}
          unit={UNIDAD[variable]}
          threshold={u ? { min: Number(u.peligro_min), max: Number(u.peligro_max) } : undefined}
          minimo={140}
          vacio={`Sin lecturas de ${d.nombre} en este periodo`}
        />
      ) : (
        <Skeleton height={140} />
      )}
    </Card>
  )
}

// Sensores del equipo: si cada uno responde, su última lectura y su calibración, y al pie la versión
// de firmware del dispositivo (al día o con actualización disponible).
function TarjetaSensores({ d, lecturas, sinConexion, editable, alGuardarSensor }) {
  const [acondicionando, setAcondicionando] = useState(null)
  const [cambiando, setCambiando] = useState(null)
  const filas = d.sensores.map((s) => ({ s, vida: estadoVidaSensor(s), ...estadoSensor(s, d, lecturas, sinConexion) }))
  const responden = filas.filter((f) => f.clave === 'responde').length
  const fw = estadoFirmware(d)
  const resumen = sinConexion
    ? 'Sin datos recientes del dispositivo'
    : responden === filas.length
      ? fw?.label === 'Al día'
        ? 'Todo funciona: sensores respondiendo y firmware al día'
        : 'Todos los sensores responden'
      : `${responden} de ${filas.length} sensores responden`
  // En tarjetas angostas (1024 px) el estado baja de renglón en vez de apretar la descripción
  // Poco aire entre el renglón del sensor y su línea de servicio: la tarjeta no debe cortar el firmware.
  const fila = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 12px', padding: '7px 0', borderBottom: '1px solid var(--border)' }
  const derecha = { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, marginLeft: 'auto', textAlign: 'right' }
  const titulo = { flex: '1 1 150px' }
  return (
    <Card className="nc-grow">
      <div className="nc-card__head" style={{ marginBottom: 4 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 className="nc-card__title">Sensores</h3>
          <p className="nc-card__sub">{resumen}</p>
        </div>
      </div>
      <div className="nc-scroll">
        {filas.map(({ s, vida, clave, ultima }) => {
          const [tone, icon, label] = ESTADO_SENSOR[clave]
          return (
            <div key={s.num} style={fila}>
              <IconCircle name={VAR_POR_SENSOR[s.modelo] ?? 'cpu'} size="sm" />
              <div className="ui-titulo-fila" style={titulo}>
                <strong style={{ fontSize: 14, lineHeight: '20px' }}>{s.modelo}</strong>
                <span style={{ fontSize: 12, lineHeight: '16px' }}>
                  {s.funcion}
                  {s.fecha_calibracion && ` · calibrado el ${fechaLarga(s.fecha_calibracion + 'T12:00:00')}`}
                </span>
                {s.modelo === 'CCS811' && (
                  <span style={{ fontSize: 12, lineHeight: '16px' }}>
                    <span style={s.fecha_acondicionamiento ? undefined : { color: 'var(--warning)' }}>{textoAcondicionamiento(s)}</span>
                    {editable && (
                      <>
                        {' · '}
                        <button type="button" className="ui-enlace" style={{ fontSize: 12 }} onClick={() => setAcondicionando(s)}>
                          {s.fecha_acondicionamiento ? 'Editar' : 'Registrar'}
                        </button>
                      </>
                    )}
                  </span>
                )}
              </div>
              <div style={derecha}>
                <Badge tone={tone} icon={icon}>
                  {label}
                </Badge>
                <span className="ui-muted" style={{ fontSize: 12 }}>
                  {ultima ? `Última lectura ${haceCuanto(ultima).toLowerCase()}` : 'Sin lecturas registradas'}
                </span>
              </div>
              {/* A todo el ancho para que no se parta en dos, pero alineada con el texto (ícono 32 px + 12). */}
              <div style={{ flexBasis: '100%', marginTop: -6, paddingLeft: 44, fontSize: 12, lineHeight: '16px', color: 'var(--text-secondary)' }}>
                <span style={vida.tono ? { color: `var(--${vida.tono})` } : undefined}>{vida.texto}</span>
                {editable && (
                  <>
                    {' · '}
                    <button type="button" className="ui-enlace" style={{ fontSize: 12 }} onClick={() => setCambiando(s)}>
                      {s.fecha_puesta_servicio ? 'Cambio' : 'Registrar'}
                    </button>
                  </>
                )}
              </div>
            </div>
          )
        })}
        <div style={{ ...fila, borderBottom: 0 }}>
          <IconCircle name="cpu" size="sm" />
          <div className="ui-titulo-fila" style={titulo}>
            <strong style={{ fontSize: 14, lineHeight: '20px' }}>{d.version_firmware ? `Firmware v${d.version_firmware}` : 'Firmware'}</strong>
            <span style={{ fontSize: 12, lineHeight: '16px' }}>
              {d.version_firmware
                ? `Informada ${haceCuanto(d.version_reportada_en).toLowerCase()}`
                : 'El equipo la informa al revisar actualizaciones'}
            </span>
          </div>
          {fw && (
            <div style={derecha}>
              <Badge tone={fw.tone} icon={fw.icon}>
                {fw.label}
              </Badge>
            </div>
          )}
        </div>
      </div>
      {acondicionando && (
        <ModalAcondicionamiento sensor={acondicionando} cerrar={() => setAcondicionando(null)} alGuardar={alGuardarSensor} />
      )}
      {cambiando && (
        <ModalCambioSensor sensor={cambiando} cerrar={() => setCambiando(null)} alGuardar={alGuardarSensor} />
      )}
    </Card>
  )
}

export function DetalleDispositivo() {
  const { num: numDisp } = useParams()
  const navegar = useNavigate()
  const { rol } = useSesion()
  const { estado, datos, reintentar, actualizar } = useDatos(() => cargar(numDisp), [numDisp], { clave: 'dispositivo-detalle', cadaMs: 30000, enVivo: true })
  const [intervalo, setIntervalo] = useState(null)
  const [aviso, setAviso] = useState(null)
  const [renombrando, setRenombrando] = useState(false)
  const [nombreBorrador, setNombreBorrador] = useState('')
  const [errorNombre, setErrorNombre] = useState('')
  const [guardandoNombre, setGuardandoNombre] = useState(false)

  if (estado === 'error') {
    return (
      <Pantalla eyebrow={MIGA} titulo="Detalle de dispositivo" volver={VOLVER}>
        <EstadoError reintentar={reintentar} titulo="No encontramos este dispositivo" />
      </Pantalla>
    )
  }
  if (estado === 'cargando' || !datos) {
    return (
      <Pantalla
        eyebrow={MIGA}
        titulo="Detalle de dispositivo"
        volver={VOLVER}
        cifras={{ principal: { etiqueta: 'Cargando', valor: '--.-', tonoValor: 'apagado' } }}
      >
        <Skeleton variant="card" />
      </Pantalla>
    )
  }

  const { d, umbrales, area, operador } = datos
  const sinConexion = !enLinea(d) || estadoForzado() === 'sinConexion'
  const editable = puedeEditar(rol) && !sinConexion
  const valorIntervalo = intervalo ?? String(d.intervalo_muestreo_seg)
  const errorIntervalo = Number(valorIntervalo) >= 5 && Number(valorIntervalo) <= 120 ? undefined : 'Usa un valor entre 5 y 120 s.'

  const guardarIntervalo = async () => {
    setAviso(null)
    try {
      const nuevo = await dispositivosApi.cambiarIntervalo(d.num, Number(valorIntervalo))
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
      const nuevo = await dispositivosApi.cambiarNombre(d.num, nombre)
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
        puedeEditar(rol) && (
          <Button variant="secondary" icon="sliders-horizontal" onClick={() => navegar(`/umbrales?dispositivo=${d.num}`)}>
            Editar umbrales
          </Button>
        )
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
            <div className="ui-dato">
              <span className="ui-eyebrow">Asignado a</span>
              {operador ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Avatar name={operador.nombre} src={fotoDe(operador)} size={24} />
                  <strong style={{ fontSize: 14 }}>{operador.nombre}</strong>
                  <span className="ui-muted ui-ficha__rol" style={{ fontSize: 13 }}>
                    · Operador
                  </span>
                </div>
              ) : (
                <strong>Sin operador</strong>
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
      <div className="ui-fila" style={{ gridTemplateColumns: '1.5fr 1fr' }}>
        <Grafica d={d} umbrales={umbrales} variable="HUM" />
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
                  <p className="nc-card__sub">{aviso ?? `Cada ${d.intervalo_muestreo_seg} s`}</p>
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
                <div style={{ paddingTop: 24 }}>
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
