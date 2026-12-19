import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, EmptyState, IconCircle, Skeleton } from '../../design-system/componentes/index.js'
import { Pantalla } from '../../components/Pantalla'
import { PestanasAdaptables } from '../../components/PestanasAdaptables'
import { useAvisos } from '../../context/AvisosContext'
import { TIPOS_NOTIFICACION } from '../../utils/convertir'
import { esAyer, esHoy, fechaCorta, hora } from '../../utils/formato'
import './notificaciones.css'

// Mientras llega la primera página: renglones con la silueta de un aviso (círculo, título y detalle).
function EsqueletoNotificaciones() {
  return (
    <div aria-busy="true" aria-label="Cargando notificaciones">
      <Skeleton width={56} height={10} className="ui-notif__grupo" />
      {[70, 54, 62, 48, 66, 58, 50].map((ancho, i) => (
        <div key={i} className="ui-item">
          <Skeleton variant="circle" width={36} height={36} />
          <div className="ui-titulo-fila ui-notif__texto" style={{ gap: 6 }}>
            <Skeleton width={`${ancho}%`} height={12} />
            <Skeleton width={`${ancho - 18}%`} height={10} />
          </div>
          <Skeleton width={40} height={10} />
        </div>
      ))}
    </div>
  )
}

const SIN_LEER = 'sin-leer'
const grupo = (iso) => (esHoy(iso) ? 'Hoy' : esAyer(iso) ? 'Ayer' : fechaCorta(iso))

// Bandeja de la campana: las alertas de medición (GET /notificaciones/ unidas a su alerta) y los
// avisos de dispositivos, usuarios, reportes y Nico AI (GET /avisos/), filtrables por tipo o por leer.
// Los avisos llegan por páginas de 50: «Cargar más» trae la siguiente; las cuentas por tipo son de
// lo cargado, y las de «Sin leer» y «Todas», el total de la API.
export function NotificacionesPage() {
  const { notificaciones, noLeidas, total, hayMas, cargandoMas, cargarMas, marcarLeidas, cargado } = useAvisos()
  const navegar = useNavigate()
  const [tipo, setTipo] = useState('todas')

  // «Todas» y «Sin leer» abarcan todos los tipos; las demás pestañas, uno.
  const general = tipo === 'todas' || tipo === SIN_LEER
  const visibles = notificaciones.filter((n) => (tipo === SIN_LEER ? !n.leida : general || n.tipo === tipo))
  const pestanas = [
    { id: 'todas', label: 'Todas', count: cargado ? (total ?? notificaciones.length) : undefined },
    { id: SIN_LEER, label: 'Sin leer', count: cargado ? noLeidas : undefined, atencion: noLeidas > 0 },
    // Solo los tipos que esta cuenta recibió (y la pestaña elegida, para no perderla al vaciarse).
    ...Object.entries(TIPOS_NOTIFICACION)
      .map(([id, t]) => ({
        id,
        label: t.etiqueta,
        count: notificaciones.filter((n) => n.tipo === id).length,
      }))
      .filter((p) => p.count > 0 || p.id === tipo),
  ]
  const sinLeerTipo = visibles.filter((n) => !n.leida).map((n) => n.num)
  const grupos = []
  for (const n of visibles) {
    const g = grupo(n.fecha)
    if (!grupos.length || grupos.at(-1).etiqueta !== g) grupos.push({ etiqueta: g, items: [] })
    grupos.at(-1).items.push(n)
  }
  const ultima = notificaciones.find((n) => !n.leida)
  const resumen = !cargado
    ? ''
    : noLeidas
      ? [`${noLeidas} sin leer`, ultima && `la más reciente ${esHoy(ultima.fecha) ? 'a las' : `el ${fechaCorta(ultima.fecha)},`} ${hora(ultima.fecha)}`]
          .filter(Boolean)
          .join(' · ')
      : 'Estás al día'
  // El vacío de la bandeja no es el de Alertas: aquí puede haber avisos y notificaciones ya leídas.
  const vacio = tipo === SIN_LEER
    ? noLeidas > 0
      ? { titulo: 'Las que te faltan por leer son más antiguas', mensaje: 'Usa «Cargar más» para verlas.' }
      : { titulo: 'No tienes notificaciones sin leer', mensaje: 'Estás al día. Las nuevas aparecerán aquí.' }
    : tipo !== 'todas'
      ? { titulo: 'No hay notificaciones de este tipo', mensaje: 'Prueba con otra pestaña.' }
      : { titulo: 'No hay notificaciones', mensaje: 'Aquí verás las alertas y los avisos de tu organización.' }

  return (
    <Pantalla eyebrow={resumen} titulo="Notificaciones">
      <Card className="nc-grow">
        <div className="ui-notif__barra">
          <PestanasAdaptables items={pestanas} value={tipo} onChange={setTipo} />
          <Button
            variant="ghost"
            size="sm"
            icon="circle-check"
            className="ui-notif__marcar"
            aria-label="Marcar todo como leído"
            title="Marcar todo como leído"
            disabled={general ? !noLeidas : !sinLeerTipo.length}
            onClick={() => marcarLeidas(general ? undefined : sinLeerTipo)}
          >
            <span>
              Marcar todo<span className="ui-notif__marcar-resto"> como leído</span>
            </span>
          </Button>
        </div>
        <div className="nc-scroll">
          {!cargado && <EsqueletoNotificaciones />}
          {cargado && grupos.length === 0 && <EmptyState icon="bell-off" title={vacio.titulo} message={vacio.mensaje} compact />}
          {grupos.map((g) => (
            <div key={g.etiqueta}>
              <span className="ui-eyebrow ui-notif__grupo">
                {g.etiqueta}
              </span>
              {g.items.map((n) => (
                <button
                  key={n.num}
                  type="button"
                  className={`ui-item ui-item--boton${n.leida ? '' : ' is-unread'}`}
                  onClick={() => {
                    marcarLeidas([n.num])
                    navegar(n.ruta)
                  }}
                >
                  <IconCircle name={n.icon} tone={n.tone} size="md" />
                  <div className="ui-titulo-fila ui-notif__texto">
                    <strong>{n.titulo}</strong>
                    <span>{n.meta}</span>
                  </div>
                  <span className="ui-hora">{hora(n.fecha)}</span>
                  <span className="ui-punto" />
                </button>
              ))}
            </div>
          ))}
          {hayMas && (
            <div className="ui-cargar-mas">
              <Button variant="secondary" size="sm" icon="chevron-down" disabled={cargandoMas} onClick={cargarMas}>
                {cargandoMas ? 'Cargando…' : 'Cargar más'}
              </Button>
            </div>
          )}
        </div>
      </Card>
    </Pantalla>
  )
}
