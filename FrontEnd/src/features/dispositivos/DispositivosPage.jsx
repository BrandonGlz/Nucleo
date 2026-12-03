import { useSesion } from '../../context/SesionContext'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Battery, Card, DeviceTable, Icon, IconButton, IconCircle, SignalBars, Skeleton, StatusBadge, Tabs,
} from '../../design-system/componentes/index.js'
import { Buscador } from '../../components/Buscador'
import { Select } from '../../components/Desplegable'
import { EsqueletoTabla } from '../../components/Esqueleto'
import { EstadoError } from '../../components/EstadoError'
import { Pantalla } from '../../components/Pantalla'
import { useMonitoreo } from '../../hooks/useMonitoreo'
import { enLinea, nivelLectura, statusDispositivo, VARIABLE } from '../../utils/convertir'
import { haceCuanto } from '../../utils/formato'

const VISTAS = [
  { id: 'lista', label: 'Lista', icon: 'list', ariaLabel: 'Vista de lista' },
  { id: 'tarjetas', label: 'Tarjetas', icon: 'layout-grid', ariaLabel: 'Vista de tarjetas' },
]
const CLAVE_VISTA = 'nucleo.dispositivos.vista'
const leerVista = () => {
  try {
    return localStorage.getItem(CLAVE_VISTA) === 'tarjetas' ? 'tarjetas' : 'lista'
  } catch {
    return 'lista'
  }
}
// Etiquetas que caben en las tarjetas (cuatro por fila).
const ETIQUETA_CORTA = { TEMP: 'Temp.', HUM: 'Humedad', AIRE: 'Aire' }
const sinAcentos = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const FILTROS = [
  ['all', 'Todos', 'list'],
  ['normal', 'Normal', 'circle-check'],
  ['warning', 'Advertencia', 'triangle-alert'],
  ['critical', 'Crítico', 'octagon-alert'],
  ['offline', 'Sin conexión', 'wifi-off'],
]
// El contrato no trae la intensidad de la señal: se estima con la última conexión.
const senal = (d) => (!enLinea(d) ? 0 : (d.nivel_bateria ?? 100) > 60 ? 4 : 3)

// Misma silueta que la tarjeta real: cabecera, tres lecturas y pie de batería y señal.
function TarjetaDispositivoEsqueleto() {
  return (
    <div className="ui-disp-card ui-disp-card--esqueleto" aria-busy="true">
      <div className="ui-disp-card__cabeza">
        <Skeleton variant="circle" width={40} />
        <span className="ui-esqueleto-lineas">
          <Skeleton width="62%" height={14} />
          <Skeleton width="48%" height={11} />
        </span>
        <Skeleton width={76} height={24} />
      </div>
      <div className="ui-disp-card__lecturas">
        {[0, 1, 2].map((i) => (
          <div key={i}>
            <Skeleton width="58%" height={10} />
            <Skeleton width="72%" height={17} />
          </div>
        ))}
      </div>
      <div className="ui-disp-card__pie">
        <Skeleton width={54} height={12} />
        <Skeleton width={34} height={12} />
        <Skeleton width="42%" height={11} />
      </div>
    </div>
  )
}

// Tarjeta de un dispositivo: estado, sus tres lecturas y batería, señal y última conexión.
function TarjetaDispositivo({ d, area, umbrales, abrir }) {
  const apagado = d.status === 'offline'
  return (
    <button type="button" className={`ui-disp-card is-${d.status}`} onClick={abrir}>
      <div className="ui-disp-card__cabeza">
        <IconCircle name="cpu" size="md" tone={apagado ? 'neutral' : 'ink'} />
        <div className="ui-titulo-fila" style={{ flex: 1 }}>
          <strong title={d.nombre}>{d.nombre}</strong>
          <span>
            {d.codigo_mqtt} · {area}
          </span>
        </div>
        <StatusBadge status={d.status} label={d.label} />
      </div>
      <div className="ui-disp-card__lecturas">
        {['TEMP', 'HUM', 'AIRE'].map((v) => {
          const l = d.lecturas?.find((x) => x.variable === v)
          const nivel = apagado ? 'offline' : nivelLectura(l?.valor, umbrales.find((u) => u.dispositivo === d.num && u.variable === v))
          return (
            <div key={v} className={`is-${nivel}`}>
              <span>
                <Icon name={VARIABLE[v].icono} size={13} /> {ETIQUETA_CORTA[v]}
              </span>
              <strong className="ui-num">
                {l ? Number(l.valor).toFixed(VARIABLE[v].decimales) : '—'}
                <small> {l?.unidad}</small>
              </strong>
            </div>
          )
        })}
      </div>
      <div className="ui-disp-card__pie">
        <Battery level={d.nivel_bateria} />
        <SignalBars level={senal(d)} />
        <span className="ui-muted">{haceCuanto(d.ultima_conexion)}</span>
        <span className="ui-muted ui-num" style={{ marginLeft: 'auto' }}>
          Cada {d.intervalo_muestreo_seg} s
        </span>
      </div>
    </button>
  )
}

