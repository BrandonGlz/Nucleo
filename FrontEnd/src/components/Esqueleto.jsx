import { Skeleton } from '../design-system/componentes/index.js'
import './barraSeleccion.css'

// Piezas de carga con la misma silueta que el contenido real. Todas comparten el brillo sutil de `.nc-skel`
// (se apaga con «reducir movimiento»). Variantes sueltas para armar la silueta de una pantalla:
//   EsqueletoLinea (texto), EsqueletoBloque (imagen, gráfica, cifra), EsqueletoTarjeta (tarjeta completa) y
//   EsqueletoFilaTabla (una fila `<tr>` dentro de una tabla propia; EsqueletoTabla arma la tabla entera).
// `primera`: 'simple' | 'avatar' | 'icono' | 'doble' cambia la primera celda
// (texto, persona, dispositivo con ícono o nombre + detalle). `casilla`: donde las filas se pueden elegir,
// 'columna' agrega la suya al inicio y 'primera' la pone en lugar del ícono del dispositivo.
export function EsqueletoTabla({
  etiquetas,
  filas = 5,
  anchos = [],
  primera = 'simple',
  pastillas = [],
  casilla,
  className = '',
}) {
  return (
    <div className={`nc-table-wrap nc-scroll ui-esqueleto-tabla ${className}`.trim()} aria-busy="true" aria-label="Cargando">
      <table className="nc-table ui-tabla-tarjetas">
        <thead>
          <tr>
            {casilla === 'columna' && <th className="ui-casilla-col" scope="col"><CasillaEsqueleto /></th>}
            {etiquetas.map((etiqueta, i) => (
              <th key={`${etiqueta}-${i}`} scope="col">
                {casilla === 'primera' && i === 0 ? <span className="ui-casilla-titulo"><CasillaEsqueleto />{etiqueta}</span> : etiqueta}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: filas }, (_, fila) => (
            <tr key={fila}>
              {casilla === 'columna' && <td className="ui-casilla-col"><CasillaEsqueleto /></td>}
              {etiquetas.map((etiqueta, columna) => (
                <td key={`${etiqueta}-${fila}-${columna}`} data-etiqueta={etiqueta}>
                  {columna === 0 && primera !== 'simple' ? (
                    <div className="nc-table__device">
                      {primera === 'avatar' && <Skeleton variant="circle" width={36} />}
                      {casilla === 'primera' && <CasillaEsqueleto />}
                      {primera === 'icono' && !casilla && <Skeleton variant="circle" width={32} />}
                      <span className="ui-esqueleto-lineas">
                        <Skeleton width={`${58 + ((fila * 7) % 24)}%`} height={13} />
                        <Skeleton width={`${38 + ((fila * 5) % 20)}%`} height={10} />
                      </span>
                    </div>
                  ) : pastillas.includes(columna) ? (
                    <Skeleton variant="circle" width={anchos[columna] ?? 76} height={22} />
                  ) : (
                    <Skeleton width={anchos[columna] ?? '62%'} height={columna === 0 ? 13 : 12} />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CasillaEsqueleto() {
  return <span className="ui-casilla"><Skeleton width={18} height={18} /></span>
}

// Una línea de texto: `ancho` en px o porcentaje, `alto` en px.
export function EsqueletoLinea({ ancho = '100%', alto = 12, className = '' }) {
  return <Skeleton width={ancho} height={alto} className={className} />
}

// Un bloque con las esquinas de una tarjeta pequeña (imagen, gráfica, cifra grande).
export function EsqueletoBloque({ ancho = '100%', alto = 120, className = '' }) {
  return <Skeleton width={ancho} height={alto} className={`ui-esqueleto-bloque ${className}`.trim()} />
}

// Tarjeta de carga: encabezado (círculo opcional + título), `lineas` renglones de texto y un bloque opcional.
export function EsqueletoTarjeta({ lineas = 3, avatar = false, bloque = 0, className = '' }) {
  return (
    <div className={`nc-card ui-esqueleto-tarjeta ${className}`.trim()} aria-busy="true" aria-label="Cargando">
      <div className="ui-esqueleto-tarjeta__cabeza">
        {avatar && <Skeleton variant="circle" width={40} />}
        <span className="ui-esqueleto-lineas">
          <Skeleton width="42%" height={15} />
          <Skeleton width="26%" height={10} />
        </span>
      </div>
      {bloque > 0 && <EsqueletoBloque alto={bloque} />}
      {Array.from({ length: lineas }, (_, i) => (
        <Skeleton key={i} width={`${92 - ((i * 17) % 40)}%`} height={12} />
      ))}
    </div>
  )
}

// Fila `<tr>` de carga para una tabla propia: `columnas` celdas (o `anchos`, un ancho por celda).
export function EsqueletoFilaTabla({ columnas = 4, anchos = [], className = '' }) {
  return (
    <tr className={`ui-esqueleto-fila-tabla ${className}`.trim()} aria-hidden="true">
      {Array.from({ length: columnas }, (_, i) => (
        <td key={i}>
          <Skeleton width={anchos[i] ?? `${55 + ((i * 13) % 35)}%`} height={12} />
        </td>
      ))}
    </tr>
  )
}

// Gráfica vacía con eje, área y punto final: ocupa el mismo alto que la gráfica real.
export function EsqueletoGrafica({ alto = 120, className = '' }) {
  return (
    <div className={`ui-esqueleto-grafica ${className}`.trim()} style={{ height: alto }} aria-busy="true" aria-label="Cargando gráfica">
      <span className="ui-esqueleto-grafica__area" />
      <span className="ui-esqueleto-grafica__punto" />
    </div>
  )
}
