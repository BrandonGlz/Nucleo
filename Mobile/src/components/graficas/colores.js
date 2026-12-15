// Paleta de las gráficas de variable, por tema. Un color por variable en toda la app:
// - temperatura: escala azul → celeste → verde → naranja → rojo anclada al umbral (por eso no tiene
//   un solo color; `grafica` es el naranja de la escala para sus íconos y leyendas),
// - humedad: azul (`chartSeries[1]`),
// - aire: verde (`chartOk`), con ámbar y rojo según el nivel.
// El celeste y el naranja no existen como token: se eligieron con contraste ≥3:1 sobre la superficie.
export function coloresGrafica(c, oscuro) {
  const frio = c.chartSeries[1]
  const fresco = oscuro ? '#4CC8EA' : '#1B8FC4'
  const tibio = oscuro ? '#F5994A' : '#D9702A'
  return {
    escala: [frio, fresco, c.chartOk, tibio, c.chartDanger],
    hum: frio,
    ok: c.chartOk,
    warn: c.chartWarn,
    danger: c.chartDanger,
    rejilla: c.chartGrid,
    texto: c.textMuted,
    superficie: c.surface,
    borde: c.border,
    pildora: c.surfaceMuted,
    pildoraTexto: c.textSecondary,
    primario: c.textPrimary,
    // Color de cada variable para íconos, rótulos y cifras (texto sobre la superficie, ≥3:1).
    variable: { TEMP: tibio, HUM: frio, AIRE: oscuro ? c.chartOk : c.success },
    nivel: { normal: c.chartOk, warning: c.chartWarn, critical: c.chartDanger },
  }
}
