import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Avatar, Icon, IconButton, Logo, LogoMark } from '../design-system/componentes/index.js'
import { AgenteProvider } from '../context/AgenteContext'
import { AvisosProvider, useAvisos } from '../context/AvisosContext'
import { useSesion } from '../context/SesionContext'
import { BurbujaNico } from '../components/BurbujaNico'
import { NicoProvider } from '../context/NicoContext'
import { MenuMovilContext, useEsMovil, useMenuMovil } from '../hooks/useMenuMovil'
import { useIndicadorMenu } from '../hooks/useIndicadorMenu'
import { useAperturaQuieta } from '../hooks/useAperturaQuieta'
import { EsqueletoBloque, EsqueletoLinea, EsqueletoTarjeta } from '../components/Esqueleto'
import { modulos, puedeVer } from '../features'
import { actualizarVisible } from '../navegacion/historial'
import { limiteAlerta, nombreCompleto, ROL, tituloAlerta, valorAlerta } from '../utils/convertir'
import { haceCuanto, hora } from '../utils/formato'
import { etiquetarTablas } from '../utils/tablasMovil'
import { fotoDe } from '../utils/foto'

const SECCIONES = ['Plataforma', 'Monitoreo', 'Análisis', 'Organización', 'Configuración']

// Menú compacto (solo íconos): se alterna con el logo y se recuerda en este navegador.
const CLAVE_COMPACTO = 'nucleo.menu-compacto'
function leerCompacto() {
  try {
    return localStorage.getItem(CLAVE_COMPACTO) === '1'
  } catch {
    return false
  }
}
function guardarCompacto(v) {
  try {
    localStorage.setItem(CLAVE_COMPACTO, v ? '1' : '0')
  } catch {
    // sin almacenamiento (modo privado): solo dura esta visita
  }
}

// Solo Monitoreo abre con la franja negra de cifras (CifrasClave).
const CON_CIFRAS = /^\/(panel|dispositivos|mediciones|alertas)(\/|$)/

// Mientras baja el código de un módulo al recargar la página: la silueta común (encabezado, franja de
// cifras donde la hay y una tarjeta) en lugar de un blanco. Al navegar no se ve: el Suspense es estable y la
// transición de React Router deja el módulo anterior hasta que el nuevo está listo.
function EsperaModulo({ conCifras }) {
  return (
    <div className="ui-cargando-seccion ui-espera-modulo" aria-busy="true" aria-label="Cargando módulo">
      <div className="ui-espera-modulo__cabeza">
        <EsqueletoLinea ancho="18%" alto={12} />
        <EsqueletoLinea ancho="32%" alto={26} />
      </div>
      {conCifras && <EsqueletoBloque alto={162} />}
      <EsqueletoTarjeta lineas={6} className="nc-grow" />
    </div>
  )
}

// Alerta crítica pendiente más reciente: se ve en todas las pantallas, sobre la tarjeta del usuario.
function AlertaCritica({ compacto }) {
  const { pendientes } = useAvisos()
  const { cerrar } = useMenuMovil()
  const navegar = useNavigate()
  const criticas = pendientes.filter((a) => a.nivel === 'PELIGRO').sort((a, b) => (a.fecha_hora < b.fecha_hora ? 1 : -1))
  const a = criticas[0]
  if (!a) return null
  return (
    <button
      type="button"
      className="ui-critica"
      role="alert"
      aria-label={compacto ? `${tituloAlerta(a)} · ${a.dispositivo_nombre}` : undefined}
      title={`${tituloAlerta(a)} · ${a.dispositivo_nombre} · ${valorAlerta(a)} (${limiteAlerta(a)}) · ${haceCuanto(a.fecha_hora)}`}
      onClick={() => {
        cerrar()
        navegar('/alertas')
      }}
    >
      <span className="ui-critica__pulso">
        <Icon name="octagon-alert" size={16} />
        {criticas.length > 1 && <span className="ui-critica__num">{criticas.length}</span>}
      </span>
      <span className="ui-critica__texto">
        <strong>{tituloAlerta(a)}</strong>
        <span>
          {a.dispositivo_nombre} · {valorAlerta(a)} · {hora(a.fecha_hora)}
        </span>
      </span>
      <Icon name="chevron-right" size={16} />
    </button>
  )
}

