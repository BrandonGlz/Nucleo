// Gráficas simplificadas para las miniaturas (tableros y formatos de reporte). Cada una se dibuja dentro
// de la caja (x, y, w, h) del SVG que la contiene, con el color que le pasan. No son datos: la forma sale
// de un azar estable por semilla, así la misma miniatura se ve igual en cada visita.

const TINTA = 'var(--text-primary)'
const GRIS = 'var(--borde-fuerte)'
const red = (n) => Math.round(n * 10) / 10
const limitar = (v, min, max) => Math.max(min, Math.min(max, v))
const serie = (n) => Array.from({ length: n }, (_, i) => i)
const unir = (puntos) => puntos.map((p) => p.map(red).join(',')).join(' ')

// Renglón de texto simulado.
export function Renglon({ x, y, w, h = 2, color = GRIS, opacidad = 0.55 }) {
  return <rect x={red(x)} y={red(y)} width={red(Math.max(w, 0))} height={h} rx={h / 2} fill={color} opacity={opacidad} />
}

function puntosDe({ x, y, w, h, r }, n, amplitud = 0.55, base = 0.5) {
  return serie(n).map((i) => {
    const v = base + Math.sin(i * 0.9 + r() * 2) * amplitud * 0.4 + (r() - 0.5) * amplitud * 0.5
    return [x + (w * i) / (n - 1), y + h * (1 - limitar(v, 0.05, 0.95))]
  })
}

