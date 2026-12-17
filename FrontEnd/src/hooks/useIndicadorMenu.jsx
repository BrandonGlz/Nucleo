import { useEffect, useState } from 'react'
import { useIndicadorDeslizante, estiloIndicador } from '../design-system/componentes/core/useIndicadorDeslizante.js'

// Píldora verde del menú lateral (web y consolas) que se desliza del módulo anterior al nuevo, también
// entre grupos. Reutiliza el indicador de las pestañas: mide el ítem activo dentro del <nav> (offsetLeft/Top
// y su tamaño) y vuelve a medir al cambiar de ruta, al contraer o expandir el menú, en el cajón móvil, al
// cambiar los ítems por rol y cuando cambia el tamaño del menú o de un ítem. La primera vez aparece en su
// lugar; sin ítem activo (Mi perfil, Notificaciones) se desvanece y vuelve desde el último lugar.
//   deps: cuándo volver a medir (ruta, compacto, móvil, lista de rutas visibles).
// Devuelve `caja` (ref del <nav>), `clase` (para el <nav>) e `indicador` (elemento a poner dentro del <nav>).
export function useIndicadorMenu(deps) {
  const { caja, medida, deslizar } = useIndicadorDeslizante('.nc-navitem.is-active', '.nc-navitem', deps)
  // Última posición conocida: al quedar sin ítem activo la píldora sale con opacidad desde ahí.
  const [ultima, setUltima] = useState(null)
  if (medida && medida !== ultima) setUltima(medida)
  const m = medida || ultima

  // Mientras la píldora cruza un título de grupo, ese título pasa a --accent-contrast (clase «is-cruzado»)
  // para que se lea sobre el verde: se sigue la posición real de la píldora cuadro a cuadro durante el
  // deslizamiento y al terminar se quita la clase. Con «reducir movimiento» no hay cruce.
  useEffect(() => {
    const nav = caja.current
    const ind = nav?.querySelector('.ui-menu-indicador')
    if (!medida || !deslizar || !ind || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    const titulos = [...nav.querySelectorAll('.nc-sidebar__section')]
    const inicio = performance.now()
    let id = 0
    const cuadro = () => {
      // Sigue mientras dure la transición de la píldora (con un tope de 2 s por seguridad).
      const moviendo = ind.getAnimations().length > 0 && performance.now() - inicio < 2000
      const r = ind.getBoundingClientRect()
      titulos.forEach((t) => {
        const q = t.getBoundingClientRect()
        // Cambia cuando la píldora cubre el centro del título: así la mayor parte del texto queda sobre el verde.
        const centro = (q.top + q.bottom) / 2
        const encima = q.height > 1 && centro > r.top && centro < r.bottom
        t.classList.toggle('is-cruzado', moviendo && encima)
      })
      if (moviendo || performance.now() - inicio < 50) id = requestAnimationFrame(cuadro)
    }
    id = requestAnimationFrame(cuadro)
    return () => {
      cancelAnimationFrame(id)
      titulos.forEach((t) => t.classList.remove('is-cruzado'))
    }
  }, [caja, medida, deslizar])

  const indicador = m ? (
    <span
      className={`ui-menu-indicador${deslizar ? ' is-deslizando' : ''}${medida ? '' : ' is-oculto'}`}
      aria-hidden="true"
      style={{ ...estiloIndicador(m), '--indicador-x': `${m.x}px` }}
    />
  ) : null
  return { caja, clase: medida ? ' con-indicador' : '', indicador }
}