// En pantallas chicas el mismo menú es un cajón que entra desde la izquierda (botón ☰ del
// encabezado): siempre expandido, se cierra al elegir una sección, con Escape o tocando el fondo.
function MenuLateral() {
  const { usuario, rol } = useSesion()
  const { pendientes } = useAvisos()
  const { abierto, cerrar } = useMenuMovil()
  const movil = useEsMovil()
  const [compactoGuardado, setCompacto] = useState(leerCompacto)
  const compacto = compactoGuardado && !movil
  const visibles = modulos.filter((m) => m.seccion && puedeVer(m, rol, usuario))
  const { pathname } = useLocation()
  const rutas = visibles.map((m) => m.ruta).join()
  // Con 11 módulos o más (ADMIN, con «Cargar firmware») el menú se compacta en ventanas bajas (menu-lateral.css)
  const denso = visibles.length > 10
  const { caja: cajaMenu, clase: claseMenu, indicador } = useIndicadorMenu([pathname, compacto, movil, rutas])

  // Precarga del módulo al pasar el mouse, enfocar o tocar su ítem: una vez por sesión y por
  // módulo, 80 ms después (se cancela si el mouse sale antes) y sin bloquear la navegación.
  const precargados = useRef(new Set())
  const temporizadores = useRef(new Map())
  const cancelarPrecarga = (ruta) => {
    const timer = temporizadores.current.get(ruta)
    if (timer) {
      clearTimeout(timer)
      temporizadores.current.delete(ruta)
    }
  }
  const programarPrecarga = (m) => {
    if (!m.precarga || precargados.current.has(m.ruta) || temporizadores.current.has(m.ruta)) return
    const timer = setTimeout(async () => {
      temporizadores.current.delete(m.ruta)
      if (precargados.current.has(m.ruta)) return
      precargados.current.add(m.ruta)
      try {
        // También se adelanta el trozo de la pantalla, para que al hacer clic no espere por él.
        if (m.Pagina?.cargar) m.Pagina.cargar().catch(() => {})
        const modulo = await m.precarga()
        await modulo?.precargar?.(usuario)
      } catch {
        // Si el archivo de precarga no está o falla, el menú sigue funcionando igual.
      }
    }, 80)
    temporizadores.current.set(m.ruta, timer)
  }
  // En reposo, tras entrar, se baja el código de todos los módulos del menú (sin sus datos): abrir
  // uno nunca espera por su trozo de JS.
  useEffect(() => {
    if (!usuario?.num) return undefined
    const pedir = () => {
      for (const m of modulos) {
        if (m.seccion && puedeVer(m, rol, usuario) && m.Pagina?.cargar) m.Pagina.cargar().catch(() => {})
      }
    }
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(pedir, { timeout: 4000 })
      return () => cancelIdleCallback(id)
    }
    const id = setTimeout(pedir, 1500)
    return () => clearTimeout(id)
  }, [usuario, rol])
  // Cada sesión estrena su lista de módulos precargados; al desmontar se cancelan los pendientes.
  useEffect(() => {
    const pendientes = temporizadores.current
    precargados.current = new Set()
    return () => {
      for (const timer of pendientes.values()) clearTimeout(timer)
      pendientes.clear()
    }
  }, [usuario?.num])
  // Durante la transición del ancho del menú, las gráficas no se redibujan en cada cuadro (useWidth de
  // nc-lib espera «nucleo:menu-listo»): así el menú se mueve fluido aun en equipos lentos.
  const fin = useRef(0)
  const alternar = () => {
    const raiz = document.documentElement
    const menu = cajaMenu.current
    const terminar = () => {
      clearTimeout(fin.current)
      menu?.removeEventListener('transitionend', alTerminar)
      raiz.removeAttribute('data-menu-animando')
      window.dispatchEvent(new Event('nucleo:menu-listo'))
    }
    function alTerminar(e) {
      if (e.target === menu && e.propertyName === 'width') terminar()
    }
    if (menu && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      raiz.setAttribute('data-menu-animando', '')
      menu.addEventListener('transitionend', alTerminar)
      clearTimeout(fin.current)
      fin.current = setTimeout(terminar, 400)
    }
    guardarCompacto(!compacto)
    setCompacto(!compacto)
  }
  return (
    <nav
      ref={cajaMenu}
      id="menu-principal"
      className={`nc-sidebar${compacto ? ' is-compacto' : ''}${abierto ? ' is-abierto' : ''}${denso ? ' is-denso' : ''}${claseMenu}`}
      aria-label="Navegación principal"
      inert={movil && !abierto}
    >
      {indicador}
      {movil ? (
        <div className="nc-sidebar__brand ui-menu-logo">
          <Logo size={32} inverse />
          <IconButton icon="x" label="Cerrar menú" variant="ghost" className="ui-menu-movil__cerrar" onClick={cerrar} />
        </div>
      ) : (
        <button
          type="button"
          className="nc-sidebar__brand ui-menu-logo"
          onClick={alternar}
          aria-expanded={!compacto}
          title={compacto ? 'Expandir menú' : 'Contraer menú'}
          aria-label={compacto ? 'Núcleo: expandir menú' : undefined}
        >
          {compacto ? <LogoMark size={36} tone="verde" /> : <Logo size={32} inverse />}
        </button>
      )}
      {SECCIONES.map((seccion) => {
        const items = visibles.filter((m) => m.seccion === seccion)
        if (!items.length) return null
        return (
          <div key={seccion} className="app__nav-group">
            <span className="nc-sidebar__section">{compacto ? '' : seccion}</span>
            <ul>
              {items.map((m) => (
                <li key={m.ruta}>
                  <NavLink
                    to={m.ruta}
                    onClick={cerrar}
                    onMouseEnter={() => programarPrecarga(m)}
                    onMouseLeave={() => cancelarPrecarga(m.ruta)}
                    onFocus={() => programarPrecarga(m)}
                    onBlur={() => cancelarPrecarga(m.ruta)}
                    onTouchStart={() => programarPrecarga(m)}
                    title={compacto ? m.titulo : undefined}
                    aria-label={compacto ? m.titulo : undefined}
                    className={({ isActive }) => `nc-navitem${isActive ? ' is-active' : ''}`}
                  >
                    <Icon name={m.icono} size={20} />
                    <span>{m.titulo}</span>
                    {m.ruta === '/alertas' && pendientes.length > 0 && (
                      <span className="nc-navitem__count">{pendientes.length}</span>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
      <div className="nc-sidebar__foot">
        <AlertaCritica compacto={compacto} />
        <div className="nc-sidebar__user" title={`${nombreCompleto(usuario)} · ${ROL[rol]}`}>
          <Avatar name={nombreCompleto(usuario)} src={fotoDe(usuario)} size={36} />
          <div>
            <strong>{nombreCompleto(usuario)}</strong>
            <span>{ROL[rol]}</span>
          </div>
        </div>
        <Version />
      </div>
    </nav>
  )
}

// Versión de la web desplegada (la fija vite.config.js al compilar en cada deploy).
function Version() {
  const { VITE_VERSION: version, VITE_BUILD: build } = import.meta.env
  if (!version) return null
  return <p className="ui-version">{`v${version}${build ? ` · build ${build}` : ''}`}</p>
}

// Marco de las pantallas con sesión: menú lateral y columna de contenido que llena la ventana.
export function MainLayout() {
  const movil = useEsMovil()
  const principal = useRef(null)
  const [abiertoMenu, setAbiertoMenu] = useState(false)
  const abierto = abiertoMenu && movil
  const menu = useMemo(
    () => ({ abierto, abrir: () => setAbiertoMenu(true), cerrar: () => setAbiertoMenu(false) }),
    [abierto],
  )

  // Con sesión, la dirección visible lleva el nombre del dispositivo o tablero (ver historial.js).
  const ubicacion = useLocation()
  useEffect(() => actualizarVisible(), [ubicacion])

  // Abrir un módulo no anima su contenido (esqueleto y luego el contenido en su lugar); dentro de él sí.
  useAperturaQuieta(principal, ubicacion.pathname)

  // Tablas que en el celular se ven como tarjetas: cada celda lleva el nombre de su columna.
  useEffect(() => etiquetarTablas(principal.current), [])

  // Con el cajón abierto: Escape lo cierra y la página de atrás no se desplaza.
  useEffect(() => {
    if (!abierto) return undefined
    const tecla = (e) => e.key === 'Escape' && setAbiertoMenu(false)
    document.addEventListener('keydown', tecla)
    document.documentElement.classList.add('ui-sin-scroll')
    return () => {
      document.removeEventListener('keydown', tecla)
      document.documentElement.classList.remove('ui-sin-scroll')
    }
  }, [abierto])

  return (
    <AvisosProvider>
      <AgenteProvider>
        <MenuMovilContext.Provider value={menu}>
          <NicoProvider>
            <div className="app">
              <MenuLateral />
              {movil && (
                <div
                  className={`ui-menu-movil__fondo${abierto ? ' is-visible' : ''}`}
                  aria-hidden="true"
                  onClick={() => setAbiertoMenu(false)}
                />
              )}
              <main ref={principal} className="app__main">
                <Suspense fallback={<EsperaModulo conCifras={CON_CIFRAS.test(ubicacion.pathname)} />}>
                  <Outlet />
                </Suspense>
              </main>
              <BurbujaNico />
            </div>
          </NicoProvider>
        </MenuMovilContext.Provider>
      </AgenteProvider>
    </AvisosProvider>
  )
}
