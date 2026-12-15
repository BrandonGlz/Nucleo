import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Avatar, Button, Icon, Input, Logo } from '../../design-system/componentes/index.js'
import { NicoAsoma } from './NicoAsoma'
import { useSesion } from '../../context/SesionContext'
import { useCierre } from '../../hooks/useSalida'
import { inicioDe } from '../index'
import { cuentasDemo, PASSWORD_DEMO } from '../../services/auth'
import { USAR_MOCKS } from '../../services/config'
import { nombreCompleto, ROL } from '../../utils/convertir'

const ORDEN_ROL = ['ADMIN', 'SUPER', 'ANALISTA', 'OPER']
// Subdominio que entrega el APK más reciente (lo publica deploy/compilar_apk.sh)
const DESCARGA_APP = 'https://app.bynucleo.com'
// Aviso de privacidad y soporte viven en la landing pública
const INFO = 'https://info.bynucleo.com'
const ANIO = new Date().getFullYear()
const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// En modo simulado: una tarjeta por cuenta para entrar con un clic y revisar cada rol.
function CuentasDemo({ entrar, enviando }) {
  const cuentas = cuentasDemo().sort((a, b) => ORDEN_ROL.indexOf(a.rol) - ORDEN_ROL.indexOf(b.rol))
  if (!cuentas.length) return null
  return (
    <div className="acceso__demo">
      <span className="ui-eyebrow">
        Cuentas de prueba · {USAR_MOCKS ? 'cualquier contraseña' : `contraseña ${PASSWORD_DEMO}`}
      </span>
      <div className="acceso__demo-lista">
        {cuentas.map((u) => (
          <button
            key={u.num}
            type="button"
            className="acceso__demo-cuenta"
            disabled={enviando}
            title={u.correo}
            onClick={() => entrar(u.correo)}
          >
            <Avatar name={nombreCompleto(u)} size={28} />
            <span>
              <strong>{nombreCompleto(u)}</strong>
              <small>
                {ROL[u.rol]}
                {u.estado_usuario !== 'ACT' ? ' · inactiva' : ''}
              </small>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

// Inicio de sesión a pantalla completa: lema sobre fondo oscuro y formulario en el panel claro.
export function AccesoPage() {
  const { login, usuario, rol } = useSesion()
  const navegar = useNavigate()
  const location = useLocation()
  const [correo, setCorreo] = useState('')
  const [password, setPassword] = useState('')
  // Errores junto a su campo (correo, password, codigo) y el del servidor, que va sobre el formulario.
  const [errores, setErrores] = useState({})
  const [errorServidor, setErrorServidor] = useState()
  const [enviando, setEnviando] = useState(false)
  const [bloqMayus, setBloqMayus] = useState(false)
  // Quien ya tenía sesión al abrir /acceso se va de inmediato; quien la inicia aquí ve salir el formulario.
  const [yaEntro] = useState(() => Boolean(usuario))
  const destino = useRef()
  const [saliendo, irAlPanel] = useCierre(() => navegar(destino.current, { replace: true }))
  // Segundo paso: la cuenta tiene la verificación en dos pasos y falta el código.
  const [pideCodigo, setPideCodigo] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [aviso] = useState(() => {
    try {
      return sessionStorage.getItem('nucleo.aviso_acceso') || location.state?.aviso
    } catch {
      return location.state?.aviso
    }
  })
  useEffect(() => {
    if (!aviso) return
    try {
      sessionStorage.removeItem('nucleo.aviso_acceso')
    } catch {
      // Sin almacenamiento el aviso dura hasta cambiar de pantalla.
    }
  }, [aviso])

  const entrar = async (c, p, cod) => {
    if (enviando) return
    setErrorServidor(undefined)
    setErrores({})
    setEnviando(true)
    try {
      const u = await login(c, p, cod)
      // El formulario sale con un fundido corto y después se navega; el botón sigue en «Entrando…».
      destino.current = location.state?.desde || inicioDe(u?.rol)
      irAlPanel()
    } catch (err) {
      if (err.status === 401 && err.datos?.requiere_codigo) {
        setPideCodigo(true)
        if (cod) setErrores({ codigo: 'El código no es válido. Usa el más reciente de tu app.' })
      } else if (err.status === 429) {
        setErrorServidor('Demasiados intentos. Espera un minuto e intenta de nuevo.')
      } else {
        // La API explica el caso (credenciales o cuenta no activa); no se recorta.
        setErrorServidor(
          err.datos?.detail ||
            (err.status === 400 || err.status === 401
              ? 'Correo o contraseña incorrectos. Revisa e intenta de nuevo.'
              : err.status === 403
                ? 'Tu cuenta está inactiva. Pide al administrador que la active.'
                : 'No pudimos conectar con Núcleo. Intenta de nuevo en unos minutos.'),
        )
      }
      setEnviando(false)
    }
  }
  const enviar = (e) => {
    e.preventDefault()
    const campos = e.currentTarget.elements
    const nuevos = {}
    if (pideCodigo) {
      if (!codigo.trim()) nuevos.codigo = 'Escribe el código de 6 dígitos de tu app de autenticación.'
    } else {
      if (!correo.trim()) nuevos.correo = 'Escribe tu correo.'
      else if (!CORREO_VALIDO.test(correo.trim())) nuevos.correo = 'Revisa el correo: debe ser como nombre@empresa.com.'
      if (!password) nuevos.password = 'Escribe tu contraseña.'
    }
    const primero = Object.keys(nuevos)[0]
    if (primero) {
      setErrorServidor(undefined)
      setErrores(nuevos)
      campos[primero]?.focus()
      return
    }
    if (pideCodigo) entrar(correo, password, codigo.trim())
    else entrar(correo, password)
  }
  const volver = () => {
    setPideCodigo(false)
    setCodigo('')
    setErrores({})
    setErrorServidor(undefined)
  }
  const entrarDemo = (c) => {
    setCorreo(c)
    setPassword(PASSWORD_DEMO)
    entrar(c, PASSWORD_DEMO)
  }
  // El error de un campo se quita en cuanto la persona lo corrige.
  const escribir = (campo, poner) => (e) => {
    poner(e.target.value)
    if (errores[campo]) setErrores((previos) => ({ ...previos, [campo]: undefined }))
  }
  // Bloq Mayús se lee de cada tecla; al salir del campo el aviso se quita.
  const leerBloqMayus = (e) => setBloqMayus(e.getModifierState?.('CapsLock') === true)

  if (yaEntro) return <Navigate to={location.state?.desde || inicioDe(rol)} replace />

  const { VITE_VERSION: version, VITE_BUILD: build } = import.meta.env
  return (
    <div className={`acceso${saliendo ? ' is-saliendo' : ''}`}>
      {/* Nico se asoma desde detrás del panel, anclado a su borde y al piso de la pantalla */}
      <NicoAsoma />
      <div className="acceso__lema">
        <Logo size={48} inverse />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <span className="ui-eyebrow" style={{ color: '#9DA39E' }}>
            Plataforma IoT
          </span>
          <h2>Temperatura, humedad y calidad del aire, claras y bajo control.</h2>
        </div>
      </div>
      <main className="acceso__panel">
        <form className="acceso__form" onSubmit={enviar} noValidate aria-busy={enviando || undefined}>
          <span className="acceso__logo-movil">
            <Logo size={40} />
          </span>
          <div className="acceso__paso" style={{ '--i': 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h1>{pideCodigo ? 'Verificación en dos pasos' : 'Inicia sesión'}</h1>
            <p style={{ margin: 0, fontSize: 16, lineHeight: '26px', color: 'var(--text-secondary)' }}>
              {pideCodigo
                ? 'Escribe el código de 6 dígitos de tu app de autenticación, o uno de tus códigos de recuperación.'
                : 'Entra con la cuenta que te dio el administrador de tu organización.'}
            </p>
          </div>
          {aviso && (
            <span className="ui-aviso ui-aviso--success" role="status">
              {aviso}
            </span>
          )}
          {/* Región viva: el error del servidor se anuncia al aparecer; vacía no ocupa lugar */}
          <div className="acceso__alerta" aria-live="assertive" aria-atomic="true">
            {errorServidor && (
              <p className="ui-aviso ui-aviso--danger ui-aviso--bloque acceso__error">
                <Icon name="octagon-alert" size={16} />
                <span>{errorServidor}</span>
              </p>
            )}
          </div>
          {pideCodigo && (
            <div className="acceso__paso" style={{ '--i': 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Input
                label="Código"
                name="codigo"
                icon="shield-check"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                placeholder="123456"
                value={codigo}
                error={errores.codigo}
                onChange={escribir('codigo', setCodigo)}
              />
              <button type="button" className="ui-enlace" onClick={volver} style={{ alignSelf: 'flex-start' }}>
                Usar otra cuenta
              </button>
            </div>
          )}
          <div className="acceso__paso" style={{ '--i': 1, display: pideCodigo ? 'none' : 'flex', flexDirection: 'column', gap: 20 }}>
            <Input
              label="Correo"
              name="correo"
              type="email"
              icon="mail"
              autoComplete="username"
              placeholder="nombre@empresa.com"
              value={correo}
              error={errores.correo}
              onChange={escribir('correo', setCorreo)}
            />
            <Input
              label="Contraseña"
              name="password"
              type="password"
              icon="lock"
              autoComplete="current-password"
              value={password}
              error={errores.password}
              onChange={escribir('password', setPassword)}
              onKeyDown={leerBloqMayus}
              onKeyUp={leerBloqMayus}
              onBlur={() => setBloqMayus(false)}
            />
            <div className="acceso__apoyo">
              <span className="acceso__caps" role="status">
                {bloqMayus && (
                  <>
                    <Icon name="triangle-alert" size={14} />
                    Bloq Mayús activado
                  </>
                )}
              </span>
              <Link to="/recuperar" className="acceso__enlace">
                ¿Olvidaste tu contraseña?
              </Link>
            </div>
          </div>
          <Button
            type="submit"
            icon={enviando ? undefined : 'log-in'}
            block
            className="acceso__paso acceso__enviar"
            style={{ '--i': 2 }}
            aria-busy={enviando || undefined}
            aria-disabled={enviando || undefined}
          >
            {enviando ? (
              <>
                <span className="acceso__giro" aria-hidden="true" />
                Entrando…
              </>
            ) : pideCodigo ? (
              'Verificar y entrar'
            ) : (
              'Iniciar sesión'
            )}
          </Button>
          <p className="acceso__paso" style={{ '--i': 3, margin: 0, fontSize: 13, lineHeight: '20px', color: 'var(--text-muted)' }}>
            ¿Necesitas acceso?{' '}
            <Link to="/solicitar-acceso" className="acceso__enlace acceso__enlace--marcado">
              Solicita una cuenta
            </Link>
          </p>
          <CuentasDemo entrar={entrarDemo} enviando={enviando} />
        </form>
        <p className="acceso__pie acceso__pie--enlaces acceso__paso" style={{ '--i': 4 }}>
          <span className="acceso__pie-fila">
            <span>© {ANIO} Núcleo</span>
            <span aria-hidden="true">·</span>
            <a href={`${INFO}/privacidad`} target="_blank" rel="noopener">
              Privacidad
            </a>
            <span aria-hidden="true">·</span>
            <a href={`${INFO}/soporte`} target="_blank" rel="noopener">
              Soporte
            </a>
          </span>
          <span className="acceso__pie-fila">
            <a href={DESCARGA_APP} rel="noopener" title="Descargar la app de Núcleo para Android">
              <Icon name="smartphone" size={14} />
              App para Android
            </a>
            {version && (
              <>
                <span aria-hidden="true">·</span>
                <span title={build ? `build ${build}` : undefined}>{`v${version}`}</span>
              </>
            )}
          </span>
        </p>
      </main>
    </div>
  )
}
