// Recargar solo cuando el servidor puede responder: sin red, `location.reload()` deja al usuario
// en la página de error del navegador y se pierde la tarjeta de la app. Se comprueba el index con
// `no-store` y un tiempo máximo; si no hay red o no responde, el error boundary sigue visible.
export async function servidorResponde() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
  const control = new AbortController()
  const reloj = setTimeout(() => control.abort(), 4000)
  try {
    const url = new URL('/', window.location.origin)
    url.searchParams.set('comprobar', String(Date.now()))
    const respuesta = await fetch(url, {
      cache: 'no-store',
      headers: { Accept: 'text/html' },
      signal: control.signal,
    })
    const tipo = respuesta.headers.get('content-type') || ''
    return respuesta.ok && (!tipo || tipo.includes('text/html'))
  } catch {
    return false
  } finally {
    clearTimeout(reloj)
  }
}

export async function recargarSiHayRed() {
  if (!(await servidorResponde())) return false
  window.location.reload()
  return true
}
