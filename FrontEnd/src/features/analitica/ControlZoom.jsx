import { IconButton } from '../../design-system/componentes/index.js'
import { ZOOM_MAX, ZOOM_MIN, ZOOM_PASO, ajustarZoom } from './zoom'

// − 100 % +: clic en el porcentaje vuelve a 100 % (ajustado a la pantalla). Ctrl + rueda también.
export function ControlZoom({ zoom, alCambiar, className = '' }) {
  return (
    <div className={`ui-editor__zoom ${className}`.trim()} role="group" aria-label="Zoom del lienzo">
      <IconButton icon="minus" label="Alejar" variant="ghost" size="sm" disabled={zoom <= ZOOM_MIN} onClick={() => alCambiar(ajustarZoom(zoom, -ZOOM_PASO))} />
      <button type="button" className="ui-editor__zoom-valor" title="Ajustar a la pantalla" onClick={() => alCambiar(1)}>
        {Math.round(zoom * 100)} %
      </button>
      <IconButton icon="plus" label="Acercar" variant="ghost" size="sm" disabled={zoom >= ZOOM_MAX} onClick={() => alCambiar(ajustarZoom(zoom, ZOOM_PASO))} />
    </div>
  )
}
