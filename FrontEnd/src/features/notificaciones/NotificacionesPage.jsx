import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, EmptyState, IconCircle, Skeleton, Toggle } from '../../design-system/componentes/index.js'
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

const grupo = (iso) => (esHoy(iso) ? 'Hoy' : esAyer(iso) ? 'Ayer' : fechaCorta(iso))

// Bandeja de la campana: las alertas de medición (GET /notificaciones/ unidas a su alerta) y los
// avisos de dispositivos, usuarios, reportes y Nico AI (GET /avisos/), filtrables por tipo.
// Los avisos llegan por páginas de 50: «Cargar más» trae la siguiente; las cifras por tipo y por
// día cuentan lo cargado, y «sin leer» y «Todas», el total de la API.
export function NotificacionesPage() {
  const { notificaciones, noLeidas, total, hayMas, cargandoMas, cargarMas, marcarLeidas, cargado } = useAvisos()
  const navegar = useNavigate()
  const [tipo, setTipo] = useState('todas')
  const [soloSinLeer, setSoloSinLeer] = useState(false)

  const delTipo = notificaciones.filter((n) => tipo === 'todas' || n.tipo === tipo)
  const visibles = soloSinLeer ? delTipo.filter((n) => !n.leida) : delTipo
  const pestanas = [
    { id: 'todas', label: 'Todas', count: total ?? notificaciones.length },
    // Solo los tipos que esta cuenta recibió (y la pestaña elegida, para no perderla al vaciarse).
    ...Object.entries(TIPOS_NOTIFICACION)
      .map(([id, t]) => ({
        id,
        label: t.etiqueta,
        count: notificaciones.filter((n) => n.tipo === id).length,
      }))
      .filter((p) => p.count > 0 || p.id === tipo),
  ]
  const sinLeerTipo = delTipo.filter((n) => !n.leida).map((n) => n.num)
  const grupos = []
  for (const n of visibles) {
    const g = grupo(n.fecha)
    if (!grupos.length || grupos.at(-1).etiqueta !== g) grupos.push({ etiqueta: g, items: [] })
    grupos.at(-1).items.push(n)
  }
  const ultima = notificaciones.find((n) => !n.leida)
  const cuenta = (f) => notificaciones.filter(f).length
  // El vacío de la bandeja no es el de Alertas: aquí puede haber avisos y notificaciones ya leídas.
  const vacio = soloSinLeer
    ? { titulo: 'No tienes notificaciones sin leer', mensaje: 'Estás al día. Las nuevas aparecerán aquí.' }
    : tipo !== 'todas'
      ? { titulo: 'No hay notificaciones de este tipo', mensaje: 'Prueba con otra pestaña.' }
      : { titulo: 'No hay notificaciones', mensaje: 'Aquí verás las alertas y los avisos de tu organización.' }

  return (
    <Pantalla
      eyebrow="Alertas, dispositivos, usuarios, reportes y Nico AI"
      titulo="Notificaciones"
      cifras={{
        cargando: !cargado,
        principal: {
          etiqueta: 'Notificaciones',
          valor: noLeidas,
          unidad: 'sin leer',
          tonoValor: 'verde',
          tonoUnidad: 'claro',
          sub: ultima ? `La más reciente a las ${hora(ultima.fecha)}` : 'Estás al día',
        },
        cifras: [
          { etiqueta: 'Hoy', valor: cuenta((n) => esHoy(n.fecha)) },
          { etiqueta: 'Ayer', valor: cuenta((n) => esAyer(n.fecha)) },
          { etiqueta: 'Críticas', valor: cuenta((n) => n.nivel === 'PELIGRO'), tono: 'peligro' },
          { etiqueta: 'Advertencias', valor: cuenta((n) => n.nivel === 'ADVERTENCIA'), tono: 'verde' },
        ],
      }}
    >
      <Card className="nc-grow">
        <div className="ui-notif__barra">
          <PestanasAdaptables items={pestanas} value={tipo} onChange={setTipo} />
          <div className="ui-notif__acciones">
            <Toggle label="Solo sin leer" checked={soloSinLeer} onChange={setSoloSinLeer} />
            <Button
              variant="ghost"
              size="sm"
              icon="circle-check"
              disabled={tipo === 'todas' ? !noLeidas : !sinLeerTipo.length}
              onClick={() => marcarLeidas(tipo === 'todas' ? undefined : sinLeerTipo)}
            >
              Marcar todo como leído
            </Button>
          </div>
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
