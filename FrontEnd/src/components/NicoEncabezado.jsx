import { useNico } from '../context/NicoContext'
import { useSalida } from '../hooks/useSalida'
import caraNico from '../assets/nico/nico-cara.webp'

// Nico en el encabezado de la web de escritorio (>900 px), a la izquierda de la campana: el mismo
// círculo con su cara y de la misma medida que la campana. Solo aparece cuando hay una conversación
// con Nico fuera de su pantalla (respondiendo, respuesta lista o error; el motivo lo decide
// `NicoProvider`) y no deja hueco sin motivo. «Respondiendo» lleva un anillo que respira; «lista» un
// punto verde y «error» uno ámbar en la esquina. El texto corto sale en un globo chico y discreto debajo, pegado al ícono, que se oculta
// solo a los 6 s, y también va en el `aria-label`. Tocarlo abre el chat en esa conversación. En las
// consolas (sin `NicoProvider`) y en la web chica (burbuja flotante) no se pinta.
export function NicoEncabezado() {
  const nico = useNico()
  const { visible = false, globoAbierto = false } = nico ?? {}
  const { montado, saliendo } = useSalida(visible)
  const salidaGlobo = useSalida(globoAbierto)

  if (!nico || nico.movil || !nico.permitida || !montado) return null
  const { actual, textoGlobo, etiqueta, abrir } = nico
  const estado = actual?.tipo === 'curso' ? 'curso' : actual?.fallo ? 'error' : 'lista'

  return (
    <span className={`ui-nico-cabecera${saliendo ? ' is-saliendo' : ''}`}>
      <button
        type="button"
        className={`nc-iconbtn nc-iconbtn--secondary ui-nico-cabecera__boton ui-nico-cabecera__boton--${estado}`}
        aria-label={etiqueta}
        title={etiqueta}
        onClick={abrir}
      >
        <img src={caraNico} alt="" aria-hidden="true" />
        {estado !== 'curso' && <span className="ui-nico-cabecera__punto" aria-hidden="true" />}
      </button>
      {/* Región viva con el globo: el lector de pantalla anuncia el motivo cuando aparece. */}
      <span className="ui-nico-cabecera__zona" aria-live="polite">
        {salidaGlobo.montado && (
          <button
            type="button"
            className={`ui-nico-cabecera__globo${salidaGlobo.saliendo || saliendo ? ' is-saliendo' : ''}`}
            aria-label={`${textoGlobo}. Abrir Nico AI`}
            title={textoGlobo}
            onClick={abrir}
          >
            {textoGlobo}
          </button>
        )}
      </span>
    </span>
  )
}
