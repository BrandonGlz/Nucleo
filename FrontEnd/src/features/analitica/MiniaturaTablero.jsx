import { memo } from 'react'
import { Glifo, Renglon } from '../../components/Glifo'
import { azar } from '../../components/miniaturas'
import { LIMITES } from './catalogo'
import { estiloTarjeta } from './colores'

const ANCHO = 240
const ALTO = 150
const MARGEN = 9
const AIRE = 3

// Miniatura de un tablero: las tarjetas de su primera página, en su posición, con su tipo y su color.
export const MiniaturaTablero = memo(function MiniaturaTablero({ tablero }) {
  const tarjetas = tablero.conf?.paginas?.[0]?.tarjetas ?? []
  const filas = Math.max(8, ...tarjetas.map((t) => t.y + t.h))
  const columna = (ANCHO - MARGEN * 2) / LIMITES.columnas
  const fila = Math.min((ALTO - MARGEN * 2) / filas, 15)
  return (
    <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="xMidYMin meet" aria-hidden="true">
      {/* Un tablero sin tarjetas se ve como un lienzo por llenar, no como una miniatura que falló. */}
      {!tarjetas.length && (
        <rect x={MARGEN} y={MARGEN} width={ANCHO - MARGEN * 2} height={ALTO - MARGEN * 2} rx="4" fill="none" stroke="var(--borde-fuerte)" strokeOpacity="0.6" strokeDasharray="4 4" />
      )}
      {tarjetas.map((t) => {
        const x = MARGEN + t.x * columna + AIRE / 2
        const y = MARGEN + t.y * fila + AIRE / 2
        const w = Math.max(4, t.w * columna - AIRE)
        const h = Math.max(4, t.h * fila - AIRE)
        const color = estiloTarjeta(t).borde.fuerte
        const aire = Math.min(5, w * 0.1)
        const util = h - aire * 2
        const conTitulo = t.tipo !== 'kpi' && util > 12
        const cabeza = conTitulo ? 6 : 0
        return (
          <g key={t.id}>
            <rect x={x} y={y} width={w} height={h} rx="3.2" fill="var(--surface)" stroke="var(--linea)" strokeWidth="0.8" />
            {conTitulo && <circle cx={x + aire + 1} cy={y + aire + 1} r="1.2" fill={color} />}
            {conTitulo && <Renglon x={x + aire + 4} y={y + aire} w={Math.min(w * 0.38, 30)} color="var(--text-primary)" opacidad={0.5} />}
            <Glifo
              tipo={t.tipo}
              x={x + aire}
              y={y + aire + cabeza}
              w={w - aire * 2}
              h={Math.max(2, util - cabeza)}
              color={color}
              r={azar(`${tablero.num}-${t.id}`)}
              comparar={t.opciones?.comparar !== false}
            />
          </g>
        )
      })}
    </svg>
  )
})
