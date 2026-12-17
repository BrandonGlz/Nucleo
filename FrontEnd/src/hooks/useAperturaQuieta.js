import { useLayoutEffect } from 'react'
import { hayCargasVisibles } from './useDatos'

// Al abrir un módulo no hay animaciones de entrada: mientras carga se ve su esqueleto y lo que llega
// aparece ya en su lugar (decisión del usuario, 2026-12-16, como en TMO). El movimiento queda para lo
// que pasa dentro del módulo ya abierto: filas que llegan al filtrar, pestañas, menús, ventanas…
//
// Cómo: desde que cambia la ruta, cada animación CSS de entrada que nace dentro de `<main>` se termina en
// el acto (Animation.finish(): se pinta ya en su estado final y no se repite). Se deja de hacer cuando el
// módulo se asienta: ningún esqueleto a la vista durante unos cuadros seguidos (o pasado un tope).
// El brillo de los esqueletos (animación infinita) y las transiciones no se tocan.
const CARGANDO = '.nc-skel, .ui-cargando-seccion, [aria-busy="true"][aria-label^="Cargando"]'
const CUADROS_QUIETO = 3
const TOPE_MS = 5000

const terminarEntradas = (raiz) => {
  for (const animacion of raiz.getAnimations({ subtree: true })) {
    if (typeof CSSAnimation !== 'undefined' && !(animacion instanceof CSSAnimation)) continue
    if (animacion.effect?.getTiming().iterations === Infinity) continue
    if (animacion.playState !== 'finished') animacion.finish()
  }
}

// Lo que reemplaza a un esqueleto entra con un fundido corto (solo opacidad, como `useAparece` de TMO):
// sin desplazamientos ni escalonados, así no se ve un corte seco y el contenido está completo en ~180 ms.
// Solo si el módulo pasó por una espera; con caché aparece de una vez. Es una animación de WAAPI, no
// CSS, así que terminarEntradas no la corta.
const FUNDIDO = { duration: 180, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
const esEspera = (n) => n.nodeType === 1 && (n.matches(CARGANDO) || Boolean(n.querySelector(CARGANDO)))
const fundir = (registros) => {
  const vistos = new Set()
  for (const r of registros) {
    for (const n of r.addedNodes) {
      if (n.nodeType !== 1 || vistos.has(n) || esEspera(n) || typeof n.animate !== 'function') continue
      vistos.add(n)
      n.animate([{ opacity: 0 }, { opacity: 1 }], FUNDIDO)
    }
  }
}

// `ref`: el contenedor del módulo (`<main>`); `clave`: cambia al abrir otro módulo (la ruta).
export function useAperturaQuieta(ref, clave) {
  useLayoutEffect(() => {
    const raiz = ref.current
    if (!raiz || typeof raiz.getAnimations !== 'function') return undefined
    let activo = true
    let cuadro = 0
    let quietos = 0
    const inicio = performance.now()
    const suave = !matchMedia('(prefers-reduced-motion: reduce)').matches
    let vioEspera = Boolean(raiz.querySelector(CARGANDO))
    // React monta el contenido nuevo antes del siguiente cuadro: el observador lo alcanza antes de pintarse.
    const observador = new MutationObserver((registros) => {
      terminarEntradas(raiz)
      if (!vioEspera) vioEspera = registros.some((r) => [...r.removedNodes].some(esEspera)) || Boolean(raiz.querySelector(CARGANDO))
      if (vioEspera && suave) fundir(registros)
    })
    const soltar = () => {
      activo = false
      observador.disconnect()
      cancelAnimationFrame(cuadro)
    }
    const revisar = () => {
      if (!activo) return
      terminarEntradas(raiz)
      const esperando = Boolean(raiz.querySelector(CARGANDO))
      if (esperando) vioEspera = true
      // Asentado: ningún esqueleto a la vista y ninguna carga con esqueleto en curso (un módulo sin
      // esqueleto propio no lo suelta antes de que lleguen sus datos).
      quietos = esperando || hayCargasVisibles() ? 0 : quietos + 1
      if (quietos >= CUADROS_QUIETO || performance.now() - inicio > TOPE_MS) soltar()
      else cuadro = requestAnimationFrame(revisar)
    }
    terminarEntradas(raiz)
    observador.observe(raiz, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
    cuadro = requestAnimationFrame(revisar)
    return soltar
  }, [ref, clave])
}
