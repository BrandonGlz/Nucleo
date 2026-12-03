/*
 * Service worker de Núcleo. Guarda solo el armazón de la web (index, assets e íconos) para
 * abrirla sin red y mostrar la tarjeta «Sin conexión» que ya existe en las pantallas.
 *
 * Nunca guarda /api/, /ws/, /admin/ ni /static/: los datos de la app siempre vienen del servidor
 * (decisión del usuario, 2026-12-02: sin datos viejos). El armazón se toma de la red primero, así
 * un deploy nuevo entra sin bucles y sin dejar la web en blanco; los assets llevan hash en el
 * nombre y pueden venir de la caché.
 */
const VERSION = '__NUCLEO_VERSION__'
const TS = __NUCLEO_TS__
const ASSETS = __NUCLEO_ASSETS__
const CACHE = `nucleo-armazon-${TS}-${VERSION}`
const BASE = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icono-192.png',
  '/icono-512.png',
  '/icono-maskable-512.png',
  '/apple-touch-icon.png',
]
// Rutas que no son el armazón: se piden siempre a la red y la caché del navegador no las toca.
const DATOS = /^\/(api|ws|admin|static|latido)(\/|$)/
const ESTATICO = /\.(png|svg|ico|webmanifest|css|js|woff2)$/

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      // allSettled: si un ícono falta, el armazón igual queda instalado.
      await Promise.allSettled(BASE.concat(ASSETS).map((url) => cache.add(url)))
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    (async () => {
      // Se conserva la versión anterior: si un cliente viejo sigue controlando una pestaña,
      // su caché sigue ahí y puede abrir el armazón sin red mientras se actualiza. Las más
      // viejas se borran.
      const nuestras = (await caches.keys()).filter((nombre) => nombre.startsWith('nucleo-armazon-'))
      const marca = (nombre) => Number(nombre.split('-')[2]) || 0
      nuestras.sort((a, b) => marca(b) - marca(a))
      const conservar = new Set([CACHE, ...nuestras.filter((nombre) => nombre !== CACHE).slice(0, 1)])
      await Promise.all(nuestras.filter((nombre) => !conservar.has(nombre)).map((nombre) => caches.delete(nombre)))
      await self.clients.claim()
    })(),
  )
})

const guardar = async (clave, respuesta) => {
  if (!respuesta || !respuesta.ok) return
  const cache = await caches.open(CACHE)
  await cache.put(clave, respuesta.clone())
}

// El armazón para una navegación sin red: el de esta versión o, si un cliente viejo perdió su
// caché durante la actualización, el de la versión anterior que se conserva.
const abrirArmazon = async () => {
  const propio = await caches.match('/')
  if (propio) return propio
  for (const nombre of await caches.keys()) {
    if (!nombre.startsWith('nucleo-armazon-')) continue
    const respaldo = await (await caches.open(nombre)).match('/')
    if (respaldo) return respaldo
  }
  return Response.error()
}

self.addEventListener('fetch', (evento) => {
  const solicitud = evento.request
  if (solicitud.method !== 'GET' || solicitud.headers.has('range')) return
  const url = new URL(solicitud.url)
  if (url.origin !== self.location.origin || DATOS.test(url.pathname)) return
  // `servidorResponde()` (utils/recarga.js) comprueba el index sin caché: debe ir a la red.
  // Una recarga normal del navegador sí pasa por aquí: red primero y armazón guardado si no hay.
  if (solicitud.cache === 'no-store') return

  if (solicitud.mode === 'navigate') {
    evento.respondWith(
      (async () => {
        try {
          const respuesta = await fetch(solicitud)
          // La copia se guarda como «/»: es el mismo index para cualquier ruta de la SPA.
          await guardar('/', respuesta)
          return respuesta
        } catch {
          return abrirArmazon()
        }
      })(),
    )
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    evento.respondWith(
      (async () => {
        const guardada = await caches.match(solicitud)
        if (guardada) return guardada
        const respuesta = await fetch(solicitud)
        await guardar(solicitud, respuesta)
        return respuesta
      })(),
    )
    return
  }

  if (ESTATICO.test(url.pathname)) {
    evento.respondWith(
      (async () => {
        try {
          const respuesta = await fetch(solicitud)
          await guardar(solicitud, respuesta)
          return respuesta
        } catch {
          return (await caches.match(solicitud)) || Response.error()
        }
      })(),
    )
  }
})
