import { useEffect, useRef } from 'react'
import { useNico } from '../context/NicoContext'
import { useSalida } from '../hooks/useSalida'
import caraNico from '../assets/nico/nico-cara.webp'

// La pregunta vive en el contexto de Nico; AgentePage la importa desde aquí.
export { PREGUNTA_ALERTAS } from '../context/NicoContext'

// Burbuja flotante de Nico AI en la web chica (≤900 px, también instalada como PWA), abajo a la
// derecha: la cara de Nico en un círculo, igual que en la app. Solo aparece con motivo: una
// respuesta de Nico lista sin ver o en curso, un aviso de Nico sin leer o alertas pendientes. Al
// aparecer por un motivo nuevo muestra junto a ella un globo corto con él, que se oculta solo a los
// 6 s o al tocarlo. Tocar la burbuja o el globo abre Nico: la respuesta pendiente, el aviso (que se
// da por leído) o el resumen de alertas. El contador es el de alertas pendientes del menú. Se
// oculta en la pantalla de Nico, con el cajón del menú abierto, con un modal y para quien no tiene
// organización o acceso. Entra y sale con una escala corta. En escritorio no existe: ahí Nico va en
// el encabezado (`NicoEncabezado`). El estado lo lleva `NicoProvider`.
//
// No debe tapar controles: (1) la página reserva espacio al final de sus listas (global.css);
// (2) si la burbuja cae sobre un control fijo (zoom de la hoja, barra de botones al pie…) se sube
// hasta quedar encima de él (`--nico-sube`, medido aquí; una página con una barra fija que ya sabe
// su alto puede además subir `--reserva-inferior`, que se suma); (3) el globo no se muestra encima
// de un botón de acción ni de un campo: se oculta mientras lo cubra.
const MARGEN = 8 // aire entre la burbuja y el control que esquiva
const SUBE_MAX = 260
const INTERACTIVO = 'button, a[href], input, select, textarea, [role="button"], [role="tab"]'
// Botón o campo de acción (no una fila de lista, que es alta): bajo el globo no debe quedar ninguno.
const ACCION = 'button, input, select, textarea, [role="button"]'
const TECHO_ACCION = 52
const CAMPO = 'input, select, textarea'

// Elementos de la página (no de Nico) bajo los puntos de `r`.
function debajoDe(r, propio) {
  const puntos = []
  const fx = [0.08, 0.5, 0.92]
  const fy = [0.12, 0.5, 0.88]
  for (const y of fy) for (const x of fx) puntos.push([r.left + r.width * x, r.top + r.height * y])
  const vistos = new Set()
  for (const [x, y] of puntos) {
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) continue
    for (const el of document.elementsFromPoint(x, y)) if (!propio(el)) vistos.add(el)
  }
  return [...vistos]
}

// Lo que la burbuja no debe tapar bajo ella: el ancestro fijo (o flotante) de `el` si es compacto
// (una barra o un control suelto, no un contenedor de media pantalla) o, en el flujo de la página, un
// botón con texto (`.nc-btn`: «Guardar», «Cancelar»…). Las filas de las listas no cuentan: pasan
// bajo la burbuja al desplazarse y ahí la página ya reserva espacio al final.
function fijoDe(el) {
  const boton = el.closest('.nc-btn')
  if (boton) {
    const b = boton.getBoundingClientRect()
    if (b.height <= 64) return b
  }
  for (let p = el; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const st = getComputedStyle(p)
    const flota = st.position === 'fixed' || st.position === 'sticky' || (st.position === 'absolute' && Number(st.zIndex) > 0)
    if (!flota) continue
    const b = p.getBoundingClientRect()
    if (b.height > 220 || b.width < 1 || !p.querySelector(INTERACTIVO)) continue
    return b
  }
  return null
}

