import { useSesion } from '../../context/SesionContext'
import { useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Battery, Card, DeviceTable, Icon, IconButton, IconCircle, SignalBars, Skeleton, StatusBadge, Tabs,
} from '../../design-system/componentes/index.js'
import { BarraSeleccion, CasillaSeleccion } from '../../components/BarraSeleccion'
import { Buscador } from '../../components/Buscador'
import { aviso, confirmar } from '../../components/confirmacion'
import { Select } from '../../components/Desplegable'
import { EsqueletoTabla } from '../../components/Esqueleto'
import { EstadoError } from '../../components/EstadoError'
import { MenuAcciones } from '../../components/MenuAcciones'
import { PestanasAdaptables } from '../../components/PestanasAdaptables'
import { Pantalla } from '../../components/Pantalla'
import {
  cambiarEstadoDispositivo, darDeBajaDispositivo, useAreasCat, useDispositivosCat, useUmbralesCat,
} from '../../hooks/useCatalogos'
import { useSeleccion } from '../../hooks/useSeleccion'
import { enLinea, nivelLectura, pagina, statusDispositivo, VARIABLE } from '../../utils/convertir'
import { haceCuanto } from '../../utils/formato'
import { conLecturas, useUltimasLecturas } from '../panel/ultimasLecturas'
import { AsignarEncargados, MoverDeArea } from './ModalesLote'
import './dispositivosAdmin.css'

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
  ['all', 'Todos'],
  ['normal', 'Normal'],
  ['warning', 'Advertencia'],
  ['critical', 'Crítico'],
  ['offline', 'Sin conexión'],
]
const ESTADOS_ATENCION = new Set(['warning', 'critical', 'offline'])
// El contrato no trae la intensidad de la señal: se estima con la última conexión.
const senal = (d) => (!enLinea(d) ? 0 : (d.nivel_bateria ?? 100) > 60 ? 4 : 3)

// Firmware del equipo contra el publicado para la actualización remota (solo lo ve el ADMIN).
function firmwareDe(d) {
  if (!d.version_firmware) return { texto: 'Sin informar', tono: 'neutro' }
  const publicada = d.version_firmware_publicada
  if (publicada && publicada !== d.version_firmware) {
    return { version: `v${d.version_firmware}`, texto: `Actualizar a v${publicada}`, tono: 'aviso' }
  }
  return { version: `v${d.version_firmware}`, texto: 'Al día', tono: 'ok' }
}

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

function Firmware({ d }) {
  const f = firmwareDe(d)
  if (f.tono === 'neutro') return <span className="ui-muted">{f.texto}</span>
  return (
    <div className="ui-titulo-fila" title={`Firmware ${f.version} · ${f.texto}`}>
      <strong>{f.version}</strong>
      <span className={`ui-disp-firmware is-${f.tono}`}>{f.texto}</span>
    </div>
  )
}

