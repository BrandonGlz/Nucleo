import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Badge, Button, Card, EmptyState, Input, Toggle } from '../../design-system/componentes/index.js'
import { Select } from '../../components/Desplegable'
import { EstadoError } from '../../components/EstadoError'
import { Pantalla } from '../../components/Pantalla'
import { useSalida } from '../../hooks/useSalida'
import { useEsMovil } from '../../hooks/useMenuMovil'
import { useDatos } from '../../hooks/useDatos'
import * as dispositivosApi from '../../services/dispositivos'
import * as flasheoApi from '../../services/flasheo'
import * as organizacionesApi from '../../services/organizaciones'
import { pagina } from '../../utils/convertir'
import { datosPuerto, esNativo, soportado } from '../../admin/esp/placa'
import { useCargaFirmware } from './useCargaFirmware'
import './firmware.css'
import { EsqueletoTarjeta } from '../../components/Esqueleto'

const ETAPAS = { borrar: 'Borrando la memoria', grabar: 'Grabando MicroPython', copiar: 'Copiando Núcleo' }
const servicio = flasheoApi.organizacion

// Dispositivos de la organización a los que se les puede grabar (los dados de baja no) y su área.
async function cargarEquipos() {
  const [lista, areas] = await Promise.all([dispositivosApi.lista(), organizacionesApi.areas()])
  const nombreArea = new Map(pagina(areas).map((a) => [a.num, a.nombre]))
  return pagina(lista)
    .filter((d) => d.estado_dispositivo !== 'BAJA')
    .map((d) => ({ ...d, area_nombre: nombreArea.get(d.area) ?? '' }))
}

// Mantiene montado un bloque mientras corre su animación de salida; con el contenido que tenía al irse.
function Presencia({ visible, className = '', children }) {
  const { montado, saliendo } = useSalida(visible)
  const [ultimo, setUltimo] = useState(children)
  if (visible && ultimo !== children) setUltimo(children)
  if (!montado) return null
  return <div className={`ui-presencia${saliendo ? ' is-saliendo' : ''} ${className}`.trim()}>{visible ? children : ultimo}</div>
}

function SinSoporte({ movil }) {
  return (
    <Card className="nc-grow">
      <div className="ui-centro">
        <EmptyState
          icon={movil ? 'monitor-smartphone' : 'usb'}
          title={movil ? 'Usa una computadora para cargar firmware' : 'Este navegador no puede hablar con el ESP32'}
          message={
            movil
              ? 'La carga usa Web Serial y un cable USB: necesitas una computadora con Chrome o Edge.'
              : 'La carga usa Web Serial, que solo existe en navegadores Chromium de escritorio: Chrome o Edge ya lo traen activo; en Brave actívalo en brave://flags › Web Serial. No funciona en Firefox, Safari ni en el celular.'
          }
        />
      </div>
    </Card>
  )
}