function useEsquivarControles(activa, burbuja, zona, globo) {
  useEffect(() => {
    if (!activa) return undefined
    let sube = 0
    let raf = 0
    const propio = (el) => el.closest('.ui-nico-burbuja, .ui-nico-globo-zona')
    const medir = () => {
      raf = 0
      const b = burbuja.current
      const z = zona.current
      if (!b || !z) return
      const caja = b.getBoundingClientRect()
      const base = z.getBoundingClientRect() // misma línea de fondo que la burbuja, sin la escala de su animación
      if (!base.height) return
      const fondoBase = base.bottom + sube // dónde quedaría sin subirla
      let nueva = 0
      for (let i = 0; i < 4; i += 1) {
        const r = { left: caja.left, width: caja.width, height: 48, top: fondoBase - nueva - 48 }
        let tope = null
        for (const el of debajoDe(r, propio)) {
          const f = fijoDe(el)
          if (f && (tope === null || f.top < tope)) tope = f.top
        }
        if (tope === null) break
        const salto = fondoBase - (tope - MARGEN) // fondo de la burbuja ≤ tope − margen
        if (salto <= nueva) break
        nueva = Math.min(salto, SUBE_MAX)
      }
      if (Math.abs(nueva - sube) >= 4 || (nueva === 0 && sube !== 0)) {
        sube = nueva
        b.style.setProperty('--nico-sube', `${nueva}px`)
        z.style.setProperty('--nico-sube', `${nueva}px`)
      }
      // El globo (si está) no se muestra cuando la burbuja tuvo que subir por un control o cuando cubriría
      // un botón de acción o un campo (un campo de texto cuenta aunque sea alto): queda solo el círculo.
      const g = globo.current
      if (g) {
        const rg = g.getBoundingClientRect()
        const cubre = rg.width > 0 && debajoDe(rg, propio).some((el) => {
          const c = el.closest(ACCION)
          if (!c || c.closest('.ui-item--boton')) return false
          if (c.matches(CAMPO) || c === document.activeElement) return true
          return c.getBoundingClientRect().height <= TECHO_ACCION
        })
        const campoEnfocado = Boolean(document.activeElement?.matches?.(CAMPO))
        z.classList.toggle('is-globo-oculto', cubre || sube > 0 || campoEnfocado)
      }
    }
    const pedir = () => {
      if (!raf) raf = requestAnimationFrame(medir)
    }
    // Sin reloj: se vuelve a medir cuando cambia el DOM o el tamaño de la página, al desplazar y al
    // terminar una transición; todo pasa por un solo requestAnimationFrame por cuadro.
    const cambio = new MutationObserver(pedir)
    cambio.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'open'] })
    const tamano = new ResizeObserver(pedir)
    tamano.observe(document.body)
    const principal = document.querySelector('.app__main')
    if (principal) tamano.observe(principal)
    window.addEventListener('scroll', pedir, { capture: true, passive: true })
    window.addEventListener('resize', pedir)
    document.addEventListener('transitionend', pedir, true)
    document.addEventListener('animationend', pedir, true)
    document.addEventListener('focusin', pedir)
    document.addEventListener('focusout', pedir)
    pedir()
    return () => {
      cambio.disconnect()
      tamano.disconnect()
      window.removeEventListener('scroll', pedir, { capture: true })
      window.removeEventListener('resize', pedir)
      document.removeEventListener('transitionend', pedir, true)
      document.removeEventListener('animationend', pedir, true)
      document.removeEventListener('focusin', pedir)
      document.removeEventListener('focusout', pedir)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [activa, burbuja, zona, globo])
}

export function BurbujaNico() {
  const nico = useNico()
  const { visible = false, globoAbierto = false } = nico ?? {}
  const { montado, saliendo } = useSalida(visible)
  const salidaGlobo = useSalida(globoAbierto)
  const burbuja = useRef(null)
  const zona = useRef(null)
  const globo = useRef(null)
  useEsquivarControles(Boolean(nico?.movil && nico.permitida && montado), burbuja, zona, globo)

  if (!nico?.movil || !nico.permitida) return null
  const { textoGlobo, total, etiqueta, abrir } = nico

  return (
    <>
      {/* Región viva siempre presente (vacía sin globo) para que el lector anuncie el globo al salir. */}
      <div ref={zona} className="ui-nico-globo-zona" aria-live="polite">
        {montado && salidaGlobo.montado && (
          <button
            ref={globo}
            type="button"
            className={`ui-nico-globo${salidaGlobo.saliendo || saliendo ? ' is-saliendo' : ''}`}
            aria-label={`${textoGlobo}. Abrir Nico AI`}
            onClick={abrir}
          >
            {textoGlobo}
          </button>
        )}
      </div>
      {montado && (
        <button
          ref={burbuja}
          type="button"
          className={`ui-nico-burbuja${saliendo ? ' is-saliendo' : ''}`}
          aria-label={etiqueta}
          title={etiqueta}
          onClick={abrir}
        >
          <img src={caraNico} alt="" aria-hidden="true" />
          {total > 0 && (
            <span className="ui-nico-burbuja__contador" aria-hidden="true">
              {total > 99 ? '99+' : total}
            </span>
          )}
        </button>
      )}
    </>
  )
}
