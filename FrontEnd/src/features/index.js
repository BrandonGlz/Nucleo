import { lazy } from 'react'
import { AccesoPage } from './acceso/AccesoPage'
import { ResolverEnlace } from '../navegacion/ResolverEnlace'
import { conNombreLegible } from '../navegacion/conNombreLegible'
import { redirigirA } from '../navegacion/Redirigir'

// Cada sección se descarga al abrirla: la primera carga solo trae el marco y el acceso.
// `cargar` queda en el lazy para que el error de ruta pueda reintentar la importación: React.lazy
// memoriza el fallo y un lazy nuevo vuelve a pedir el trozo (p. ej. tras un deploy).
const diferir = (cargar) => Object.assign(lazy(cargar), { cargar })
const AgentePage = diferir(() => import('./agente/AgentePage').then((m) => ({ default: m.AgentePage })))
const AlertasPage = diferir(() => import('./alertas/AlertasPage').then((m) => ({ default: m.AlertasPage })))
const AreasPage = diferir(() => import('./areas/AreasPage').then((m) => ({ default: m.AreasPage })))
const DetalleDispositivo = diferir(() => import('./dispositivos/DetalleDispositivo').then((m) => ({ default: m.DetalleDispositivo })))
const DispositivosPage = diferir(() => import('./dispositivos/DispositivosPage').then((m) => ({ default: m.DispositivosPage })))
const FirmwarePage = diferir(() => import('./firmware/FirmwarePage').then((m) => ({ default: m.FirmwarePage })))
const MedicionesPage = diferir(() => import('./mediciones/MedicionesPage').then((m) => ({ default: m.MedicionesPage })))
const OrganizacionesPage = diferir(() => import('./organizaciones/OrganizacionesPage').then((m) => ({ default: m.OrganizacionesPage })))
const NotificacionesPage = diferir(() => import('./notificaciones/NotificacionesPage').then((m) => ({ default: m.NotificacionesPage })))
const PanelPage = diferir(() => import('./panel/PanelPage').then((m) => ({ default: m.PanelPage })))
const PerfilPage = diferir(() => import('./perfil/PerfilPage').then((m) => ({ default: m.PerfilPage })))
const ReportesPage = diferir(() => import('./reportes/ReportesPage').then((m) => ({ default: m.ReportesPage })))
const AnaliticaPage = diferir(() => import('./analitica/AnaliticaPage').then((m) => ({ default: m.AnaliticaPage })))
const UmbralesPage = diferir(() => import('./umbrales/UmbralesPage').then((m) => ({ default: m.UmbralesPage })))
const RecuperarPage = diferir(() => import('./acceso/RecuperarPage').then((m) => ({ default: m.RecuperarPage })))
const SolicitarAccesoPage = diferir(() => import('./acceso/SolicitarAccesoPage').then((m) => ({ default: m.SolicitarAccesoPage })))
const SolicitudPage = diferir(() => import('./solicitudes/SolicitudPage').then((m) => ({ default: m.SolicitudPage })))
const UsuariosPage = diferir(() => import('./usuarios/UsuariosPage').then((m) => ({ default: m.UsuariosPage })))

// `precarga`: archivo opcional `features/<módulo>/precarga.js` que exporta
// `precargar(usuario)`. Se descubre con import.meta.glob para no fallar si el módulo aún no lo
// tiene; MainLayout lo llama al pasar el mouse, enfocar o tocar un ítem del menú.
const PRECARGAS = import.meta.glob('./*/precarga.js')
const CARPETA_PRECARGA = {
  '/panel': 'panel',
  '/dispositivos': 'dispositivos',
  '/mediciones': 'mediciones',
  '/alertas': 'alertas',
  '/reportes': 'reportes',
  '/analitica': 'analitica',
  '/umbrales': 'umbrales',
  '/usuarios': 'usuarios',
  '/organizacion': 'areas',
  '/notificaciones': 'notificaciones',
}
const conPrecarga = (m) => {
  const carpeta = CARPETA_PRECARGA[m.ruta]
  const precarga = carpeta ? PRECARGAS[`./${carpeta}/precarga.js`] : null
  return precarga ? { ...m, precarga } : m
}

