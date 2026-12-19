import { EVENTO } from '../services/tiempoReal'
import * as dispositivosApi from '../services/dispositivos'
import * as formatosApi from '../services/formatos'
import * as organizacionesApi from '../services/organizaciones'
import * as umbralesApi from '../services/umbrales'
import * as usuariosApi from '../services/usuarios'
import { pagina } from '../utils/convertir'
import { invalidar, precargar, useDatos } from './useDatos'

// Catálogos compartidos de toda la sesión. Cada uno vive en la caché de useDatos con clave fija
// 'cat-<nombre>': se piden una vez y las páginas los pintan al instante al cambiar de módulo.
// Regla: nunca vuelvas a pedir un catálogo a mano; usa estos hooks o sus precargas.

export const useDispositivosCat = () =>
  useDatos(() => dispositivosApi.lista(), [], { clave: 'cat-dispositivos' })

export const useAreasCat = () =>
  useDatos(() => organizacionesApi.areas(), [], { clave: 'cat-areas' })

export const useUmbralesCat = () =>
  useDatos(() => umbralesApi.lista(), [], { clave: 'cat-umbrales' })

export const useOrganizacionCat = () =>
  useDatos(() => organizacionesApi.propia(), [], { clave: 'cat-organizacion' })

// Solo ADMIN y SUPER pueden pedirlo. Se guarda ya como lista: Usuarios la edita en su lugar al guardar.
export const useUsuariosCat = () =>
  useDatos(() => usuariosApi.lista().then(pagina), [], { clave: 'usuarios' })

export const useFormatosReporteCat = () =>
  useDatos(() => formatosApi.lista(), [], { clave: 'cat-formatos-reporte' })

export const precargarDispositivos = (usuario) =>
  precargar('cat-dispositivos', () => dispositivosApi.lista(), [], { usuario })

export const precargarAreas = (usuario) =>
  precargar('cat-areas', () => organizacionesApi.areas(), [], { usuario })

export const precargarUmbrales = (usuario) =>
  precargar('cat-umbrales', () => umbralesApi.lista(), [], { usuario })

export const precargarOrganizacion = (usuario) =>
  precargar('cat-organizacion', () => organizacionesApi.propia(), [], { usuario })

export const precargarUsuarios = (usuario) =>
  precargar('usuarios', () => usuariosApi.lista().then(pagina), [], { usuario })

export const precargarFormatosReporte = (usuario) =>
  precargar('cat-formatos-reporte', () => formatosApi.lista(), [], { usuario })

// Borra el catálogo y recarga en silencio a quien lo esté usando.
export const invalidarCatalogo = (nombre) => invalidar(`cat-${nombre}`)

// Mutaciones que invalidan su catálogo. Las páginas deben llamar a estos helpers en lugar de
// llamar directo al servicio cuando el resultado cambie lo que muestran los catálogos.
export async function guardarUmbral(num, limites) {
  const r = await umbralesApi.guardar(num, limites)
  invalidarCatalogo('umbrales')
  return r
}

export async function volverUmbralAlTipo(num) {
  const r = await umbralesApi.volverAlTipo(num)
  invalidarCatalogo('umbrales')
  return r
}

export async function actualizarOrganizacion(num, cambios) {
  const r = await organizacionesApi.actualizar(num, cambios)
  invalidarCatalogo('organizacion')
  return r
}

export async function subirLogoOrganizacion(num, archivo) {
  const r = await organizacionesApi.subirLogo(num, archivo)
  invalidarCatalogo('organizacion')
  return r
}

export async function quitarLogoOrganizacion(num) {
  const r = await organizacionesApi.quitarLogo(num)
  invalidarCatalogo('organizacion')
  return r
}

export async function crearArea(datos) {
  const r = await organizacionesApi.crearArea(datos)
  invalidarCatalogo('areas')
  invalidarCatalogo('organizacion')
  return r
}

export async function actualizarArea(num, cambios) {
  const r = await organizacionesApi.actualizarArea(num, cambios)
  invalidarCatalogo('areas')
  invalidarCatalogo('organizacion')
  if ('tipo' in cambios) invalidarCatalogo('umbrales')
  return r
}

export async function eliminarArea(num) {
  const r = await organizacionesApi.eliminarArea(num)
  invalidarCatalogo('areas')
  invalidarCatalogo('organizacion')
  return r
}

