import nico240 from '../../assets/nico/nico-asoma-240.webp'
import nico320 from '../../assets/nico/nico-asoma-320.webp'
import nico460 from '../../assets/nico/nico-asoma-460.webp'
import nico620 from '../../assets/nico/nico-asoma-620.webp'
import nico724 from '../../assets/nico/nico-asoma.webp'

// GIF transparente de 1 px: con la pantalla angosta (≤1000 px) Nico está oculto y así no se descarga.
const VACIO = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

// Nico asomándose a propósito (acceso, recuperar y solicitar acceso): centrado en vertical y pegado al
// borde del panel, que lo tapa por la derecha. La imagen ya viene recortada para eso (su borde derecho
// pasa por el ojo); abajo se desvanece. Se ve la cabeza, la mano y el pecho. Mide el 70 % del alto de la
// ventana (entre 300 y 730 px, de 144 a 349 px de ancho) y menos si el lema necesita lugar;
// sizes dice 34vh para que srcSet elija según ese ancho y la densidad de pantalla.
export function NicoAsoma() {
  return (
    <div className="acceso__asoma" aria-hidden="true">
      <picture>
        <source media="(max-width: 1000px)" srcSet={VACIO} />
        <img
          className="acceso__nico"
          src={nico724}
          srcSet={`${nico240} 240w, ${nico320} 320w, ${nico460} 460w, ${nico620} 620w, ${nico724} 724w`}
          sizes="(min-height: 1043px) 349px, 34vh"
          width="724"
          height="1513"
          fetchPriority="high"
          alt=""
        />
      </picture>
    </div>
  )
}
