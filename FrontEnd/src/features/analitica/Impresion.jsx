import { forwardRef } from 'react'
import { LogoMark } from '../../design-system/componentes/index.js'
import { Tarjeta } from './Tarjeta'
import { PALETA } from './colores'
import { espaciosDe, razonDe } from './apariencia'

// 7.8 · Cabecera de las descargas y del correo: marca, organización, tablero, página,
// periodo y filtros activos. Se usa igual en la impresión (PDF) y en la captura PNG.
function CabeceraExportacion({ organizacion, tablero, pagina, indice, total, periodo, filtros }) {
  return (
    <header className="ui-analitica__cabecera-exportacion">
      <div className="ui-analitica__cabecera-marca">
        <LogoMark size={22} />
        <span>Núcleo</span>
      </div>
      <div className="ui-analitica__cabecera-texto">
        <strong>{tablero}</strong>
        <span>{organizacion || 'Organización'} · Página {indice} de {total} · {pagina.nombre}</span>
      </div>
      <div className="ui-analitica__cabecera-meta">
        <span>{periodo}</span>
        {filtros ? <span>{filtros}</span> : null}
      </div>
    </header>
  )
}

export const Impresion = forwardRef(function Impresion(
  { paginas, tablero, organizacion, filtros, periodo, hallazgos, captura = false, lienzo = null, razonPantalla = null },
  ref,
) {
  return (
    <div
      ref={ref}
      className={`ui-analitica__impresion${captura ? ' ui-analitica__impresion--captura' : ''}`}
      aria-hidden="true"
    >
      {paginas.map(({ pagina: paginaActual, datos }, indice) => (
        <section key={paginaActual.id} className="ui-analitica__hoja-impresa">
          <CabeceraExportacion
            organizacion={organizacion}
            tablero={tablero}
            pagina={paginaActual}
            indice={indice + 1}
            total={paginas.length}
            periodo={periodo}
            filtros={filtros}
          />
          <div
            className="ui-analitica__lienzo ui-analitica__lienzo--impreso"
            data-fondo={lienzo?.fondo || 'blanco'}
            data-cuadro={lienzo?.cuadro || 'normal'}
            style={{
              ...(PALETA[lienzo?.color] ? { '--lienzo-fondo': PALETA[lienzo.color].suave } : {}),
              // La imagen respeta la proporción y la separación del lienzo; con «Ajustar a la
              // pantalla» usa la proporción con la que se ve en ese momento.
              ...(captura
                ? {
                    aspectRatio: String(razonDe(lienzo) || razonPantalla || 16 / 9),
                    padding: `${espaciosDe(lienzo).margen}px`,
                    gap: `${espaciosDe(lienzo).gap}px`,
                    '--lienzo-gap': `${espaciosDe(lienzo).gap}px`,
                  }
                : {}),
            }}
          >
            {paginaActual.tarjetas.map((tarjeta) => (
              <Tarjeta
                key={tarjeta.id}
                tarjeta={tarjeta}
                datos={datos?.tarjetas?.[tarjeta.id]}
                cargando={!datos}
                alto={Math.max(60, tarjeta.h * 29)}
                hallazgos={hallazgos?.[tarjeta.id]}
                impresion
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
})
