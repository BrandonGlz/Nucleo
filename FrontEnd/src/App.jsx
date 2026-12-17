import { Component, Suspense, lazy, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useSesion } from './context/SesionContext'
import { acceso, inicioDe, modulos, puedeVer, recuperar, solicitarAcceso } from './features'
import { MainLayout } from './layouts/MainLayout'
import { HomePage } from './pages/HomePage'
import { Button, Card, EmptyState } from './design-system/componentes/index.js'
import { recargarSiHayRed } from './utils/recarga'

// Sin sesión, cualquier ruta del marco lleva a /acceso; un rol sin permiso vuelve a su inicio.
// Con la verificación en dos pasos pendiente (la exige el rol) o una contraseña temporal por cambiar,
// solo se puede abrir el perfil.
function Protegida({ modulo, children }) {
  const { usuario, rol, segundoFactorPendiente } = useSesion()
  const location = useLocation()
  if (!usuario) return <Navigate to="/acceso" replace state={{ desde: `${location.pathname}${location.search}` }} />
  const pendiente = segundoFactorPendiente || usuario.debe_cambiar_password
  if (pendiente && modulo && modulo.ruta !== '/perfil') return <Navigate to="/perfil" replace />
  if (modulo && !puedeVer(modulo, rol, usuario)) return <Navigate to={inicioDe(rol)} replace />
  return children
}

// Un trozo diferido puede faltar (sin conexión o porque un deploy borró los archivos viejos).
// Sin este límite, React desmonta el árbol y la página queda en blanco. «Reintentar» crea un lazy
// nuevo (React.lazy memoriza el fallo); «Recargar» vuelve a pedir el documento completo.
class ErrorRuta extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  reintentar = () => {
    if (this.props.alReintentar) this.props.alReintentar()
    else this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert">
        <Card className="nc-grow">
          <div className="ui-centro">
            <EmptyState
              icon="wifi-off"
              title="No pudimos cargar la pantalla"
              message="Puede que Núcleo se haya actualizado o que no tengas conexión. Reintenta; si sigue igual, recarga la página."
              action={
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <Button icon="rotate-ccw" onClick={this.reintentar}>
                    Reintentar
                  </Button>
                  <Button variant="secondary" icon="refresh-cw" onClick={recargarSiHayRed}>
                    Recargar
                  </Button>
                </div>
              }
            />
          </div>
        </Card>
      </div>
    )
  }
}

// Envuelve cada ruta diferida. `cargar` viene de `features/index.js` y permite pedir el módulo otra
// vez al reintentar; si la ruta no lo expone (envoltorios de URL), se recarga la página.
// `sinSuspense`: los módulos usan el Suspense estable de MainLayout (al navegar se queda el módulo
// anterior mientras baja el trozo, en vez de un blanco; al recargar se ve un esqueleto de módulo).
function RutaDiferida({ pagina, cargar, sinSuspense = false, fallback = <div className="ui-cargando-seccion" aria-busy="true" /> }) {
  const [intento, setIntento] = useState(0)
  const [Pagina, setPagina] = useState(() => pagina)
  const reintentar = () => {
    if (!cargar) {
      recargarSiHayRed()
      return
    }
    setPagina(() => lazy(cargar))
    setIntento((n) => n + 1)
  }
  return (
    <ErrorRuta key={intento} alReintentar={reintentar}>
      {sinSuspense ? (
        <Pagina />
      ) : (
        <Suspense fallback={fallback}>
          <Pagina />
        </Suspense>
      )}
    </ErrorRuta>
  )
}

function App() {
  const { usuario, rol } = useSesion()
  return (
    <Routes>
      <Route path="/" element={<Navigate to={usuario ? inicioDe(rol) : '/acceso'} replace />} />
      {/* Quien ya tiene sesión sale de /acceso por su cuenta (AccesoPage): al iniciarla ahí, el formulario
          termina su salida antes de navegar. */}
      <Route path={acceso.ruta} element={<acceso.Pagina />} />
      <Route path="/estado" element={<HomePage />} />
      {/* Recuperar la contraseña: pedir el enlace (/recuperar) y usarlo (/restablecer/<uid>.<token>;
          la barra muestra solo /restablecer) */}
      {['/recuperar', '/restablecer', '/restablecer/:codigo'].map((ruta) => (
        <Route
          key={ruta}
          path={ruta}
          element={<RutaDiferida pagina={recuperar.Pagina} cargar={recuperar.Pagina?.cargar} />}
        />
      ))}
      <Route
        path={solicitarAcceso.ruta}
        element={
          usuario ? (
            <Navigate to={inicioDe(rol)} replace />
          ) : (
            <RutaDiferida pagina={solicitarAcceso.Pagina} cargar={solicitarAcceso.Pagina?.cargar} />
          )
        }
      />
      <Route
        element={
          <Protegida>
            <MainLayout />
          </Protegida>
        }
      >
        {modulos.map((m) => (
          <Route
            key={m.ruta}
            path={m.ruta}
            element={
              <Protegida modulo={m}>
                <RutaDiferida key={m.ruta} pagina={m.Pagina} cargar={m.Pagina?.cargar} sinSuspense />
              </Protegida>
            }
          />
        ))}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
