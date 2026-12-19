import { memo } from 'react'
import { Glifo, Renglon } from '../../components/Glifo'
import { azar } from '../../components/miniaturas'
import { PALETA } from '../analitica/colores'
import { opcionesDe, tarjeta } from './personalizacion'

const ANCHO = 240
const ALTO = 150
const HOJA_X = 22
const HOJA_ANCHO = ANCHO - HOJA_X * 2
const X = HOJA_X + 8
const UTIL = HOJA_ANCHO - 16
const TINTA = 'var(--text-primary)'
const MARCA = 'var(--accent)'

const COLOR = {
  'var:TEMP': 'naranja',
  'var:HUM': 'azul',
  'var:AIRE': 'turquesa',
  alertas: 'ambar',
  gestion_alertas: 'ambar',
  incidentes: 'rojo',
}
// Forma de las fuentes cuya opción `grafica` no existe o no dice cómo se ven.
const FORMA = {
  cifras: 'cifras',
  serie: 'linea',
  alertas: 'barras',
  analisis: 'texto',
  observaciones: 'lista',
  comparativo: 'lista',
  incidentes: 'tabla',
  dispositivos: 'tabla',
  cumplimiento: 'tabla',
  gestion_alertas: 'dona',
  disponibilidad: 'barras',
}
const ALTOS = { cifras: 13, rango: 17, cifra: 15, lista: 22, texto: 18 }

// Reparte las tarjetas visibles del formato en renglones de 12 columnas, como la hoja real.
function acomodar(conf) {
  const piezas = []
  let columna = 0
  let y = 40
  let alto = 0
  for (const id of conf.orden) {
    const w = conf.ocultos.includes(id) ? null : tarjeta(conf, id)
    if (!w) continue
    const op = opcionesDe(conf, id)
    const fuente = w.fuente ?? id
    const ancho = Number(op.ancho ?? w.ancho)
    const tipo = fuente === 'cifras' || fuente === 'analisis' ? FORMA[fuente] : (op.grafica ?? FORMA[fuente] ?? 'texto')
    const h = ALTOS[tipo] ?? 30
    if (columna + ancho > 12) {
      y += alto + 3
      columna = 0
      alto = 0
    }
    // Lo que ya no se ve en la miniatura no se dibuja.
    if (y > ALTO) break
    const izquierda = columna ? 1.5 : 0
    const derecha = columna + ancho < 12 ? 1.5 : 0
    piezas.push({
      id,
      tipo,
      color: PALETA[COLOR[fuente] ?? 'verde'].fuerte,
      x: X + (columna / 12) * UTIL + izquierda,
      y,
      w: (ancho / 12) * UTIL - izquierda - derecha,
      h,
    })
    alto = Math.max(alto, h)
    columna += ancho
  }
  return piezas
}

// Miniatura de un formato: la parte de arriba de su hoja, siempre en papel blanco como el PDF.
export const MiniaturaFormato = memo(function MiniaturaFormato({ formato }) {
  const r = azar(formato.num)
  return (
    <svg className="ui-mini-hoja" viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <rect x={HOJA_X} y="10" width={HOJA_ANCHO} height={ALTO + 20} rx="3" fill="var(--surface)" stroke="var(--linea)" strokeWidth="0.8" />
      <rect x={X} y="14" width={UTIL * 0.78} height="2.2" fill={TINTA} opacity="0.9" />
      <rect x={X + UTIL * 0.78} y="14" width={UTIL * 0.22} height="2.2" fill={MARCA} />
      <Renglon x={X} y={21} w={12} h={2.4} color={MARCA} opacidad={1} />
      <Renglon x={X + 16} y={21.2} w={30} h={1.8} />
      <rect x={X} y="26" width={HOJA_ANCHO * 0.42} height="3.6" rx="1.2" fill={TINTA} opacity="0.85" />
      <Renglon x={X} y={32} w={HOJA_ANCHO * 0.3} h={1.6} />
      <line x1={X} x2={X + UTIL} y1="36.5" y2="36.5" stroke={TINTA} strokeOpacity="0.6" strokeWidth="0.6" />
      {acomodar(formato.conf).map((p) =>
        p.tipo === 'cifras' ? (
          <Glifo key={p.id} {...p} r={r} />
        ) : (
          <g key={p.id}>
            <rect x={p.x} y={p.y} width={p.w} height={p.h} rx="1.8" fill="none" stroke="var(--linea)" strokeWidth="0.7" />
            <Renglon x={p.x + 3} y={p.y + 3} w={Math.min(p.w * 0.35, 26)} h={1.8} color={PALETA.verde.fuerte} opacidad={0.9} />
            <Glifo tipo={p.tipo} color={p.color} x={p.x + 3} y={p.y + 7.5} w={p.w - 6} h={p.h - 10.5} r={r} />
          </g>
        ),
      )}
    </svg>
  )
})
