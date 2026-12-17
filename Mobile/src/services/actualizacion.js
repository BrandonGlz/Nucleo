// Aviso de actualización de la app: compara el versionCode instalado con el que publica
// deploy/compilar_apk.sh en version.json (junto al index.html de app.bynucleo.com).
// - Revisa al abrir y al volver al frente, como mucho una vez cada 15 min.
// - «Más tarde» la pospone hasta el día siguiente (solo si no es obligatoria).
// - Descarga la APK con progreso, comprueba su sha256 y abre el instalador de Android.
// En Expo web no hay instalador: abre la página de descarga.
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Application from 'expo-application'
import Constants from 'expo-constants'
import * as Crypto from 'expo-crypto'
import { File } from 'expo-file-system'
import * as FileSystem from 'expo-file-system/legacy'
import * as IntentLauncher from 'expo-intent-launcher'
import { Linking, Platform } from 'react-native'

export const PAGINA_DESCARGA = 'https://app.bynucleo.com/'
// La app nativa consulta siempre la versión publicada. En Expo web solo se consulta con
// EXPO_PUBLIC_VERSION_URL (es el banco de pruebas: sin él no existe el archivo y no se pide nada).
const URL_VERSION =
  process.env.EXPO_PUBLIC_VERSION_URL || (Platform.OS === 'web' ? null : `${PAGINA_DESCARGA}version.json`)
const CADA_MS = 15 * 60 * 1000 // 15 min (antes 6 h; con builds seguidas el aviso tardaba horas)
const ESPERA_MS = 8000
const CLAVE_CONSULTA = 'nucleo.actualizacion.consulta'
const CLAVE_POSPUESTA = 'nucleo.actualizacion.pospuesta'
const CLAVE_VERSION = 'nucleo.actualizacion.version'
const SHA256 = /^[a-f0-9]{64}$/

// versionCode y versión visibles de la app que está corriendo. En Android salen del APK
// instalado; en Expo web, de app.json (así se puede probar el aviso sin instalar nada).
export function versionInstalada() {
  const config = Constants.expoConfig
  const codigo = Number(
    Application.nativeBuildVersion ??
      config?.android?.versionCode ??
      // En Expo web no hay APK instalado: se usa el versionCode mínimo de app.json, que en el
      // build publicado coincide con el instalado salvo que se esté forzando una actualización.
      config?.extra?.versionCodeMinimo ??
      0,
  )
  return {
    codigo: Number.isFinite(codigo) ? codigo : 0,
    version: Application.nativeApplicationVersion ?? config?.version ?? '',
  }
}

function normalizar(datos) {
  const version = String(datos?.version ?? '').trim()
  const versionCode = Number(datos?.versionCode)
  const versionCodeMinimo = Number(datos?.versionCodeMinimo)
  const apk = String(datos?.apk ?? '').trim()
  const sha256 = String(datos?.sha256 ?? '').trim().toLowerCase()
  const tamano = Number(datos?.tamano)
  if (!version || !/^[0-9A-Za-z][0-9A-Za-z._-]{0,31}$/.test(version)) return null
  if (!Number.isInteger(versionCode) || versionCode <= 0) return null
  if (!Number.isInteger(versionCodeMinimo) || versionCodeMinimo < 0) return null
  // Producción siempre por https; se acepta http solo para el version.json local de las pruebas.
  const apkValida = /^https:\/\//.test(apk) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(apk)
  if (!apkValida || !SHA256.test(sha256) || !Number.isFinite(tamano) || tamano <= 0) return null
  return { version, versionCode, versionCodeMinimo, apk, sha256, tamano, fecha: datos?.fecha ?? null }
}

// Una sola puerta para consultar la versión publicada (regla 26): sin caché del navegador y
// con tiempo límite, para que abrir la app sin red no se quede esperando.
export async function leerVersionPublicada() {
  if (!URL_VERSION) throw new Error('Esta plataforma no consulta version.json.')
  const limite = new AbortController()
  const reloj = setTimeout(() => limite.abort(), ESPERA_MS)
  try {
    const url = `${URL_VERSION}${URL_VERSION.includes('?') ? '&' : '?'}t=${Date.now()}`
    const r = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: limite.signal })
    if (!r.ok) throw new Error(`La versión publicada respondió ${r.status}.`)
    const v = normalizar(await r.json())
    if (!v) throw new Error('El version.json publicado no tiene el formato esperado.')
    return v
  } finally {
    clearTimeout(reloj)
  }
}

