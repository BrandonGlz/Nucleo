import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSalida } from '../hooks/useSalida'
import { Avatar, Badge, Button, Icon, IconButton, IconCircle, Tabs } from '../design-system/componentes/index.js'
import { useAvisos } from '../context/AvisosContext'
import { useSesion } from '../context/SesionContext'
import { useMenuMovil } from '../hooks/useMenuMovil'
import { NicoEncabezado } from '../components/NicoEncabezado'
import { esHoy, hora } from '../utils/formato'
import { nombreCompleto } from '../utils/convertir'
import { fotoDe } from '../utils/foto'

const TEMAS = [
  { id: 'light', label: 'Claro' },
  { id: 'dark', label: 'Oscuro' },
]
const NOTIFICACIONES_MENU = 5
const fechaCorta = (iso) =>
  esHoy(iso) ? hora(iso) : new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })

// Encabezado de cada pantalla (clases nc-header del sistema de diseño) con los menús de la
// campana y del avatar. Los menús se cierran al hacer clic fuera o con Escape. «volver» (BotonVolver)
// va antes del título en las pantallas de detalle.
export function Encabezado({ eyebrow, titulo, acciones, volver }) {
  const [menu, setMenu] = useState(null)
  const ref = useRef(null)
  const notif = useSalida(menu === 'notif')
  const cuenta = useSalida(menu === 'usuario')
  const navegar = useNavigate()
  const { usuario, rol, logout, temaAplicado, setTema } = useSesion()
  // El administrador de plataforma no tiene perfil de organización; la campana solo la tiene
  // donde su proveedor de avisos la pide (la consola de administración, con las de seguridad).
  const plataforma = rol === 'ADMINPLAT'
  const { notificaciones, noLeidas, marcarLeidas, campana = !plataforma } = useAvisos()
  const menuMovil = useMenuMovil()

  useEffect(() => {
    if (!menu) return undefined
    const fuera = (e) => ref.current && !ref.current.contains(e.target) && setMenu(null)
    const tecla = (e) => e.key === 'Escape' && setMenu(null)
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('mousedown', fuera)
      document.removeEventListener('keydown', tecla)
    }
  }, [menu])

  const ir = (ruta) => {
    setMenu(null)
    navegar(ruta)
  }
  const salir = async () => {
    setMenu(null)
    await logout()
    navegar('/acceso', { replace: true })
  }
  const recientes = notificaciones.slice(0, NOTIFICACIONES_MENU)
  const nombre = nombreCompleto(usuario)

  return (
    <div ref={ref} className={`ui-encabezado${acciones ? ' ui-encabezado--acciones' : ''}`}>
      <header className="nc-header">
        {/* Solo en pantallas chicas (estilos/movil.css): abre el menú como cajón */}
        <IconButton
          icon="menu"
          label="Abrir menú"
          className="ui-menu-movil__boton"
          aria-controls="menu-principal"
          aria-expanded={menuMovil.abierto}
          onClick={menuMovil.abrir}
        />
        {volver}
        <div className="nc-header__titles">
          {eyebrow ? (
            <span className="nc-header__eyebrow" title={typeof eyebrow === 'string' ? eyebrow : undefined}>
              {eyebrow}
            </span>
          ) : (
            // '' = aún llega (el nombre de la organización): se reserva el renglón para que nada salte.
            eyebrow === '' && <span className="nc-header__eyebrow" aria-hidden="true">{'\u00a0'}</span>
          )}
          <h1 className="nc-header__title" title={typeof titulo === 'string' ? titulo : undefined}>
            {titulo}
          </h1>
        </div>
        <div className="nc-header__actions">
          {acciones && <div className="nc-header__extra">{acciones}</div>}
          <NicoEncabezado />
          {campana && (
            <IconButton
              icon="bell"
              label="Notificaciones"
              badge={noLeidas || undefined}
              aria-expanded={menu === 'notif'}
              onClick={() => setMenu(menu === 'notif' ? null : 'notif')}
            />
          )}
          <button
            type="button"
            className="ui-avatar-btn"
            aria-label="Menú de tu cuenta"
            aria-expanded={menu === 'usuario'}
            onClick={() => setMenu(menu === 'usuario' ? null : 'usuario')}
          >
            {/* En la web principal mide lo mismo que la campana y el resto de la fila (controles.css);
                las consolas conservan los 44 px. */}
            <Avatar name={nombre} src={fotoDe(usuario)} size={document.documentElement.dataset.sitio === 'principal' ? 'var(--control-alto)' : 44} />
          </button>
        </div>
      </header>

      {notif.montado && (
        <div className={`ui-popover ui-popover--notif${notif.saliendo ? ' is-saliendo' : ''}`} role="dialog" aria-label="Notificaciones">
          {/* En pantallas angostas «Marcar como leídas» baja a su renglón en vez de cortarse. */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px', padding: '12px 12px 8px' }}>
            <strong style={{ fontSize: 17, lineHeight: '24px' }}>Notificaciones</strong>
            {noLeidas > 0 && <Badge tone="danger">{noLeidas} sin leer</Badge>}
            <div style={{ flex: 1 }} />
            {noLeidas > 0 && (
              <button type="button" className="ui-link" style={{ whiteSpace: 'nowrap', marginLeft: 'auto' }} onClick={() => marcarLeidas()}>
                Marcar como leídas
              </button>
            )}
          </div>
          <span className="ui-eyebrow" style={{ padding: '8px 12px 4px' }}>
            Recientes
          </span>
          {recientes.length === 0 && (
            <span className="ui-muted" style={{ padding: '8px 12px 12px', fontSize: 14 }}>
              Sin notificaciones.
            </span>
          )}
          {recientes.map((n) => (
            <button
              key={n.num}
              type="button"
              className={`ui-item ui-item--boton${n.leida ? '' : ' is-unread'}`}
              title={n.resumen ? `${n.titulo}\n${n.meta}` : undefined}
              onClick={() => {
                marcarLeidas([n.num])
                ir(n.ruta || '/alertas')
              }}
            >
              <IconCircle name={n.icon} tone={n.tone} size="sm" />
              {/* Con `resumen` (avisos de títulos largos) el título y el detalle van en una línea con «…»
                  y el texto completo queda en el title. */}
              <div className={`ui-titulo-fila${n.resumen ? ' ui-titulo-fila--recorte' : ''}`} style={{ flex: 1 }}>
                <strong style={{ fontSize: 14, lineHeight: '20px' }}>{n.titulo}</strong>
                <span style={{ fontSize: 12, lineHeight: '18px' }}>{n.resumen ?? n.meta}</span>
              </div>
              <span className="ui-hora" style={{ fontSize: 12 }}>
                {fechaCorta(n.fecha)}
              </span>
              <span className="ui-punto" />
            </button>
          ))}
          <div style={{ padding: '8px 4px 4px', marginTop: 4, borderTop: '1px solid var(--border)' }}>
            <Button variant="secondary" icon="bell" block onClick={() => ir('/notificaciones')}>
              Ver todas las notificaciones
            </Button>
          </div>
        </div>
      )}

      {cuenta.montado && (
        <div className={`ui-popover ui-popover--usuario${cuenta.saliendo ? ' is-saliendo' : ''}`} role="menu" aria-label="Tu cuenta">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 12px 14px' }}>
            <Avatar name={nombre} src={fotoDe(usuario)} size={44} />
            <div className="ui-titulo-fila">
              <strong>{nombre}</strong>
              <span className="ui-popover__correo">{usuario?.correo}</span>
            </div>
          </div>
          <div className="ui-divisor" style={{ marginTop: 0 }} />
          {!plataforma && (
            <button type="button" role="menuitem" className="ui-menuitem" onClick={() => ir('/perfil')}>
              <Icon name="user" size={18} />
              Mi perfil
            </button>
          )}
          {campana && (
            <>
              <button type="button" role="menuitem" className="ui-menuitem" onClick={() => ir('/notificaciones')}>
                <Icon name="bell" size={18} />
                Notificaciones
                {noLeidas > 0 && (
                  <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 700, color: 'var(--danger)' }}>
                    {noLeidas}
                  </span>
                )}
              </button>
            </>
          )}
          <div className="ui-menuitem" style={{ justifyContent: 'space-between', cursor: 'default' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Icon name="settings" size={18} />
              Tema
            </span>
            <Tabs items={TEMAS} value={temaAplicado} onChange={setTema} />
          </div>
          <div className="ui-divisor" />
          <button type="button" role="menuitem" className="ui-menuitem ui-menuitem--peligro" onClick={salir}>
            <Icon name="log-out" size={18} />
            Cerrar sesión
          </button>
        </div>
      )}
    </div>
  )
}
