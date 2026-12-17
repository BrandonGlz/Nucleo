import { LogoMark, Skeleton } from '../design-system/componentes/index.js'

// Tarjeta oscura de cifras clave que abre cada pantalla (clase nc-ink).
// principal: { etiqueta, valor, unidad, titulo, sub, tonoValor, tonoUnidad, tonoSub }
// barra: { desde, ancho, marca } en porcentaje · cifras: [{ etiqueta, valor, unidad, sub, tono }]
// controles: nodo opcional que afecta solo a la banda (p. ej. la variable); va antes de la etiqueta.
// Los tonos son verde, advertencia, peligro, tenue, apagado o claro.
// cargando: mientras llegan los datos cada cifra es un esqueleto del tamaño de la final (mismo número de
// columnas que pasa la página), en lugar de «—» o «--.-» que luego cambian de golpe.
const tono = (t) => (t ? `tono-${t}` : undefined)

function CifrasCargando({ principal, barra, cifras, controles }) {
  return (
    <section className="nc-ink is-cargando" data-theme="dark" aria-label="Cifras clave" aria-busy="true">
      <div className="nc-ink__principal">
        {controles && <div className="nc-ink__controles">{controles}</div>}
        <span className="ui-eyebrow">{principal.etiqueta}</span>
        <Skeleton width={150} height={44} className="nc-ink__esqueleto-valor" />
        {barra && <Skeleton width="100%" height={6} className="nc-ink__esqueleto-barra" />}
        <Skeleton width={190} height={12} />
      </div>
      <div style={{ flex: 1 }} />
      {cifras.map((c, i) => (
        <div key={c.etiqueta ?? i} className="nc-ink__cifra">
          <Skeleton width={72} height={10} />
          <Skeleton width={64} height={26} className="nc-ink__esqueleto-cifra" />
          <Skeleton width={90} height={10} />
        </div>
      ))}
    </section>
  )
}

export function CifrasClave({ principal, barra, cifras = [], controles, cargando = false }) {
  if (cargando) return <CifrasCargando principal={principal} barra={barra} cifras={cifras} controles={controles} />
  return (
    <section className="nc-ink" data-theme="dark" aria-label="Cifras clave">
      <div className="nc-ink__deco" style={{ right: -180, top: -250, width: 480, height: 480 }} />
      <div className="nc-ink__deco" style={{ right: -100, top: -170, width: 320, height: 320 }} />
      <div className="nc-ink__deco" style={{ right: -50, bottom: -70, border: 0, opacity: 0.16 }}>
        <LogoMark tone="verde" size={180} />
      </div>

      <div className="nc-ink__principal">
        {controles && <div className="nc-ink__controles">{controles}</div>}
        <span className="ui-eyebrow">{principal.etiqueta}</span>
        {principal.valor != null && (
          <div className={`nc-ink__valor ${tono(principal.tonoValor) ?? ''}`}>
            {principal.valor}
            {principal.unidad && (
              <span className={`nc-ink__unidad ${tono(principal.tonoUnidad) ?? ''}`}> {principal.unidad}</span>
            )}
          </div>
        )}
        {principal.titulo && <div className="nc-ink__titulo">{principal.titulo}</div>}
        {barra && (
          <div className="nc-ink__barra">
            <div className="nc-ink__banda" style={{ left: `${barra.desde}%`, width: `${barra.ancho}%` }} />
            <div className="nc-ink__marca" style={{ left: `${barra.marca}%` }} />
          </div>
        )}
        {principal.sub && <span className={`nc-ink__sub ${tono(principal.tonoSub) ?? ''}`}>{principal.sub}</span>}
      </div>

      <div style={{ flex: 1 }} />
      {cifras.map((c) => (
        <div key={c.etiqueta} className="nc-ink__cifra">
          <span className="ui-eyebrow">{c.etiqueta}</span>
          <div className={`nc-ink__cifra-valor ${tono(c.tono) ?? ''}`}>
            {c.valor}
            {c.unidad && <span className="nc-ink__cifra-unidad"> {c.unidad}</span>}
          </div>
          {c.sub && <span className="nc-ink__cifra-sub">{c.sub}</span>}
        </div>
      ))}
    </section>
  )
}