// Última versión publicada que se conoce (guardada en la consulta anterior): al abrir se puede
// avisar de ella sin esperar a la siguiente consulta. Una actualización obligatoria no se salta
// cerrando y reabriendo la app; una opcional respeta el «Más tarde» hasta el día siguiente.
export async function actualizacionConocida() {
  if (Platform.OS === 'ios') return null
  try {
    const guardada = normalizar(JSON.parse((await AsyncStorage.getItem(CLAVE_VERSION)) || 'null'))
    if (!guardada) return null
    const instalada = versionInstalada()
    if (guardada.versionCode <= instalada.codigo) return null
    const obligatoria = instalada.codigo < guardada.versionCodeMinimo
    if (!obligatoria) {
      try {
        const pospuesta = JSON.parse((await AsyncStorage.getItem(CLAVE_POSPUESTA)) || 'null')
        if (pospuesta?.versionCode === guardada.versionCode && Date.now() < Number(pospuesta.hasta)) return null
      } catch {
        // Una posposición ilegible no debe esconder la actualización.
      }
    }
    return { ...guardada, instalada: instalada.version || String(instalada.codigo), obligatoria }
  } catch {
    return null
  }
}

// Devuelve la actualización disponible o null. La consulta automática se calla ante cualquier
// error (sin red, servidor caído): la app sigue funcionando y, como no se guarda la hora de la
// consulta fallida, se reintenta en la siguiente apertura.
export async function revisarActualizacion({ forzar = false } = {}) {
  // La actualización publicada es una APK de Android; en iOS no hay nada que descargar.
  if (Platform.OS === 'ios' || !URL_VERSION) return null
  const ahora = Date.now()
  if (!forzar) {
    try {
      const anterior = Number(await AsyncStorage.getItem(CLAVE_CONSULTA))
      if (Number.isFinite(anterior) && ahora - anterior < CADA_MS) return null
    } catch {
      // Sin almacenamiento se consulta igual; no es motivo para no avisar.
    }
  }
  const instalada = versionInstalada()
  try {
    const publicada = await leerVersionPublicada()
    // Solo una consulta lograda cuenta como hecha: si falla, se reintenta en la siguiente
    // apertura o al volver al frente, no hasta dentro de 15 min.
    AsyncStorage.setItem(CLAVE_CONSULTA, String(ahora)).catch(() => {})
    if (publicada.versionCode <= instalada.codigo) {
      AsyncStorage.removeItem(CLAVE_VERSION).catch(() => {})
      return null
    }
    AsyncStorage.setItem(CLAVE_VERSION, JSON.stringify(publicada)).catch(() => {})
    const obligatoria = instalada.codigo < publicada.versionCodeMinimo
    if (!obligatoria) {
      try {
        const guardada = JSON.parse((await AsyncStorage.getItem(CLAVE_POSPUESTA)) || 'null')
        if (guardada?.versionCode === publicada.versionCode && ahora < Number(guardada.hasta)) return null
      } catch {
        // Una posposición ilegible no debe esconder la actualización.
      }
    }
    return { ...publicada, instalada: instalada.version || String(instalada.codigo), obligatoria }
  } catch {
    return null
  }
}

// «Más tarde»: vuelve a aparecer al día siguiente (00:00 local), solo para esa misma versión.
export async function posponerActualizacion(aviso) {
  const manana = new Date()
  manana.setDate(manana.getDate() + 1)
  manana.setHours(0, 0, 0, 0)
  await AsyncStorage.setItem(
    CLAVE_POSPUESTA,
    JSON.stringify({ versionCode: aviso.versionCode, hasta: manana.getTime() }),
  )
}

const MB = 1024 * 1024
// Margen sobre el tamaño de la APK: el instalador de Android también necesita espacio propio.
const MARGEN_BYTES = 50 * MB

// Versión de un nombre «nucleo-<version>.apk» como lista de números (null si no se entiende).
function partesVersion(texto) {
  const partes = String(texto ?? '').split('.').map((p) => Number.parseInt(p, 10))
  return partes.length && partes.every(Number.isFinite) ? partes : null
}
function comparar(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d) return d
  }
  return 0
}

