import nico240 from '../../assets/nico/nico-asoma-240.webp'
import nico320 from '../../assets/nico/nico-asoma-320.webp'
import nico460 from '../../assets/nico/nico-asoma-460.webp'
import nico620 from '../../assets/nico/nico-asoma-620.webp'
import nico724 from '../../assets/nico/nico-asoma.webp'

// GIF transparente de 1 px: en móvil (≤900 px) el anillo está oculto y así no se descarga a Nico.
const VACIO = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

// Anillo con Nico asomándose detrás del panel (acceso, recuperar y solicitar acceso). Nico mide el 84 % del
// alto del anillo, que es como mucho 64vh o 760 px: se ve de 25.7vh de ancho, sin pasar de 306 px
// (menos si la ventana es angosta). sizes dice 25vh para que de 901 a 1440 px de ancho, donde el lema
// angosta el anillo, no se baje una variante de más; srcSet elige según ese ancho y la densidad de
// pantalla, y la original (724) queda para densidad ≥ 2.5.
export function NicoAsoma() {
  return (
    <div className="acceso__anillo" aria-hidden="true">
      <picture>
        <source media="(max-width: 900px)" srcSet={VACIO} />
        <img
          className="acceso__nico"
          src={nico724}
          srcSet={`${nico240} 240w, ${nico320} 320w, ${nico460} 460w, ${nico620} 620w, ${nico724} 724w`}
          sizes="(min-height: 1188px) 306px, 25vh"
          width="724"
          height="1513"
          fetchPriority="high"
          alt=""
        />
      </picture>
    </div>
  )
}
