import { Button } from '../design-system/componentes/index.js'
import { formatDateTime } from '../utils/formatDate'

const statusContent = {
  checking: {
    title: 'Comprobando el servicio…',
    description: 'Estamos consultando el estado de Núcleo.',
  },
  online: {
    title: 'Servicio disponible',
    description: 'Núcleo responde con normalidad.',
  },
  offline: {
    title: 'Servicio no disponible',
    description: 'No pudimos conectar con Núcleo. Inténtalo de nuevo en unos minutos.',
  },
}

export function HealthStatusCard({ status, data, onRefresh }) {
  const content = statusContent[status] ?? statusContent.checking
  const isChecking = status === 'checking'

  return (
    <section className={`status-card status-card--${status}`} aria-live="polite">
      <div className="status-card__heading">
        <span className="status-card__indicator" aria-hidden="true" />
        <div>
          <p className="eyebrow">Servicio</p>
          <h2>{content.title}</h2>
        </div>
      </div>

      <p className="status-card__description">{content.description}</p>

      {data && (
        <dl className="estado__detalles">
          <div className="estado__fila">
            <dt className="estado__etiqueta">Servicio</dt>
            <dd className="estado__valor">{data.service}</dd>
          </div>
          <div className="estado__fila">
            <dt className="estado__etiqueta">Versión</dt>
            <dd className="estado__valor">{data.version}</dd>
          </div>
          <div className="estado__fila">
            <dt className="estado__etiqueta">Última respuesta</dt>
            <dd className="estado__valor">{formatDateTime(data.timestamp)}</dd>
          </div>
        </dl>
      )}

      <Button variant="secondary" icon="refresh-cw" disabled={isChecking} onClick={onRefresh}>
        {isChecking ? 'Reintentando…' : 'Reintentar'}
      </Button>
    </section>
  )
}
