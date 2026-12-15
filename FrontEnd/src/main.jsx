import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { unstable_HistoryRouter as HistoryRouter } from 'react-router-dom'
import App from './App.jsx'
import { AvisoMantenimiento } from './components/AvisoMantenimiento'
import { ProveedorConfirmacion } from './components/Confirmar'
import { SesionProvider } from './context/SesionContext'
import { crearHistorial } from './navegacion/historial'
import { latir } from './utils/mantenimiento'
import { servidorResponde } from './utils/recarga'
import './design-system/estilos/index.css'
import './styles/fluido.css'
import './styles/global.css'
import './styles/analitica.css'
import './styles/movil.css'
import './styles/menu-lateral.css'
import './styles/controles.css'
import './styles/bordes.css'
import './styles/acceso.css'

// Vite avisa aquí cuando un trozo diferido ya no existe (deploy: `rsync --delete`). Se recarga
// una sola vez para pedir el index nuevo; si el trozo sigue faltando, el error boundary de la ruta
// muestra el aviso en lugar de entrar en un bucle de recargas.
const CLAVE_PRELOAD = 'nucleo.recarga-preload'
const ESPERA_PRELOAD_MS = 15000
let comprobandoPreload = false

const preloadReciente = () => {
  try {
    return Date.now() - (Number(sessionStorage.getItem(CLAVE_PRELOAD)) || 0) < ESPERA_PRELOAD_MS
  } catch {
    return true
  }
}

window.addEventListener('vite:preloadError', () => {
  // En mantenimiento los trozos también contestan 503: si es eso, sale la alerta.
  latir()
  if (comprobandoPreload || preloadReciente()) return
  comprobandoPreload = true
  servidorResponde()
    .then((responde) => {
      if (!responde || preloadReciente()) return
      try {
        sessionStorage.setItem(CLAVE_PRELOAD, String(Date.now()))
      } catch {
        return
      }
      window.location.reload()
    })
    .finally(() => {
      comprobandoPreload = false
    })
})

// PWA: el service worker guarda el armazón (index y assets) para abrir la web sin red. Solo en
// producción: en desarrollo Vite sirve módulos sin hash y el service worker estorbaría.
// Se registra dos segundos después de cargar para que la instalación (que descarga el armazón)
// no compita con las primeras consultas del Panel. `updateViaCache: 'none'` pide el script nuevo
// en cada visita (Caddy además lo manda no-cache).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    setTimeout(() => {
      navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {})
    }, 2000)
  })
}

// nicoai.bynucleo.com (o nicoai.localhost en desarrollo) abre la consola de Nico AI y
// admin.bynucleo.com (admin.localhost) la consola de administración: la misma web con otro marco,
// solo para el superusuario. Cada una se descarga aparte, así que no pesa en la web normal.
const HOST = window.location.hostname
const CONSOLAS = {
  'nicoai.': { titulo: 'Nico AI', App: lazy(() => import('./consola/ConsolaApp.jsx')) },
  'admin.': { titulo: 'Núcleo Admin', App: lazy(() => import('./admin/AdminApp.jsx')) },
}
const consola = Object.entries(CONSOLAS).find(([prefijo]) => HOST.startsWith(prefijo))?.[1]
if (consola) document.title = consola.titulo
// La web principal marca la raíz: los controles de barra (styles/controles.css) y los bordes
// (styles/bordes.css) solo aplican aquí; las consolas conservan su aspecto.
else document.documentElement.dataset.sitio = 'principal'

// Al abrir directo el Panel, su trozo se pide ya (antes esperaba a que el marco terminara de pintar:
// ~270 ms con CPU lenta). Si falla, la ruta lo vuelve a intentar con su propio manejo de errores.
if (!consola && window.location.pathname === '/panel') import('./features/panel/PanelPage').catch(() => {})

// La barra de direcciones muestra solo el módulo; la ruta completa vive en el historial.
const historial = crearHistorial()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HistoryRouter history={historial}>
      <SesionProvider>
        <ProveedorConfirmacion>
          {consola ? (
            <Suspense fallback={null}>
              <consola.App />
            </Suspense>
          ) : (
            <App />
          )}
        </ProveedorConfirmacion>
        <AvisoMantenimiento />
      </SesionProvider>
    </HistoryRouter>
  </StrictMode>,
)
