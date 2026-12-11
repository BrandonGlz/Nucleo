import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useSesion } from '../context/SesionContext'
import { Button } from '../design-system/componentes/index.js'
import { useLatido } from '../hooks/useLatido'
import { alEntrarEnMantenimiento, enMantenimiento } from '../utils/mantenimiento'

// Va una vez en main.jsx: vigila el mantenimiento en toda la web (acceso y consolas incluidas).
export function AvisoMantenimiento() {
  const { usuario } = useSesion()
  useLatido(Boolean(usuario))
  return useSyncExternalStore(alEntrarEnMantenimiento, enMantenimiento) ? <Alerta /> : null
}

// Alerta que bloquea toda la web; la única salida es aceptar, que recarga.
function Alerta() {
  const boton = useRef(null)

  // El teclado se atiende antes que cualquier otra pantalla o modal de abajo (p. ej. el Enter de una
  // confirmación abierta): el foco no sale del botón y Escape no hace nada.
  useEffect(() => {
    const enfocar = () => boton.current?.focus()
    const alTeclear = (e) => {
      e.stopImmediatePropagation()
      if (e.key === 'Tab' || e.key === 'Escape') e.preventDefault()
      if (document.activeElement !== boton.current) {
        // La tecla iba para un campo de abajo: no se escribe ahí ni acepta por accidente.
        e.preventDefault()
        enfocar()
      }
    }
    const alEnfocar = (e) => {
      if (e.target === boton.current) return
      e.stopImmediatePropagation()
      enfocar()
    }
    enfocar()
    window.addEventListener('keydown', alTeclear, true)
    window.addEventListener('focusin', alEnfocar, true)
    return () => {
      window.removeEventListener('keydown', alTeclear, true)
      window.removeEventListener('focusin', alEnfocar, true)
    }
  }, [])

  return (
    <div
      className="ui-modal ui-modal--bloqueo"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="mantenimiento-titulo"
      aria-describedby="mantenimiento-texto"
      onMouseDown={(e) => !boton.current?.contains(e.target) && e.preventDefault()}
    >
      <div className="ui-modal__caja ui-modal__caja--chico">
        <div className="ui-modal__cabeza">
          <div>
            <h2 id="mantenimiento-titulo">Estamos en mantenimiento</h2>
            <p className="ui-muted" id="mantenimiento-texto">
              Estamos actualizando Núcleo. Acepta para recargar la página; volveremos en unos momentos.
            </p>
          </div>
        </div>
        <div className="ui-acciones ui-modal__acciones">
          <Button ref={boton} onClick={() => window.location.reload()}>
            Aceptar
          </Button>
        </div>
      </div>
    </div>
  )
}
