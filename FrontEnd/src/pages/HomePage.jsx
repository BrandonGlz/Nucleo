import { Link } from 'react-router-dom'
import { Logo } from '../design-system/componentes/index.js'
import { HealthStatusCard } from '../components/HealthStatusCard'
import { useSesion } from '../context/SesionContext'
import { inicioDe } from '../features'
import { useHealthCheck } from '../hooks/useHealthCheck'
import './estado.css'

// Página pública de estado: solo la tarjeta de salud del servicio, con textos de producto.
// La web no muestra rutas internas ni pasos de desarrollo en una pantalla que ve el cliente.
export function HomePage() {
  const { status, data, refresh } = useHealthCheck()
  const { usuario, rol } = useSesion()
  const destino = usuario ? inicioDe(rol) : '/acceso'
  const texto = usuario ? (rol === 'ADMINPLAT' ? 'Ir a Organizaciones' : 'Ir al panel') : 'Ir al acceso'

  return (
    <main className="home">
      <div className="home__intro">
        <Logo size={40} />
        <p className="eyebrow">Plataforma</p>
        <h1>Estado de la API</h1>
        <p className="home__lead">
          Comprueba si el servicio de Núcleo responde. Si no está disponible, vuelve a intentarlo en unos minutos.
        </p>
      </div>

      <div className="home__grid estado__grid">
        <HealthStatusCard status={status} data={data} onRefresh={refresh} />
      </div>

      <div className="estado__volver">
        <Link to={destino} className="nc-btn nc-btn--md nc-btn--secondary estado__enlace">
          {texto}
        </Link>
      </div>
    </main>
  )
}