// Registro único de módulos: App.jsx crea las rutas y MainLayout el menú a partir de esta lista.
// seccion e icono los ubican en el menú lateral; sin seccion la ruta existe pero no aparece en él.
// La auditoría y las integraciones viven en la consola de administración (admin.<dominio>).
// roles limita quién ve el módulo (sin roles, todos los de la organización; el administrador de
// plataforma, que no tiene organización, solo ve los que lo nombran).
export const modulos = [
  { ruta: '/organizaciones', titulo: 'Organizaciones', Pagina: OrganizacionesPage, seccion: 'Plataforma', icono: 'building-2', roles: ['ADMINPLAT'] },
  { ruta: '/panel', titulo: 'Panel', Pagina: PanelPage, seccion: 'Monitoreo', icono: 'layout-dashboard' },
  { ruta: '/dispositivos', titulo: 'Dispositivos', Pagina: DispositivosPage, seccion: 'Monitoreo', icono: 'cpu' },
  { ruta: '/dispositivos/:num', titulo: 'Detalle de dispositivo', Pagina: conNombreLegible(DetalleDispositivo) },
  { ruta: '/mediciones', titulo: 'Histórico', Pagina: MedicionesPage, seccion: 'Monitoreo', icono: 'history' },
  { ruta: '/mediciones/:nombre', titulo: 'Histórico', Pagina: ResolverEnlace },
  { ruta: '/alertas', titulo: 'Alertas', Pagina: AlertasPage, seccion: 'Monitoreo', icono: 'bell' },
  { ruta: '/reportes', titulo: 'Reportes', Pagina: ReportesPage, seccion: 'Análisis', icono: 'file-text', roles: ['ADMIN', 'SUPER', 'ANALISTA'] },
  { ruta: '/analitica', titulo: 'Analítica', Pagina: AnaliticaPage, seccion: 'Análisis', icono: 'layout-dashboard', roles: ['ADMIN', 'SUPER', 'ANALISTA'] },
  { ruta: '/analitica/:nombre', titulo: 'Analítica', Pagina: ResolverEnlace, roles: ['ADMIN', 'SUPER', 'ANALISTA'] },
  // El operador solo si tiene acceso_agente (lo mismo exige la API y la app con puedeUsarAgente).
  { ruta: '/agente', titulo: 'Nico AI', Pagina: AgentePage, seccion: 'Análisis', icono: 'sparkles', permiso: (u) => u?.rol !== 'OPER' || !!u?.acceso_agente },
  { ruta: '/umbrales', titulo: 'Umbrales', Pagina: UmbralesPage, seccion: 'Configuración', icono: 'sliders-horizontal' },
  { ruta: '/umbrales/:nombre', titulo: 'Umbrales', Pagina: ResolverEnlace },
  { ruta: '/usuarios', titulo: 'Usuarios', Pagina: UsuariosPage, seccion: 'Configuración', icono: 'users', roles: ['ADMIN', 'SUPER'] },
  { ruta: '/firmware', titulo: 'Cargar firmware', Pagina: FirmwarePage, seccion: 'Configuración', icono: 'usb', roles: ['ADMIN'] },
  { ruta: '/organizacion', titulo: 'Organización', Pagina: AreasPage, seccion: 'Organización', icono: 'building-2', roles: ['ADMIN', 'SUPER', 'ANALISTA', 'OPER'] },
  // Dirección anterior del módulo («Empresa y áreas»): enlaces guardados siguen funcionando.
  { ruta: '/areas', titulo: 'Organización', Pagina: redirigirA('/organizacion'), roles: ['ADMIN', 'SUPER', 'ANALISTA', 'OPER'] },
  // Alta a partir de una solicitud de acceso (enlace del correo que Nico manda a los administradores).
  { ruta: '/solicitudes/:num', titulo: 'Solicitud de acceso', Pagina: SolicitudPage, roles: ['ADMIN', 'ADMINPLAT'] },
  { ruta: '/perfil', titulo: 'Mi perfil', Pagina: PerfilPage },
  { ruta: '/notificaciones', titulo: 'Notificaciones', Pagina: NotificacionesPage },
].map(conPrecarga)

// `permiso(usuario)`: regla extra del módulo además del rol.
export const puedeVer = (m, rol, usuario) =>
  (m.roles ? m.roles.includes(rol) : rol !== 'ADMINPLAT') && (!m.permiso || m.permiso(usuario))
// Pantalla de inicio de cada rol al entrar.
export const inicioDe = (rol) => (rol === 'ADMINPLAT' ? '/organizaciones' : '/panel')

// La pantalla de acceso va fuera del marco con menú.
export const acceso = { ruta: '/acceso', titulo: 'Acceso', Pagina: AccesoPage }
// Recuperar la contraseña, también fuera del marco y sin sesión.
export const recuperar = { titulo: 'Recuperar contraseña', Pagina: RecuperarPage }
// Solicitar una cuenta al administrador, sin sesión.
export const solicitarAcceso = { ruta: '/solicitar-acceso', titulo: 'Solicitar acceso', Pagina: SolicitarAccesoPage }