function Placa({ placa, puerto }) {
  const info = puerto ? datosPuerto(puerto) : {}
  const filas = [
    ['Conexión', esNativo(puerto) ? 'USB nativo' : `Puente USB-serie (${(info.usbVendorId ?? 0).toString(16).padStart(4, '0')})`],
    ['MicroPython instalado', placa.micropython ? placa.version_mp : 'No tiene'],
    ['Núcleo instalado', placa.nucleo ? `Versión ${placa.version ?? '—'}` : 'No instalado'],
    ['Dispositivo', placa.codigo ? `${placa.codigo}${placa.puente ? ' · llave de Nico AI' : ''}` : 'Sin configurar'],
  ]
  return (
    <dl className="ui-firmware__placa">
      {filas.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd title={v}>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

// Lo que se va a grabar (versión de Núcleo y MicroPython del inventario) y la placa detectada por USB.
function Versiones({ inventario, placa }) {
  const imagenes = inventario.micropython
  const versiones = [...new Set(imagenes.map((m) => m.archivo.match(/v\d+(\.\d+)*/)?.[0] ?? 'Incluido'))]
  const datos = [
    { etiqueta: 'Placa', valor: placa?.chip ?? 'Sin detectar', vacio: !placa },
    { etiqueta: 'Núcleo', valor: inventario.version ?? '—', sub: `${inventario.archivos} archivos` },
    { etiqueta: 'MicroPython', valor: versiones.join(' · ') || '—', sub: imagenes.map((m) => m.chip).join(' y ') },
  ]
  return (
    <dl className="ui-firmware__versiones">
      {datos.map((d) => (
        <div key={d.etiqueta}>
          <dt>{d.etiqueta}</dt>
          <dd className={d.vacio ? 'is-vacio' : undefined} title={d.valor}>{d.valor}</dd>
          {d.sub && <dd className="ui-firmware__versiones-sub" title={d.sub}>{d.sub}</dd>}
        </div>
      ))}
    </dl>
  )
}

function Avance({ avance }) {
  const pct = avance?.valor == null ? null : Math.round(avance.valor * 100)
  return (
    <div className="ui-firmware__avance" role="progressbar" aria-label="Avance de la carga" aria-valuenow={pct ?? undefined} aria-valuemin={0} aria-valuemax={100}>
      <div className="ui-firmware__avance-texto">
        <span>{ETAPAS[avance?.etapa] ?? avance?.etapa}</span>
        <span>{pct == null ? '' : `${pct} %`}</span>
      </div>
      <div className="ui-firmware__barra">
        <span className={pct == null ? 'is-indeterminada' : ''} style={pct == null ? undefined : { transform: `scaleX(${pct / 100})` }} />
      </div>
    </div>
  )
}

// El registro se queda pegado al último paso mientras llegan líneas nuevas.
function Registro({ lineas }) {
  const caja = useRef(null)
  useEffect(() => {
    if (caja.current) caja.current.scrollTop = caja.current.scrollHeight
  }, [lineas])
  if (!lineas.length) {
    return <p className="ui-firmware__vacio">Aquí aparece cada paso mientras se graba la placa.</p>
  }
  return (
    <pre ref={caja} className="ui-firmware__registro nc-scroll" tabIndex={0} aria-label="Registro de la carga">
      {lineas.join('\n')}
    </pre>
  )
}

export function FirmwarePage() {
  const movil = useEsMovil()
  const hayPuerto = soportado()
  const inv = useDatos(servicio.inventario, [], { clave: 'firmware-inventario' })
  const eq = useDatos(cargarEquipos, [], { clave: 'firmware-dispositivos' })
  const equipos = eq.datos ?? []
  const c = useCargaFirmware({ servicio, equipos, inventario: inv.datos })
  const { placa, puerto, fase, f, setF, cambiar } = c
  const trabajando = fase === 'trabajando'
  const sinEquipos = eq.estado === 'listo' && !equipos.length

  let cuerpo
  if (inv.estado === 'error') cuerpo = <EstadoError reintentar={inv.reintentar} />
  else if (inv.estado === 'cargando') {
    // Silueta de la pantalla final: ESP32 y registro a la izquierda, formulario de carga a la derecha.
    cuerpo = (
      <div className="ui-fila ui-firmware" aria-busy="true" aria-label="Cargando firmware">
        <div className="ui-col">
          <EsqueletoTarjeta lineas={3} bloque={92} />
          <EsqueletoTarjeta lineas={2} bloque={160} className="nc-grow" />
        </div>
        <EsqueletoTarjeta lineas={9} className="nc-grow" />
      </div>
    )
  }
  else if (!hayPuerto || movil) cuerpo = <SinSoporte movil={movil || hayPuerto} />
  else {
    cuerpo = (
      <div className="ui-fila ui-firmware">
        <div className="ui-col">
          <Card
            title="ESP32"
            subtitle={puerto ? 'Detectado. Si conectas otro, se detecta solo.' : 'Conéctalo por USB; los que ya autorizaste se detectan solos.'}
            action={
              <Button icon="usb" variant={puerto ? 'secondary' : 'primary'} disabled={trabajando || fase === 'detectando'} onClick={c.elegirPuerto}>
                {puerto ? 'Elegir otro' : 'Conectar ESP32'}
              </Button>
            }
          >
            {fase === 'detectando' && (
              <Alert level="info" title="Detectando el ESP32…">
                Se detiene un momento su programa para leer qué tiene.
              </Alert>
            )}
            {placa && <Placa placa={placa} puerto={puerto} />}
            {!placa && fase !== 'detectando' && (
              <p className="ui-firmware__nota">
                La primera vez el navegador te pide elegir el puerto (aparece como <em>USB JTAG/serial</em>, <em>CP210x</em> o <em>CH340</em>).
              </p>
            )}
            {inv.datos && <Versiones inventario={inv.datos} placa={placa} />}
            <Presencia visible={Boolean(c.pide)}>
              <Alert level="warning" title="Elige otra vez el puerto" action={<Button icon="usb" onClick={c.elegirPuerto}>Elegir puerto</Button>}>
                {c.pide?.mensaje}
              </Alert>
            </Presencia>
            <Presencia visible={Boolean(c.error)}>
              <Alert level="critical" title="No se pudo completar">
                {c.error}
              </Alert>
            </Presencia>
            <Presencia visible={Boolean(c.resultado)}>
              <Alert level="normal" title="Firmware cargado">
                Núcleo {c.resultado?.version} quedó instalado{c.resultado?.codigo ? ` en ${c.resultado.codigo}` : ''} y la placa se reinició. En un
                minuto debe aparecer en línea en <Link to="/dispositivos">Dispositivos</Link>.
              </Alert>
            </Presencia>
          </Card>
          <Card className="nc-grow" title="Registro" subtitle="Lo que va pasando con la placa.">
            <Registro lineas={c.registro} />
          </Card>
        </div>

        <Card title="Cargar firmware" subtitle={placa ? 'Elige qué hacer con la placa detectada.' : 'Se habilita al detectar un ESP32.'}>
          <fieldset className="ui-firmware__form" disabled={!placa || trabajando || fase !== 'listo'}>
            <div className="ui-firmware__modos" role="radiogroup" aria-label="Qué hacer">
              <button
                type="button"
                role="radio"
                aria-checked={f.modo === 'completa'}
                className={`ui-firmware__modo${f.modo === 'completa' ? ' is-activo' : ''}`}
                onClick={() => setF((x) => ({ ...x, modo: 'completa' }))}
              >
                <strong>Instalación completa</strong>
                <span>Borra la placa, graba MicroPython{c.imagen ? ` (${c.imagen.chip})` : ''}, copia Núcleo y su configuración.</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={f.modo === 'actualizar'}
                disabled={!placa?.micropython}
                className={`ui-firmware__modo${f.modo === 'actualizar' ? ' is-activo' : ''}`}
                onClick={() => setF((x) => ({ ...x, modo: 'actualizar', regenerar: !placa?.configurada }))}
              >
                <strong>Solo actualizar Núcleo</strong>
                <span>{placa?.micropython ? 'Conserva MicroPython; reemplaza el firmware de Núcleo.' : 'Requiere que la placa ya tenga MicroPython.'}</span>
              </button>
            </div>
            <Presencia visible={Boolean(placa && f.modo === 'completa' && !c.imagen)}>
              <Alert level="critical" title={`No hay MicroPython para ${placa?.chip}`}>
                Solo hay imágenes para {inv.datos?.micropython.map((m) => m.chip).join(' y ')}.
              </Alert>
            </Presencia>
            <Presencia visible={f.modo === 'actualizar' && Boolean(placa?.configurada)}>
              <Toggle
                label="Generar configuración nueva (Wi-Fi y contraseña MQTT)"
                checked={f.regenerar}
                onChange={() => setF((x) => ({ ...x, regenerar: !x.regenerar }))}
              />
            </Presencia>
            <Presencia visible={c.necesitaConfig} className="ui-firmware__campos">
              <div className="ui-firmware__dispositivo">
              <Select
                label="Dispositivo"
                value={c.dispositivo}
                onChange={cambiar('dispositivo')}
                placeholder={eq.estado === 'cargando' ? 'Cargando…' : 'Elige un dispositivo'}
                hint={
                  sinEquipos
                    ? 'No hay dispositivos registrados: agrégalo primero en Organización › Núcleos.'
                    : 'Se le crea una contraseña MQTT nueva; la anterior deja de servir.'
                }
                options={equipos.map((d) => ({ value: String(d.num), label: `${d.nombre} · ${d.codigo_mqtt}${d.area_nombre ? ` · ${d.area_nombre}` : ''}` }))}
              />
              </div>
              <div className="ui-firmware__puente">
                <Toggle
                  label="Solo llave de Nico AI (sin sensores ni pantalla)"
                  checked={f.puente}
                  onChange={() => setF((x) => ({ ...x, puente: !x.puente }))}
                />
              </div>
              <Input label="Red Wi-Fi (2.4 GHz)" value={f.ssid} onChange={cambiar('ssid')} autoComplete="off" />
              <Input label="Contraseña del Wi-Fi" type="password" value={f.password} onChange={cambiar('password')} autoComplete="new-password" />
              <Input label="Red de respaldo (opcional)" value={f.ssid2} onChange={cambiar('ssid2')} hint="Por ejemplo, el hotspot del celular" autoComplete="off" />
              <Input label="Contraseña de la red de respaldo" type="password" value={f.password2} onChange={cambiar('password2')} autoComplete="new-password" />
            </Presencia>
            <div className="ui-firmware__acciones">
              <Button
                icon={f.modo === 'completa' ? 'cpu' : 'refresh-cw'}
                disabled={!placa || !c.valido || trabajando || (f.modo === 'completa' && !c.imagen)}
                onClick={c.cargar}
              >
                {trabajando ? 'Cargando…' : f.modo === 'completa' ? 'Instalar todo' : 'Actualizar Núcleo'}
              </Button>
              {f.modo === 'completa' && placa && (
                <Badge tone="warning" icon="triangle-alert">
                  Se borra todo lo que tenga la placa
                </Badge>
              )}
            </div>
          </fieldset>
          <Presencia visible={Boolean(c.avance)}>
            <Avance avance={c.avance} />
          </Presencia>
        </Card>
      </div>
    )
  }

  return (
    <Pantalla eyebrow="Conecta un ESP32 por USB a esta computadora" titulo="Cargar firmware">
      {cuerpo}
    </Pantalla>
  )
}