export function DispositivosPage() {
  const { organizacion } = useSesion()
  const navegar = useNavigate()
  // Filtros en la URL (?estado=&area=&q=): al volver del detalle de un dispositivo la lista queda igual.
  const [params, setParams] = useSearchParams()
  const filtro = FILTROS.some(([id]) => id === params.get('estado')) ? params.get('estado') : 'all'
  const area = params.get('area') ?? ''
  const busqueda = params.get('q') ?? ''
  const cambiarParam = (clave, valor, vacio) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        if (!valor || valor === vacio) n.delete(clave)
        else n.set(clave, valor)
        return n
      },
      { replace: true },
    )
  const setFiltro = (v) => cambiarParam('estado', v, 'all')
  const setArea = (v) => cambiarParam('area', v)
  const setBusqueda = (v) => cambiarParam('q', v)
  const [vista, setVistaEstado] = useState(leerVista)
  const setVista = (v) => {
    setVistaEstado(v)
    try {
      localStorage.setItem(CLAVE_VISTA, v)
    } catch {
      // Sin almacenamiento se recuerda solo en esta visita.
    }
  }
  const { estado, datos, reintentar } = useMonitoreo({ esVacio: (d) => d.dispositivos.length === 0 })

  if (estado === 'error') {
    return (
      <Pantalla titulo="Dispositivos">
        <EstadoError reintentar={reintentar} />
      </Pantalla>
    )
  }
  if (estado === 'vacio') {
    return (
      <Pantalla
        eyebrow="Sin dispositivos"
        titulo="Dispositivos"
        cifras={{ principal: { etiqueta: 'Dispositivos', valor: '0', sub: 'Da de alta el primero con «Agregar dispositivo».' } }}
      >
        <Card className="nc-grow">
          <div className="ui-centro">
            <DeviceTable devices={[]} />
          </div>
        </Card>
      </Pantalla>
    )
  }

  const todos = (datos?.dispositivos ?? []).map((d) => ({ ...d, ...statusDispositivo(d, d.lecturas, datos.umbrales) }))
  const areas = datos?.areas ?? []
  const nombreArea = (n) => areas.find((a) => a.num === n)?.nombre
  const texto = sinAcentos(busqueda.trim())
  const delArea = todos.filter(
    (d) =>
      (!area || d.area === Number(area)) &&
      (!texto || sinAcentos(`${d.nombre} ${d.codigo_mqtt} ${nombreArea(d.area) ?? ''}`).includes(texto)),
  )
  const lista = delArea.filter((d) => filtro === 'all' || d.status === filtro)
  const cuenta = (k) => todos.filter((d) => d.status === k).length
  const activos = todos.filter(enLinea).length

  return (
    <Pantalla
      eyebrow={datos ? `${organizacion} · ${todos.length} dispositivos · ${activos} en línea` : organizacion}
      titulo="Dispositivos"
      cifras={
        datos
          ? {
              principal: { etiqueta: 'Dispositivos', valor: todos.length, unidad: `en ${areas.length} áreas`, sub: organizacion },
              cifras: [
                { etiqueta: 'En línea', valor: activos, sub: 'Enviando lecturas', tono: 'verde' },
                { etiqueta: 'Advertencia', valor: cuenta('warning'), sub: 'Cerca del umbral' },
                { etiqueta: 'Crítico', valor: cuenta('critical'), sub: 'Fuera de rango', tono: 'peligro' },
                { etiqueta: 'Sin conexión', valor: cuenta('offline'), sub: 'Revisar energía o red', tono: 'tenue' },
              ],
            }
          : {
              principal: { etiqueta: 'Dispositivos', valor: '—', tonoValor: 'apagado', sub: '—' },
              cifras: [
                { etiqueta: 'En línea', valor: '—', sub: '—' },
                { etiqueta: 'Advertencia', valor: '—', sub: '—' },
                { etiqueta: 'Crítico', valor: '—', sub: '—' },
                { etiqueta: 'Sin conexión', valor: '—', sub: '—' },
              ],
            }
      }
    >
      <Card className="nc-grow">
        <div className="nc-card__head" style={{ marginBottom: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 className="nc-card__title">Dispositivos</h3>
            <p className="nc-card__sub">
              {lista.length} de {todos.length} · {area ? nombreArea(Number(area)) : 'Todas las áreas'}
            </p>
          </div>
        </div>
        <div className="ui-filtros ui-filtros--dispositivos ui-barra-tabla">
          <div className="ui-filtros__area">
            <Select
              ariaLabel="Área"
              size="sm"
              icon="map-pin"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              options={[{ value: '', label: 'Todas las áreas' }, ...areas.map((a) => ({ value: String(a.num), label: a.nombre }))]}
            />
          </div>
          {/* Filtro por estado: el mismo selector segmentado que Lista / Tarjetas (la pastilla se desliza) */}
          <div className="ui-filtros__chips ui-filtros__estado" aria-label="Estado">
            <Tabs
              size="sm"
              value={filtro}
              onChange={setFiltro}
              items={FILTROS.map(([id, label, icon]) => {
                const total = id === 'all' ? delArea.length : delArea.filter((d) => d.status === id).length
                return {
                  id,
                  icon,
                  label: <span className="ui-filtros__estado-texto">{label}</span>,
                  count: total,
                  ariaLabel: `${label}: ${total}`,
                  title: label,
                }
              })}
            />
          </div>
          <div className="ui-filtros__derecha">
            <Buscador size="sm" valor={busqueda} cambiar={setBusqueda} placeholder="Nombre o código…" ancho={280} />
            <div className="ui-filtros__vista" role="group" aria-label="Vista de dispositivos">
              <Tabs
                className="ui-filtros__vista-tabs"
                items={VISTAS.map((v) => ({
                  ...v,
                  label: <span className="ui-filtros__vista-texto">{v.label}</span>,
                  title: v.label,
                }))}
                value={vista}
                onChange={setVista}
              />
            </div>
          </div>
        </div>
        {estado === 'cargando' ? (
          vista === 'lista' ? (
            <EsqueletoTabla
              etiquetas={['Dispositivo', 'Área', 'Estado', 'Batería', 'Señal', 'Última lectura', 'Muestreo', '']}
              filas={6}
              anchos={['68%', '62%', 76, 48, 52, '58%', '52%', '20%']}
              primera="icono"
              pastillas={[2]}
            />
          ) : (
            <div className="ui-disp-grid">
              {Array.from({ length: 6 }, (_, i) => (
                <TarjetaDispositivoEsqueleto key={i} />
              ))}
            </div>
          )
        ) : lista.length === 0 ? (
          <div className="ui-centro">
            <p className="ui-muted">Ningún dispositivo coincide con los filtros.</p>
          </div>
        ) : vista === 'tarjetas' ? (
          <div className="ui-disp-grid nc-scroll">
            {lista.map((d) => (
              <TarjetaDispositivo
                key={d.num}
                d={d}
                area={nombreArea(d.area)}
                umbrales={datos.umbrales}
                abrir={() => navegar(`/dispositivos/${d.num}`)}
              />
            ))}
          </div>
        ) : (
          <div className="nc-table-wrap nc-scroll">
            <table className="nc-table ui-tabla-tarjetas ui-disp-tabla">
              <thead>
                <tr>
                  <th className="ui-disp-tabla__disp">Dispositivo</th>
                  <th className="ui-disp-tabla__area">Área</th>
                  <th className="ui-disp-tabla__estado">Estado</th>
                  <th className="ui-disp-tabla__bateria">Batería</th>
                  <th className="ui-disp-tabla__senal">Señal</th>
                  <th className="ui-disp-tabla__ultima">Última lectura</th>
                  <th className="ui-disp-tabla__muestreo">Muestreo</th>
                  <th className="ui-disp-tabla__accion" />
                </tr>
              </thead>
              <tbody>
                {lista.map((d) => (
                  <tr key={d.num} style={{ cursor: 'pointer' }} onClick={() => navegar(`/dispositivos/${d.num}`)}>
                    <td className="ui-disp-tabla__disp">
                      <div className="nc-table__device">
                        <IconCircle name="cpu" size="sm" />
                        <div>
                          <strong title={d.nombre}>{d.nombre}</strong>
                          <span title={d.codigo_mqtt}>{d.codigo_mqtt}</span>
                        </div>
                      </div>
                    </td>
                    <td className="ui-disp-tabla__area" title={nombreArea(d.area)}>{nombreArea(d.area)}</td>
                    <td className="ui-disp-tabla__estado">
                      <StatusBadge status={d.status} label={d.label} />
                    </td>
                    <td className="ui-disp-tabla__bateria">
                      <Battery level={d.nivel_bateria} />
                    </td>
                    <td className="ui-disp-tabla__senal">
                      <SignalBars level={senal(d)} />
                    </td>
                    <td className="ui-disp-tabla__ultima">{haceCuanto(d.ultima_conexion)}</td>
                    <td className="ui-num ui-disp-tabla__muestreo">Cada {d.intervalo_muestreo_seg} s</td>
                    <td className="ui-disp-tabla__accion" style={{ textAlign: 'right' }}>
                      <IconButton icon="chevron-right" label="Ver detalle" variant="ghost" size="sm" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Pantalla>
  )
}
