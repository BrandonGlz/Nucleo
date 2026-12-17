import { useLayoutEffect } from 'react'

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

// `ref`: el contenedor del módulo (`<main>`); `clave`: cambia al abrir otro módulo (la ruta).
export function useAperturaQuieta(ref, clave) {
  useLayoutEffect(() => {
    const raiz = ref.current
    if (!raiz || typeof raiz.getAnimations !== 'function') return undefined
    let activo = true
    let cuadro = 0
    let quietos = 0
    const inicio = performance.now()
    // React monta el contenido nuevo antes del siguiente cuadro: el observador lo alcanza antes de pintarse.
    const observador = new MutationObserver(() => terminarEntradas(raiz))
    const soltar = () => {
      activo = false
      observador.disconnect()
      cancelAnimationFrame(cuadro)
    }
    const revisar = () => {
      if (!activo) return
      terminarEntradas(raiz)
      quietos = raiz.querySelector(CARGANDO) ? 0 : quietos + 1
      if (quietos >= CUADROS_QUIETO || performance.now() - inicio > TOPE_MS) soltar()
      else cuadro = requestAnimationFrame(revisar)
    }
    terminarEntradas(raiz)
    observador.observe(raiz, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
    cuadro = requestAnimationFrame(revisar)
    return soltar
  }, [ref, clave])
}