export async function crearTipoArea(datos) {
  const r = await organizacionesApi.crearTipoArea(datos)
  invalidarCatalogo('areas')
  invalidarCatalogo('umbrales')
  return r
}

export async function actualizarTipoArea(num, cambios) {
  const r = await organizacionesApi.actualizarTipoArea(num, cambios)
  invalidarCatalogo('areas')
  invalidarCatalogo('umbrales')
  return r
}

export async function archivarTipoArea(num) {
  const r = await organizacionesApi.archivarTipoArea(num)
  invalidarCatalogo('areas')
  invalidarCatalogo('umbrales')
  return r
}

export async function duplicarTipoArea(num, datos) {
  const r = await organizacionesApi.duplicarTipoArea(num, datos)
  invalidarCatalogo('areas')
  return r
}

export async function cambiarNombreDispositivo(num, nombre) {
  const r = await dispositivosApi.cambiarNombre(num, nombre)
  invalidarCatalogo('dispositivos')
  return r
}

export async function cambiarIntervaloDispositivo(num, intervalo) {
  const r = await dispositivosApi.cambiarIntervalo(num, intervalo)
  invalidarCatalogo('dispositivos')
  return r
}

export async function cambiarEstadoDispositivo(num, estado) {
  const r = await dispositivosApi.cambiarEstado(num, estado)
  invalidarCatalogo('dispositivos')
  return r
}

export async function moverDispositivos(nums, area) {
  const r = await dispositivosApi.moverVarios(nums, area)
  invalidarCatalogo('dispositivos')
  invalidarCatalogo('areas')
  invalidarCatalogo('umbrales')
  return r
}

export async function asignarEncargadosDispositivos(nums, encargados, modo) {
  const r = await dispositivosApi.asignarEncargadosVarios(nums, encargados, modo)
  invalidarCatalogo('dispositivos')
  return r
}

export async function darDeBajaDispositivo(num) {
  const r = await dispositivosApi.darDeBaja(num)
  invalidarCatalogo('dispositivos')
  invalidarCatalogo('areas')
  return r
}

export async function cambiarAreaDispositivo(num, area) {
  const r = await dispositivosApi.cambiarArea(num, area)
  invalidarCatalogo('dispositivos')
  invalidarCatalogo('areas')
  invalidarCatalogo('organizacion')
  return r
}

export async function registrarAcondicionamiento(sensor, datos) {
  const r = await dispositivosApi.registrarAcondicionamiento(sensor, datos)
  invalidarCatalogo('dispositivos')
  return r
}

export async function registrarCambioSensor(sensor, fecha) {
  const r = await dispositivosApi.registrarCambioSensor(sensor, fecha)
  invalidarCatalogo('dispositivos')
  return r
}

export async function crearFormato(datos) {
  const r = await formatosApi.crear(datos)
  invalidarCatalogo('formatos-reporte')
  return r
}

export async function actualizarFormato(num, datos) {
  const r = await formatosApi.actualizar(num, datos)
  invalidarCatalogo('formatos-reporte')
  return r
}

export async function archivarFormato(num) {
  const r = await formatosApi.archivar(num)
  invalidarCatalogo('formatos-reporte')
  return r
}

export async function duplicarFormato(num, datos) {
  const r = await formatosApi.duplicar(num, datos)
  invalidarCatalogo('formatos-reporte')
  return r
}

export async function predeterminadoFormato(num) {
  const r = await formatosApi.predeterminado(num)
  invalidarCatalogo('formatos-reporte')
  return r
}

export async function areasFormato(num, areas) {
  const r = await formatosApi.areas(num, areas)
  invalidarCatalogo('formatos-reporte')
  return r
}

// El canal en vivo avisa cambios de estado de dispositivos (dispositivo.estado): la lista de
// dispositivos guardada deja de servir. Se registra una sola vez por módulo.
const alEventoTiempoReal = (e) => {
  const tipo = e?.detail?.tipo
  if (tipo?.startsWith('dispositivo.')) invalidarCatalogo('dispositivos')
}
if (typeof window !== 'undefined') {
  window.addEventListener(EVENTO, alEventoTiempoReal)
  if (import.meta.hot) import.meta.hot.dispose(() => window.removeEventListener(EVENTO, alEventoTiempoReal))
}