// Al arrancar (solo Android): borra de la caché los nucleo-*.apk de una versión igual o menor a la
// instalada, que ya no sirven para nada. Una APK más nueva se deja: la descarga la reemplaza.
export async function limpiarApksViejas() {
  if (Platform.OS !== 'android') return
  try {
    const instalada = partesVersion(versionInstalada().version)
    if (!instalada) return
    for (const nombre of await FileSystem.readDirectoryAsync(FileSystem.cacheDirectory)) {
      const m = /^nucleo-(.+)\.apk$/.exec(nombre)
      const version = m && partesVersion(m[1])
      if (version && comparar(version, instalada) <= 0) {
        await FileSystem.deleteAsync(`${FileSystem.cacheDirectory}${nombre}`, { idempotent: true }).catch(() => {})
      }
    }
  } catch {
    // Limpiar la caché es un extra: nunca debe afectar al arranque.
  }
}

function tamanoLegible(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  return bytes >= 1024 * 1024 ? `${Math.round(bytes / (1024 * 1024))} MB` : `${Math.round(bytes / 1024)} KB`
}
export { tamanoLegible }

// Error con un mensaje pensado para la persona (los de red se cambian por uno claro).
function fallo(mensaje, extra) {
  const error = new Error(mensaje)
  error.propia = true
  return Object.assign(error, extra)
}

// Descarga y abre el instalador. `alProgreso` recibe 0..1. En web abre la página de descarga.
export async function instalarActualizacion(aviso, { alProgreso } = {}) {
  if (Platform.OS === 'web') {
    await Linking.openURL(PAGINA_DESCARGA)
    return { web: true }
  }
  if (Platform.OS !== 'android') {
    throw fallo('La actualización automática solo está disponible en Android.')
  }
  // Sin espacio, el error nativo de la descarga sería «revisa tu conexión»: se avisa antes y con el dato real.
  const libre = await FileSystem.getFreeDiskStorageAsync().catch(() => null)
  const necesario = (Number(aviso.tamano) || 0) + MARGEN_BYTES
  if (Number.isFinite(libre) && libre < necesario) {
    throw fallo(`Libera ${Math.ceil((necesario - libre) / MB)} MB para descargar la actualización.`)
  }
  const destino = `${FileSystem.cacheDirectory}nucleo-${aviso.version}.apk`
  await FileSystem.deleteAsync(destino, { idempotent: true }).catch(() => {})
  let uri
  try {
    const tarea = FileSystem.createDownloadResumable(aviso.apk, destino, {}, (p) => {
      if (p.totalBytesExpectedToWrite > 0) alProgreso?.(p.totalBytesWritten / p.totalBytesExpectedToWrite)
    })
    const r = await tarea.downloadAsync()
    if (!r || r.status !== 200 || !r.uri) throw fallo('La descarga no terminó bien.')
    uri = r.uri
    const info = await FileSystem.getInfoAsync(uri)
    if (!info.exists) throw fallo('La descarga quedó vacía.')
    if (Number.isFinite(aviso.tamano) && info.size !== aviso.tamano) {
      throw fallo('La descarga no coincide con el tamaño publicado.')
    }
    // sha256 del archivo completo con el digest nativo (expo-crypto): si no coincide, no se instala.
    const bytes = new Uint8Array(await new File(uri).arrayBuffer())
    const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes)
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
    if (hex !== aviso.sha256) throw fallo('La descarga no coincide con la versión publicada.')
    alProgreso?.(1)
  } catch (e) {
    await FileSystem.deleteAsync(destino, { idempotent: true }).catch(() => {})
    // Sin red, el error nativo viene en inglés y sin detalle útil: se muestra uno claro.
    throw e?.propia ? e : fallo('No se pudo descargar la actualización. Revisa tu conexión e inténtalo de nuevo.')
  }
  try {
    const contentUri = await FileSystem.getContentUriAsync(uri)
    // FLAG_GRANT_READ_URI_PERMISSION: el instalador de Android lee el APK por el FileProvider.
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      flags: 1,
      type: 'application/vnd.android.package-archive',
    })
  } catch {
    throw fallo('Android no abrió el instalador. Activa «Instalar apps desconocidas» para Núcleo.', { ajustes: true })
  }
  return { uri }
}

// Ajustes › Instalar apps desconocidas › Núcleo (Android 8+). Si el teléfono no lo acepta,
// se abre la pantalla general de ajustes de la app.
export async function abrirAjustesInstalacion() {
  if (Platform.OS !== 'android') return
  const paquete = `package:${Application.applicationId ?? 'com.nucleo.mobile'}`
  try {
    await IntentLauncher.startActivityAsync('android.settings.MANAGE_UNKNOWN_APP_SOURCES', { data: paquete })
  } catch {
    await Linking.openSettings().catch(() => {})
  }
}
