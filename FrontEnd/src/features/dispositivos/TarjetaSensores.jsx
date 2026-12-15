import { useState } from 'react'
import { Alert, Badge, Button, Card, IconCircle } from '../../design-system/componentes/index.js'
import { Modal } from '../../components/Modal'
import * as dispositivosApi from '../../services/dispositivos'
import { fechaLarga, haceCuanto, miles } from '../../utils/formato'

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

// Sensores del equipo: si cada uno responde, su calibración, acondicionamiento y vida útil, y al pie la
// versión de firmware del dispositivo (al día o con actualización disponible). Cada sensor es una
// cuadrícula (ícono, nombre y función, estado) con sus datos en renglones completos debajo, así
// ningún texto se monta sobre otro aunque la columna sea angosta.
export function TarjetaSensores({ d, lecturas, sinConexion, editable, alGuardarSensor }) {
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
  return (
    <Card className="nc-grow ui-sensores">
      <div className="nc-card__head ui-sensores__cabeza">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 className="nc-card__title">Sensores</h3>
          <p className="nc-card__sub ui-sensores__resumen">{resumen}</p>
        </div>
      </div>
      <ul className="nc-scroll ui-sensores__lista">
        {filas.map(({ s, vida, clave, ultima }) => {
          const [tone, icon, label] = ESTADO_SENSOR[clave]
          return (
            <li key={s.num} className="ui-sensor">
              <IconCircle name={VAR_POR_SENSOR[s.modelo] ?? 'cpu'} size="sm" />
              <div className="ui-sensor__texto">
                <strong>{s.modelo}</strong>
                <span title={s.funcion ?? undefined}>{s.funcion}</span>
              </div>
              <Badge tone={tone} icon={icon}>
                {label}
              </Badge>
              <ul className="ui-sensor__datos">
                {/* Con el sensor respondiendo la insignia ya lo dice; la hora solo aporta si dejó de responder. */}
                {(clave !== 'responde' || !ultima) && (
                  <li>{ultima ? `Última lectura ${haceCuanto(ultima).toLowerCase()}` : 'Sin lecturas registradas'}</li>
                )}
                {s.fecha_calibracion && <li>Calibrado el {fechaLarga(s.fecha_calibracion + 'T12:00:00')}</li>}
                {s.modelo === 'CCS811' && (
                  <li>
                    <span className={s.fecha_acondicionamiento ? undefined : 'ui-sensor__warning'}>{textoAcondicionamiento(s)}</span>
                    {editable && (
                      <>
                        {' · '}
                        <button type="button" className="ui-enlace" onClick={() => setAcondicionando(s)}>
                          {s.fecha_acondicionamiento ? 'Editar' : 'Registrar'}
                        </button>
                      </>
                    )}
                  </li>
                )}
                <li>
                  <span className={vida.tono ? `ui-sensor__${vida.tono}` : undefined}>{vida.texto}</span>
                  {editable && (
                    <>
                      {' · '}
                      <button type="button" className="ui-enlace" onClick={() => setCambiando(s)}>
                        {s.fecha_puesta_servicio ? 'Cambio' : 'Registrar'}
                      </button>
                    </>
                  )}
                </li>
              </ul>
            </li>
          )
        })}
        <li className="ui-sensor ui-sensor--firmware">
          <IconCircle name="cpu" size="sm" />
          <div className="ui-sensor__texto">
            <strong>{d.version_firmware ? `Firmware v${d.version_firmware}` : 'Firmware'}</strong>
            <span>
              {d.version_firmware
                ? `Informada ${haceCuanto(d.version_reportada_en).toLowerCase()}`
                : 'El equipo la informa al revisar actualizaciones'}
            </span>
          </div>
          {fw && (
            <Badge tone={fw.tone} icon={fw.icon}>
              {fw.label}
            </Badge>
          )}
        </li>
      </ul>
      {acondicionando && (
        <ModalAcondicionamiento sensor={acondicionando} cerrar={() => setAcondicionando(null)} alGuardar={alGuardarSensor} />
      )}
      {cambiando && (
        <ModalCambioSensor sensor={cambiando} cerrar={() => setCambiando(null)} alGuardar={alGuardarSensor} />
      )}
    </Card>
  )
}