function Kpi(p) {
  const { x, y, w, h, color } = p
  // La línea va a la derecha de la cifra: no se enciman aunque la tarjeta sea baja.
  const puntos = w > 24 && h > 10 ? puntosDe({ ...p, x: x + w * 0.42, w: w * 0.58 }, 8, 0.5).map(([px, py]) => [px, y + h * 0.3 + (py - y) * 0.6]) : null
  return (
    <>
      <Renglon x={x} y={y + 1} w={Math.min(w * 0.4, 26)} />
      <rect x={red(x)} y={red(y + 6)} width={red(Math.min(w * 0.3, 20))} height={red(Math.min(h * 0.3, 6.5))} rx="1.4" fill={TINTA} opacity="0.72" />
      {puntos && <polyline points={unir(puntos)} fill="none" stroke={color} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" />}
    </>
  )
}

function Linea(p) {
  const { x, y, w, h, color } = p
  const trazo = unir(puntosDe(p, 10, 0.7))
  return (
    <>
      <polygon points={`${trazo} ${red(x + w)},${red(y + h)} ${red(x)},${red(y + h)}`} fill={color} opacity="0.14" />
      <polyline points={trazo} fill="none" stroke={color} strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
      {p.comparar && <polyline points={unir(puntosDe(p, 10, 0.5, 0.42))} fill="none" stroke={GRIS} strokeWidth="1" strokeDasharray="2 2" opacity="0.7" />}
    </>
  )
}

function Barras({ x, y, w, h, color, r }) {
  const n = limitar(Math.round(w / 10), 3, 6)
  const aire = Math.max(1.5, (w / n) * 0.3)
  const ancho = (w - aire * (n - 1)) / n
  return (
    <>
      {serie(n).map((i) => {
        const alto = h * (0.35 + r() * 0.6)
        return <rect key={i} x={red(x + i * (ancho + aire))} y={red(y + h - alto)} width={red(ancho)} height={red(alto)} rx="1" fill={color} opacity={i === n - 1 ? 1 : 0.38} />
      })}
      <line x1={red(x)} x2={red(x + w)} y1={red(y + h * 0.3)} y2={red(y + h * 0.3)} stroke={color} strokeWidth="0.8" strokeDasharray="2 1.6" />
    </>
  )
}

function Histograma({ x, y, w, h, color }) {
  const n = 8
  const ancho = (w - 0.6 * (n - 1)) / n
  return serie(n).map((i) => {
    const alto = h * (Math.exp(-((i - 3.6) ** 2) / 5) * 0.9 + 0.08)
    return <rect key={i} x={red(x + i * (ancho + 0.6))} y={red(y + h - alto)} width={red(ancho)} height={red(alto)} rx="1" fill={color} opacity="0.75" />
  })
}

function Apiladas({ x, y, w, h, color, r }) {
  const n = limitar(Math.round(w / 8), 4, 9)
  const ancho = (w - 1.6 * (n - 1)) / n
  return serie(n).map((i) => {
    let piso = y + h
    return [1, 0.55, 0.25].map((opacidad) => {
      const alto = h * (0.1 + r() * 0.22)
      piso -= alto
      return <rect key={`${i}-${opacidad}`} x={red(x + i * (ancho + 1.6))} y={red(piso)} width={red(ancho)} height={red(alto)} fill={color} opacity={opacidad} />
    })
  })
}

function Horizontales({ tipo, x, y, w, h, color, r }) {
  const n = limitar(Math.floor(h / 6), 2, 5)
  const alto = Math.min(3.4, (h - (n - 1) * 2.6) / n)
  const rotulo = Math.min(w * 0.22, 14)
  const largo = w - rotulo - 2
  return (
    <>
      {serie(n).map((i) => {
        const yy = y + i * (alto + 2.6) + (h - n * (alto + 2.6)) / 2
        const v = tipo === 'ranking' ? 1 - i * 0.16 : 0.55 + r() * 0.4
        return (
          <g key={i}>
            <Renglon x={x} y={yy + alto / 2 - 1} w={rotulo * 0.85} />
            {tipo === 'disponibilidad' && <rect x={red(x + rotulo + 2)} y={red(yy)} width={red(largo)} height={red(alto)} rx={red(alto / 2)} fill={color} opacity="0.16" />}
            <rect x={red(x + rotulo + 2)} y={red(yy)} width={red(largo * v)} height={red(alto)} rx={red(alto / 2)} fill={color} opacity={tipo === 'ranking' && i ? 0.5 : 0.9} />
          </g>
        )
      })}
      {tipo === 'tiempo_atencion' && <line x1={red(x + w * 0.72)} x2={red(x + w * 0.72)} y1={red(y)} y2={red(y + h)} stroke={GRIS} strokeWidth="0.8" strokeDasharray="2 1.6" />}
    </>
  )
}

function Medidor({ x, y, w, h, color }) {
  const radio = Math.min(w / 2, h) * 0.86
  const cx = x + w / 2
  const cy = y + h * 0.5 + radio / 2
  const punto = (a) => `${red(cx + radio * Math.cos(Math.PI * (1 - a)))},${red(cy - radio * Math.sin(Math.PI * (1 - a)))}`
  const arco = (fin) => `M${punto(0)}A${red(radio)},${red(radio)} 0 0 1 ${punto(fin)}`
  const trazo = { fill: 'none', stroke: color, strokeWidth: red(Math.max(2.4, radio * 0.24)), strokeLinecap: 'round' }
  return (
    <>
      <path d={arco(1)} {...trazo} strokeOpacity="0.16" />
      <path d={arco(0.72)} {...trazo} />
    </>
  )
}

function Celdas({ tipo, x, y, w, h, color, r }) {
  const calor = tipo === 'mapa_calor'
  const columnas = calor ? limitar(Math.round(w / 5), 6, 14) : limitar(Math.round(w / 12), 3, 5)
  const filas = calor ? limitar(Math.round(h / 5), 3, 7) : limitar(Math.round(h / 6), 2, 5)
  const ancho = (w - 0.9 * (columnas - 1)) / columnas
  const alto = (h - 0.9 * (filas - 1)) / filas
  return serie(filas * columnas).map((k) => (
    <rect
      key={k}
      x={red(x + (k % columnas) * (ancho + 0.9))}
      y={red(y + Math.floor(k / columnas) * (alto + 0.9))}
      width={red(ancho)}
      height={red(alto)}
      rx="0.8"
      fill={color}
      opacity={(0.1 + r() ** (calor ? 2.2 : 1) * 0.85).toFixed(2)}
    />
  ))
}

function Dispersion({ x, y, w, h, color, r }) {
  return serie(16).map((i) => {
    const t = r()
    return <circle key={i} cx={red(x + 2 + t * (w - 4))} cy={red(y + 2 + (1 - t * 0.7 - r() * 0.3) * (h - 4))} r="1.3" fill={color} opacity="0.75" />
  })
}

const PARTES_DONA = [
  { parte: 0.5, antes: 0, opacidad: 1 },
  { parte: 0.3, antes: 0.5, opacidad: 0.55 },
  { parte: 0.2, antes: 0.8, opacidad: 0.25 },
]
function Dona({ x, y, w, h, color }) {
  const lado = Math.min(w, h)
  const radio = lado * 0.42
  const ancha = w > h * 1.6
  const cx = x + lado / 2 + (ancha ? 0 : (w - lado) / 2)
  const cy = y + h / 2
  const vuelta = 2 * Math.PI * radio
  return (
    <>
      {PARTES_DONA.map(({ parte, antes, opacidad }, i) => (
        <g key={parte}>
          <circle
            cx={red(cx)}
            cy={red(cy)}
            r={red(radio)}
            fill="none"
            stroke={color}
            strokeOpacity={opacidad}
            strokeWidth={red(radio * 0.48)}
            strokeDasharray={`${red(vuelta * parte - 0.8)} ${red(vuelta)}`}
            strokeDashoffset={red(-vuelta * antes)}
            transform={`rotate(-90 ${red(cx)} ${red(cy)})`}
          />
          {ancha && <circle cx={red(cx + radio + 6)} cy={red(cy - 4 + i * 4)} r="1" fill={color} opacity={opacidad} />}
          {ancha && <Renglon x={cx + radio + 9} y={cy - 5 + i * 4} w={Math.min(16, w - radio * 2 - 14)} />}
        </g>
      ))}
    </>
  )
}

function Tabla({ x, y, w, h, color, r }) {
  return serie(Math.max(2, Math.floor(h / 5.2))).map((i) => {
    const yy = y + i * 5.2
    const tono = i ? {} : { color, opacidad: 0.8 }
    return (
      <g key={i}>
        {i > 0 && <line x1={red(x)} x2={red(x + w)} y1={red(yy - 1.6)} y2={red(yy - 1.6)} stroke="var(--linea)" strokeWidth="0.6" />}
        <Renglon x={x} y={yy} w={w * (i ? 0.2 + r() * 0.1 : 0.18)} h={1.9} {...tono} />
        <Renglon x={x + w * 0.36} y={yy} w={w * (i ? 0.2 : 0.14)} h={1.9} {...tono} />
        <Renglon x={x + w * 0.7} y={yy} w={w * (i ? 0.1 : 0.12)} h={1.9} {...tono} />
      </g>
    )
  })
}

function Lista({ x, y, w, h, color, r }) {
  return serie(Math.max(2, Math.floor(h / 5.4))).map((i) => (
    <g key={i}>
      <circle cx={red(x + 1.2)} cy={red(y + 1.2 + i * 5.4)} r="1.1" fill={color} />
      <Renglon x={x + 4} y={y + i * 5.4} w={(w - 4) * (0.55 + r() * 0.4)} />
    </g>
  ))
}

function Rango({ x, y, w, h, color }) {
  const yy = y + h - 4
  return (
    <>
      <Renglon x={x} y={y} w={Math.min(w * 0.4, 22)} color={color} opacidad={0.9} />
      <rect x={red(x)} y={red(y + 4)} width={red(Math.min(w * 0.36, 18))} height="3.6" rx="1.2" fill={TINTA} opacity="0.82" />
      <rect x={red(x)} y={red(yy)} width={red(w)} height="2.6" rx="1.3" fill={color} opacity="0.16" />
      <rect x={red(x + w * 0.22)} y={red(yy)} width={red(w * 0.46)} height="2.6" rx="1.3" fill={color} />
    </>
  )
}

function Cifra({ x, y, w, color }) {
  return (
    <>
      <Renglon x={x} y={y} w={Math.min(w * 0.3, 26)} color={color} opacidad={0.9} />
      <rect x={red(x)} y={red(y + 4)} width={red(Math.min(w * 0.22, 26))} height="4" rx="1.4" fill={TINTA} opacity="0.82" />
    </>
  )
}

function Cifras({ x, y, w, h, color }) {
  const ancho = (w - 9) / 4
  return serie(4).map((i) => {
    const xi = x + i * (ancho + 3)
    return (
      <g key={i}>
        <rect x={red(xi)} y={red(y)} width={red(ancho)} height={red(h)} rx="1.6" fill="none" stroke="var(--linea)" strokeWidth="0.7" />
        <Renglon x={xi + 2.5} y={y + 2.5} w={ancho * 0.45} h={1.6} color={color} opacidad={0.8} />
        <rect x={red(xi + 2.5)} y={red(y + 6)} width={red(ancho * 0.28)} height={red(Math.max(2.4, h - 9))} rx="1" fill={TINTA} opacity="0.8" />
      </g>
    )
  })
}

function Texto({ x, y, w, h, r }) {
  const n = Math.max(2, Math.floor(h / 4.6))
  return serie(n).map((i) => <Renglon key={i} x={x} y={y + i * 4.6} w={w * (i === n - 1 ? 0.55 : 0.85 + r() * 0.15)} />)
}

const GLIFOS = {
  kpi: Kpi,
  linea: Linea,
  tendencia: Linea,
  barras: Barras,
  columnas: Barras,
  histograma: Histograma,
  barras_apiladas: Apiladas,
  ranking: Horizontales,
  horizontal: Horizontales,
  tiempo_atencion: Horizontales,
  disponibilidad: Horizontales,
  medidor: Medidor,
  matriz: Celdas,
  mapa_calor: Celdas,
  dispersion: Dispersion,
  dona: Dona,
  alertas_dona: Dona,
  tabla: Tabla,
  incidentes: Tabla,
  lista: Lista,
  rango: Rango,
  cifra: Cifra,
  cifras: Cifras,
}

export function Glifo({ tipo, ...caja }) {
  const Forma = GLIFOS[tipo] ?? Texto
  return <Forma tipo={tipo} {...caja} />
}
