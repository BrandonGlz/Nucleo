import { useEffect, useRef, useState } from 'react'
import { Icon, Skeleton } from '../../design-system/componentes/index.js'
import { useSesion } from '../../context/SesionContext'
import claro240 from '../../assets/nico/nico-asoma-chat-claro-240.webp'
import claro420 from '../../assets/nico/nico-asoma-chat-claro-420.webp'
import oscuro240 from '../../assets/nico/nico-asoma-chat-oscuro-240.webp'
import oscuro420 from '../../assets/nico/nico-asoma-chat-oscuro-420.webp'
import { hora } from '../../utils/formato'
import { UNIDAD, VARIABLE } from '../../utils/convertir'
import { ObservadorTamano } from '../../design-system/componentes/core/nc-lib.js'

// Estado vacío del chat en la web principal: Nico asomándose, saludo, compositor protagonista, fila de
// alcance y estado, sugerencias y, al pie, la línea discreta de lecturas. La consola de Nico AI conserva su inicio de siempre.

// Nico asomándose, el mismo recorte del acceso de la app (Mobile/assets/nico-acceso-{claro,oscuro}.webp, 420×560):
// una variante por tema. Su borde plano queda sobre una repisa (la línea del CSS) y las manos caen sobre ella.
// Se usa en el estado vacío y en el «fantasma» que se desvanece al empezar la conversación.
const NICO = {
  claro: { chico: claro240, grande: claro420 },
  oscuro: { chico: oscuro240, grande: oscuro420 },
}
export function ImagenNico({ alTerminar }) {
  const { temaAplicado } = useSesion()
  const { chico, grande } = NICO[temaAplicado === 'dark' ? 'oscuro' : 'claro']
  return (
    <img
      onAnimationEnd={alTerminar}
      src={grande}
      srcSet={`${chico} 240w, ${grande} 420w`}
      sizes="(max-height: 760px) 100px, 180px"
      width="420"
      height="560"
      draggable={false}
      alt=""
    />
  )
}

// Últimas lecturas y alertas pendientes del dispositivo elegido, en una sola línea discreta.
export function ResumenLinea({ cargando, resumen }) {
  if (cargando) {
    return (
      <div className="ui-ia-linea" aria-busy="true" aria-label="Cargando resumen del equipo">
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} width={86} height={14} />
        ))}
      </div>
    )
  }
  const pendientes = resumen?.pendientes ?? 0
  return (
    <ul className="ui-ia-linea" aria-label="Resumen del equipo">
      {['TEMP', 'HUM', 'AIRE'].map((codigo) => {
        const lectura = resumen?.lecturas?.find((l) => l.variable === codigo)
        return (
          <li key={codigo} title={lectura ? `Última lectura a las ${hora(lectura.fecha_hora)}` : 'Sin lectura reciente'}>
            <Icon name={VARIABLE[codigo].icono} size={14} />
            <span>{VARIABLE[codigo].corta}</span>
            <strong className="ui-num">
              {lectura ? Number(lectura.valor).toFixed(VARIABLE[codigo].decimales) : '—'}
              {lectura ? <small> {UNIDAD[codigo]}</small> : null}
            </strong>
          </li>
        )
      })}
      <li className={pendientes ? 'is-pendiente' : undefined}>
        <Icon name="bell" size={14} />
        <strong className="ui-num">{pendientes}</strong>
        <span>{pendientes === 1 ? 'alerta pendiente' : 'alertas pendientes'}</span>
      </li>
    </ul>
  )
}

// `contenedor` es el elemento del chat y `alMedir` recibe dónde está Nico dentro de él: así, al empezar la
// conversación, el padre puede dejar un «fantasma» en el mismo lugar mientras se desvanece.
export function InicioPrincipal({
  contenedor,
  alMedir,
  saludo,
  resumen,
  compositor,
  controles,
  sugerencias,
  sugerenciasCargando = false,
  preguntar,
}) {
  const caja = useRef(null)
  // La entrada de Nico corre una sola vez: al terminar se quita su clase, así ningún re-render ni cambio de
  // layout (p. ej. al teclear en el compositor) la vuelve a disparar.
  const [entra, setEntra] = useState(true)
  // Efecto normal (no de layout): al montar, la referencia del contenedor se ata después de los efectos de sus hijos.
  useEffect(() => {
    const el = caja.current
    const raiz = contenedor.current
    if (!el || !raiz) return undefined
    const medir = () => {
      const a = el.getBoundingClientRect()
      const c = raiz.getBoundingClientRect()
      alMedir({ left: a.left - c.left, top: a.top - c.top, width: a.width, height: a.height })
    }
    medir()
    const obs = new ObservadorTamano(medir)
    obs.observe(el)
    obs.observe(raiz)
    return () => obs.disconnect()
  }, [contenedor, alMedir])
  return (
    <div className="ui-ia-vacio">
      <div className="ui-ia-vacio__centro">
        <div ref={caja} className={`ui-ia-heroe${entra ? ' is-entra' : ''}`} aria-hidden="true">
          <ImagenNico alTerminar={() => setEntra(false)} />
        </div>
        <h2 className="ui-ia-vacio__saludo">{saludo}</h2>
        <div className="ui-ia-vacio__compositor">
          {compositor}
          {controles}
        </div>
        {sugerenciasCargando ? (
          <ul
            className="ui-ia-tarjetas ui-ia-tarjetas--sugerencias"
            aria-busy="true"
            aria-label="Cargando sugerencias"
          >
            {[0, 1, 2, 3].map((i) => (
              <li key={i} aria-hidden="true">
                <div className="ui-ia-tarjeta-esqueleto">
                  <span className="ui-ia-tarjetas__titulo ui-ia-tarjetas__titulo--esqueleto">
                    <Skeleton variant="circle" width={14} />
                    <Skeleton width={`${46 + ((i * 9) % 20)}%`} height={12} />
                  </span>
                  <Skeleton width="88%" height={10} />
                  <Skeleton width={`${56 + ((i * 11) % 24)}%`} height={10} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="ui-ia-tarjetas ui-ia-tarjetas--sugerencias" aria-label="Sugerencias">
            {sugerencias.map((s) => (
              <li key={s.texto}>
                <button type="button" title={s.texto} aria-label={`${s.titulo}. ${s.texto}`} onClick={() => preguntar(s.texto)}>
                  <span className="ui-ia-tarjetas__titulo">
                    <Icon name={s.icono} size={14} />
                    <span>{s.titulo}</span>
                  </span>
                  <span className="ui-ia-tarjetas__texto">{s.texto}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {resumen}
      </div>
    </div>
  )
}