export function DispositivosPage() {
  const { organizacion, rol } = useSesion()
  const esAdmin = rol === 'ADMIN'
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
  // Catálogos compartidos y últimas lecturas en vivo: todos en paralelo al abrir la pantalla.
  const dispCat = useDispositivosCat()
  const areasCat = useAreasCat()
  const umbCat = useUmbralesCat()
  const ult = useUltimasLecturas()
  const datosListos = Boolean(dispCat.datos && areasCat.datos && umbCat.datos && ult.datos)
  const datos = datosListos
    ? {
        dispositivos: conLecturas(pagina(dispCat.datos), ult.datos),
        umbrales: pagina(umbCat.datos),
        areas: pagina(areasCat.datos),
      }
    : null
  const fuentes = [dispCat, areasCat, umbCat, ult]
  const conError = fuentes.filter((f) => f.estado === 'error')
  const estado = conError.length
    ? 'error'
    : datosListos
      ? datos.dispositivos.length === 0
        ? 'vacio'
        : 'listo'
      : 'cargando'
  const reintentar = () => conError.forEach((f) => f.reintentar())

  // Acciones del administrador sobre un equipo de su organización (la consola ofrece las mismas a
  // plataforma; la OTA masiva y quitarle o darle la actualización remota son de plataforma).
  const cambiarEstado = async (d, estadoNuevo, { titulo, mensaje, confirmarTexto, peligro, listo }) => {
    const ok = await confirmar({ titulo, mensaje, confirmar: confirmarTexto, peligro })
    if (!ok) return
    try {
      // Los helpers de useCatalogos invalidan el catálogo de dispositivos (y áreas si es baja),
      // así que las pantallas que los usan se refrescan solas sin volver a pedir todo.
      if (estadoNuevo === 'BAJA') await darDeBajaDispositivo(d.num)
      else await cambiarEstadoDispositivo(d.num, estadoNuevo)
      aviso(listo)
    } catch {
      aviso(`No se pudo cambiar el estado de ${d.nombre}. Intenta de nuevo.`, { tipo: 'error' })
    }
  }
  const acciones = (d) => {
    const fuera = d.estado_dispositivo === 'MANT' || d.estado_dispositivo === 'BAJA'
    return [
      { label: 'Ver detalle', icon: 'chevron-right', onClick: () => navegar(`/dispositivos/${d.num}`) },
      !fuera && {
        label: 'Poner en mantenimiento',
        icon: 'wrench',
        nota: 'Deja de generar alertas',
        onClick: () =>
          cambiarEstado(d, 'MANT', {
            titulo: 'Poner en mantenimiento',
            mensaje: `${d.nombre} deja de generar alertas y de contar como sin conexión hasta que lo reactives.`,
            confirmarTexto: 'Poner en mantenimiento',
            listo: `${d.nombre} está en mantenimiento.`,
          }),
      },
      fuera && {
        label: 'Reactivar',
        icon: 'power',
        nota: 'Vuelve a monitorearse con su última conexión',
        onClick: () =>
          cambiarEstado(d, 'SINCONEX', {
            titulo: 'Reactivar dispositivo',
            mensaje: `${d.nombre} vuelve a monitorearse; queda sin conexión hasta su siguiente lectura.`,
            confirmarTexto: 'Reactivar',
            listo: `${d.nombre} reactivado.`,
          }),
      },
      { label: 'Cargar firmware', icon: 'usb', nota: 'Graba una placa por USB', onClick: () => navegar('/firmware') },
      d.estado_dispositivo !== 'BAJA' && {
        label: 'Dar de baja',
        icon: 'trash-2',
        peligro: true,
        onClick: () =>
          cambiarEstado(d, 'BAJA', {
            titulo: 'Dar de baja el dispositivo',
            mensaje: `${d.nombre} (${d.codigo_mqtt}) deja de monitorearse y sus lecturas nuevas se ignoran. Su historial se conserva y puedes reactivarlo después.`,
            confirmarTexto: 'Dar de baja',
            peligro: true,
            listo: `${d.nombre} quedó dado de baja.`,
          }),
      },
    ]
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

  // Selección de varios núcleos (solo ADMIN, en la lista): la barra de acciones cubre la fila de búsqueda.
  const enLista = esAdmin && vista === 'lista'
  const seleccion = useSeleccion(enLista ? lista : [], `${filtro}|${area}|${texto}|${vista}`)
  const casillaTodos = useRef(null)
  const [lote, setLote] = useState(null)
  const quitarSeleccion = () => {
    seleccion.quitar()
    casillaTodos.current?.focus()
  }
  const accionesLote = [
    { id: 'mover', label: 'Mover de área', icon: 'map-pin', onClick: () => setLote({ tipo: 'mover', dispositivos: seleccion.elegidos }) },
    { id: 'encargados', label: 'Asignar encargados', icon: 'users', onClick: () => setLote({ tipo: 'encargados', dispositivos: seleccion.elegidos }) },
  ]
  const terminarLote = () => {
    setLote(null)
    seleccion.quitar()
  }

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

  return (
    <Pantalla
      eyebrow={datos ? `${organizacion} · ${todos.length} dispositivos · ${activos} en línea` : organizacion}
      titulo="Dispositivos"
      cifras={
        datos
          ? {
              principal: { etiqueta: 'Dispositivos', valor: todos.length, unidad: `en ${areas.length} ${areas.length === 1 ? 'área' : 'áreas'}`, sub: organizacion },
              cifras: [
                { etiqueta: 'En línea', valor: activos, sub: 'Enviando lecturas', tono: 'verde' },
                { etiqueta: 'Advertencia', valor: cuenta('warning'), sub: 'Cerca del umbral' },
                { etiqueta: 'Crítico', valor: cuenta('critical'), sub: 'Fuera de rango', tono: 'peligro' },
                { etiqueta: 'Sin conexión', valor: cuenta('offline'), sub: 'Revisar energía o red', tono: 'tenue' },
              ],
            }
          : {
              cargando: true,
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
          {/* Filtro por estado (pestañas de filtro: sin ícono; si no caben, desplegable). Los estados que
              piden revisión resaltan su contador cuando hay alguno. */}
          <PestanasAdaptables
            className="ui-filtros__estado"
            ariaLabel="Estado"
            value={filtro}
            onChange={setFiltro}
            items={FILTROS.map(([id, label]) => {
              const total = id === 'all' ? delArea.length : delArea.filter((d) => d.status === id).length
              return { id, label, count: total, atencion: ESTADOS_ATENCION.has(id) && total > 0 }
            })}
          />
          <BarraSeleccion
            className="ui-filtros__derecha"
            seleccion={seleccion}
            acciones={accionesLote}
            alQuitar={quitarSeleccion}
          >
            <Buscador size="sm" valor={busqueda} cambiar={setBusqueda} placeholder="Nombre o código…" ancho={280} />
            <div className="ui-filtros__vista" role="group" aria-label="Vista de dispositivos">
              <Tabs
                size="sm"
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
          </BarraSeleccion>
        </div>
        {estado === 'cargando' ? (
          vista === 'lista' ? (
            <EsqueletoTabla
              etiquetas={['Dispositivo', 'Área', 'Estado', 'Batería', 'Señal', 'Última lectura', 'Muestreo', '']}
              filas={6}
              anchos={['68%', '62%', 76, 48, 52, '58%', '52%', '20%']}
              primera="icono"
              casilla={esAdmin ? 'primera' : undefined}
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
                  <th className="ui-disp-tabla__disp">
                    {esAdmin ? (
                      <span className="ui-casilla-titulo">
                        <CasillaSeleccion
                          ref={casillaTodos}
                          marcada={seleccion.todos}
                          parcial={seleccion.parcial}
                          alCambiar={seleccion.alternarTodos}
                          etiqueta={`Elegir los ${lista.length} dispositivos de la lista`}
                        />
                        Dispositivo
                      </span>
                    ) : (
                      'Dispositivo'
                    )}
                  </th>
                  <th className="ui-disp-tabla__area">Área</th>
                  <th className="ui-disp-tabla__estado">Estado</th>
                  <th className="ui-disp-tabla__bateria">Batería</th>
                  <th className="ui-disp-tabla__senal">Señal</th>
                  <th className="ui-disp-tabla__ultima">Última lectura</th>
                  <th className="ui-disp-tabla__muestreo">Muestreo</th>
                  {esAdmin && <th className="ui-disp-tabla__firmware">Firmware</th>}
                  <th className="ui-disp-tabla__accion" />
                </tr>
              </thead>
              <tbody>
                {lista.map((d) => (
                  <tr
                    key={d.num}
                    className={seleccion.tiene(d.num) ? 'is-selected' : undefined}
                    style={{ cursor: 'pointer' }}
                    onClick={() => navegar(`/dispositivos/${d.num}`)}
                  >
                    <td className="ui-disp-tabla__disp">
                      <div className="nc-table__device">
                        {esAdmin ? (
                          <CasillaSeleccion
                            marcada={seleccion.tiene(d.num)}
                            alCambiar={() => seleccion.alternar(d.num)}
                            etiqueta={`Elegir ${d.nombre}`}
                          />
                        ) : (
                          <IconCircle name="cpu" size="sm" />
                        )}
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
                    {esAdmin && (
                      <td className="ui-disp-tabla__firmware">
                        <Firmware d={d} />
                      </td>
                    )}
                    <td className="ui-disp-tabla__accion" style={{ textAlign: 'right' }}>
                      {esAdmin ? (
                        <MenuAcciones label={`Opciones de ${d.nombre}`} items={acciones(d)} />
                      ) : (
                        <IconButton icon="chevron-right" label="Ver detalle" variant="ghost" size="sm" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {lote?.tipo === 'mover' && (
        <MoverDeArea dispositivos={lote.dispositivos} areas={areas} cerrar={() => setLote(null)} terminado={terminarLote} />
      )}
      {lote?.tipo === 'encargados' && (
        <AsignarEncargados dispositivos={lote.dispositivos} areas={areas} cerrar={() => setLote(null)} terminado={terminarLote} />
      )}
    </Pantalla>
  )
}
