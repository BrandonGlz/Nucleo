import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '../../design-system/componentes/index.js'
import { DashboardReporte, ListaTarjetas } from './DashboardReporte'

// Ventana para armar un formato desde cero. La abren el panel de formatos y el asistente «Generar reporte»;
// `muestra` es el reporte cuyos datos se ven en la hoja y `alCrear` recibe el id del formato guardado.
export function EditorFormatoNuevo({ ed, areas, muestra, alCrear }) {
  const [nombre, setNombre] = useState('')
  const [guardando, setGuardando] = useState(false)
  const guardar = async () => {
    setGuardando(true)
    const id = await ed.crearFormato(nombre.trim())
    // Al crearlo, la ventana se cierra; si falla, sigue abierta con lo que se armó.
    if (id) alCrear?.(id)
    else setGuardando(false)
  }
  return (
    <div className="ui-modal" role="dialog" aria-modal="true" aria-label="Nuevo formato">
      <div className="ui-modal__caja ui-modal__caja--editor">
        <div className="ui-modal__cabeza-editor">
          <div className="ui-formato-nuevo__texto">
            <h2>Nuevo formato</h2>
            <p className="ui-muted">
              Elige las tarjetas, sus gráficas y sus datos.
              {muestra && ` La hoja de la derecha usa los datos de «${muestra.titulo ?? muestra.cifras?.titulo}» como muestra.`}
            </p>
          </div>
          <label className="nc-field ui-formato-nombre">
            <span className="nc-field__label">Nombre del formato</span>
            <span className="nc-input">
              <input autoFocus value={nombre} placeholder="p. ej. Resumen para dirección" onChange={(e) => setNombre(e.target.value)} />
            </span>
          </label>
          <Button variant="ghost" onClick={ed.restablecer}>
            <RotateCcw size={16} /> Restablecer
          </Button>
          <Button variant="secondary" onClick={ed.cancelar}>Volver</Button>
          <Button icon="circle-check" disabled={!nombre.trim() || guardando} onClick={guardar}>
            {guardando ? 'Guardando…' : 'Guardar formato'}
          </Button>
        </div>
        <div className="ui-modal__editor">
          <div className="ui-modal__tarjetas">
            <ListaTarjetas ed={ed} areas={areas} r={muestra} />
          </div>
          <div className="ui-visor nc-scroll">{muestra && <DashboardReporte r={muestra} areas={areas} ed={ed} />}</div>
        </div>
      </div>
    </div>
  )
}
