import { useLayoutEffect } from 'react'
import { BarChart, Gauge, Heatmap, Logo, TrendChart } from '../../design-system/componentes/index.js'
import { duracionLegible, fechaCorta, hora, miles } from '../../utils/formato'
import { logoDe } from '../../utils/foto'
import { medidaHoja } from './medidas'
import {
  DIAS,
  filasIncidentes,
  filasLecturas,
  METAS,
  numero as formatoNumero,
  plantillaFormal,
  prepararFormal,
  topeRedondo,
  VARIABLE_INFORME as VARIABLE_DATO,
} from './formal'
import { ProveedorZoom, useZoomHoja, VisorHoja } from './VisorHoja'

const PAD = { arriba: 34, lados: 44, abajo: 54 }
const GAP = 10
const CABECERA = 66
const CABECERA_PORTADA = 86
const CABECERA_ANEXO = 62
const FIRMAS_ALTO = 104
const COLOR_VARIABLE = {
  TEMP: 'var(--chart-series-3)',
  HUM: 'var(--chart-series-2)',
  AIRE: 'var(--chart-series-5)',
}

const limitar = (valor, min, max) => Math.max(min, Math.min(max, valor))

function colorEstado(valor, meta, sentido = 'mayor') {
  if (valor == null || Number.isNaN(Number(valor))) return 'var(--text-muted)'
  const n = Number(valor)
  if (sentido === 'menor') {
    if (n <= meta) return 'var(--chart-ok)'
    return n <= meta * 1.2 ? 'var(--chart-warn)' : 'var(--chart-danger)'
  }
  if (n >= meta) return 'var(--chart-ok)'
  return n >= meta * 0.95 ? 'var(--chart-warn)' : 'var(--chart-danger)'
}

function Cabecera({ datos, portada, anexo }) {
  const logo = logoDe({ logo_url: datos.r.organizacion_logo_url })
  const folio = datos.r.num ? `R-${String(datos.r.num).padStart(4, '0')}` : 'Vista previa'
  const equipos = datos.dispositivosTotal || datos.dispositivos.length || Object.keys(datos.disponibilidad ?? {}).length
  const meta = `${datos.alcance} · ${datos.periodoTexto} · ${equipos || '—'} equipos · Generado ${datos.generadoTexto} · ${datos.origen}`
  const alto = anexo ? CABECERA_ANEXO : portada ? CABECERA_PORTADA : CABECERA
  if (anexo) {
    return (
      <header className="ui-informe__cabecera ui-informe__cabecera--anexo" style={{ height: alto }}>
        <div className="ui-informe__membrete">
          <Logo size={12} />
          <span className="ui-informe__leyenda">Reporte de monitoreo ambiental</span>
          <span className="ui-informe__folio">{`Folio ${folio}`}</span>
        </div>
        <div className="ui-informe__anexo-fila">
          <h2>{anexo}</h2>
          <span className="ui-informe__anexo-meta">{`${folio} · ${datos.alcance} · ${datos.periodoTexto}`}</span>
        </div>
      </header>
    )
  }
  return (
    <header className={`ui-informe__cabecera${portada ? ' ui-informe__cabecera--portada' : ''}`} style={{ height: alto }}>
      <div className="ui-informe__membrete">
        <Logo size={portada ? 15 : 13} />
        <span className="ui-informe__leyenda">Reporte de monitoreo ambiental</span>
        {logo ? (
          <img className="ui-informe__logo" src={logo} alt={`Logo de ${datos.r.organizacion_nombre || 'la organización'}`} />
        ) : null}
        <span className="ui-informe__folio">{`Folio ${folio}`}</span>
      </div>
      <h2 title={datos.titulo}>{datos.titulo}</h2>
      <p className="ui-informe__meta" title={meta}>{meta}</p>
    </header>
  )
}

function Bloque({ titulo, sub, className = '', children, ...props }) {
  return (
    <section className={`ui-informe__bloque ${className}`.trim()} {...props}>
      {(titulo || sub) && (
        <header className="ui-informe__bloque-cabeza">
          <span className="ui-informe__eyebrow">{titulo}</span>
          {sub && <span className="ui-informe__sub" title={String(sub)}>{sub}</span>}
        </header>
      )}
      <div className="ui-informe__bloque-cuerpo">{children}</div>
    </section>
  )
}

// Igual que `_bloque_kpis` del PDF: si cada cifra tendría menos de 78 pt de ancho (hoja horizontal) y hay
// alto para dos renglones (90 pt), se reparten en dos. Las medidas llegan en px de hoja (96 por pulgada).
const PT = 96 / 72
function Kpis({ items, ancho, alto }) {
  const cantidad = Math.max(1, items.length)
  const columnas = ancho / cantidad >= 78 * PT || alto < 90 * PT ? cantidad : Math.ceil(cantidad / 2)
  return (
    <div className="ui-informe__kpis" style={{ gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))` }}>
      {items.map(([etiqueta, valor, color, sub], i) => (
        <div
          key={etiqueta}
          className={`ui-informe__kpi${i % columnas ? ' tiene-izquierda' : ''}${i >= columnas ? ' tiene-arriba' : ''}`}
        >
          <span className="ui-informe__eyebrow">{etiqueta}</span>
          <strong style={{ color: color || undefined }}>{valor}</strong>
          {sub && <small>{sub}</small>}
        </div>
      ))}
    </div>
  )
}

function itemsKpis(datos, conCumplimiento = false) {
  const { graficas, disponibilidad, dias, lecturas, dispositivos, dispositivosTotal } = datos
  const alertas = datos.alertasTotal
  const equipos = dispositivosTotal || dispositivos.length || Object.keys(disponibilidad ?? {}).length
  const items = [
    ['Lecturas', miles(lecturas), null, null],
    ['Dispositivos', equipos ? String(equipos) : '—', null, null],
    ['Alertas', String(alertas), alertas ? 'var(--warning)' : null, null],
    ['Días', String(dias), null, null],
  ]
  if (conCumplimiento) {
    const global = graficas.cumplimiento_global?.dentro_pct
    const meta = graficas.metas?.cumplimiento ?? METAS.cumplimiento
    items[3] = ['Cumplimiento', global == null ? '—' : `${Number(global).toFixed(1)} %`, colorEstado(global, meta), `Meta ≥ ${meta} %`]
    const pcts = Object.values(disponibilidad ?? {}).map((x) => x.pct).filter((x) => x != null)
    const disp = pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null
    items.push([
      'Disponibilidad',
      disp == null ? '—' : `${disp.toFixed(1)} %`,
      disp == null ? null : disp >= 98 ? 'var(--chart-ok)' : 'var(--chart-warn)',
      'Meta ≥ 98 %',
    ])
  }
  return items
}

function kpisEjecutivo(datos) {
  const pcts = Object.values(datos.disponibilidad ?? {}).map((x) => x.pct).filter((x) => x != null)
  const disp = pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null
  const items = itemsKpis(datos)
  items.push([
    'Disponibilidad',
    disp == null ? '—' : `${disp.toFixed(1)} %`,
    disp == null ? null : disp >= 98 ? 'var(--chart-ok)' : 'var(--chart-warn)',
    'Meta ≥ 98 %',
  ])
  return items
}

function Medidor({ datos, alto }) {
  const global = datos.graficas.cumplimiento_global ?? {}
  const meta = datos.graficas.metas?.cumplimiento ?? METAS.cumplimiento
  const valor = global.dentro_pct
  const altoGauge = Math.max(108, Math.min(alto - 46, 190))
  return (
    <Bloque titulo="Cumplimiento" sub="Tiempo en rango" className="ui-informe__medidor">
      <div className="ui-informe__medidor-caja">
        <Gauge
          valor={valor}
          min={0}
          max={100}
          meta={{ valor: meta, sentido: 'mayor', tolerancia: 5 }}
          sentido="mayor"
          unit="%"
          decimals={1}
          height={altoGauge}
          label="Cumplimiento"
        />
        {global.fuera_min != null && (
          <span className="ui-informe__medidor-pie">{duracionLegible(global.fuera_min)} fuera de rango</span>
        )}
      </div>
    </Bloque>
  )
}

function ProsaClamp({ texto, alto, vacio = 'Sin información en el periodo.', clase = '' }) {
  const parrafos = String(texto || '').split(/\n+/).filter((p) => p.trim())
  if (!parrafos.length) return <p className="ui-informe__muted">{vacio}</p>
  const lineas = Math.max(2, Math.floor((alto - 48) / 15))
  return (
    <div
      className={`ui-informe__prosa ui-informe__prosa--clamp ${clase}`.trim()}
      style={{ WebkitLineClamp: lineas, whiteSpace: 'pre-line' }}
      title={parrafos.join('\n\n')}
    >
      {parrafos.join('\n\n')}
    </div>
  )
}

function Resumen({ texto, alto }) {
  return (
    <Bloque titulo="Resumen ejecutivo" className="ui-informe__resumen">
      <ProsaClamp texto={texto} alto={alto} vacio="Sin resumen en el periodo." />
    </Bloque>
  )
}

function VariablesCumplimiento({ datos }) {
  const meta = datos.graficas.metas?.cumplimiento ?? METAS.cumplimiento
  const filas = ['TEMP', 'HUM', 'AIRE']
    .filter((codigo) => datos.cumplimiento?.[codigo] && typeof datos.cumplimiento[codigo] === 'object')
    .map((codigo) => ({
      codigo,
      info: datos.cumplimiento[codigo],
      variable: datos.variables.find((v) => v.variable === codigo),
    }))
  return (
    <Bloque titulo="Cumplimiento por variable" className="ui-informe__variables">
      {filas.length ? (
        <div className="ui-informe__filas-variable">
          {filas.map(({ codigo, info, variable }) => {
            const pct = limitar(Number(info.dentro_pct || 0), 0, 100)
            const infoVar = VARIABLE_DATO[codigo]
            return (
              <div key={codigo} className="ui-informe__fila-variable">
                <div className="ui-informe__fila-variable-cabeza">
                  <span className="ui-informe__punto" style={{ background: COLOR_VARIABLE[codigo] }} />
                  <span className="ui-informe__fila-nombre">
                    {infoVar.corta}{variable?.promedio != null ? ` · ${formatoNumero(variable.promedio, infoVar.decimales)} ${infoVar.unidad}` : ''}
                  </span>
                  <strong>{pct.toFixed(1)} %</strong>
                </div>
                <span className="ui-informe__pista">
                  <span className="ui-informe__barra" style={{ width: `${pct}%`, background: colorEstado(pct, meta) }} />
                </span>
              </div>
            )
          })}
        </div>
      ) : (
        <p className="ui-informe__muted">Sin umbrales activos en el alcance.</p>
      )}
    </Bloque>
  )
}

function TarjetasVariables({ datos }) {
  const codigos = ['TEMP', 'HUM', 'AIRE'].filter((codigo) => datos.cumplimiento?.[codigo] || datos.variables.some((v) => v.variable === codigo))
  if (!codigos.length) return <Bloque titulo="Variables"><p className="ui-informe__muted">Sin datos en el periodo.</p></Bloque>
  const meta = datos.graficas.metas?.cumplimiento ?? METAS.cumplimiento
  return (
    <div className="ui-informe__vars-grid">
      {codigos.map((codigo) => {
        const infoVar = VARIABLE_DATO[codigo]
        const variable = datos.variables.find((v) => v.variable === codigo)
        const comp = datos.cumplimiento?.[codigo]
        const pct = comp?.dentro_pct == null ? null : Number(comp.dentro_pct)
        return (
          <Bloque key={codigo} className="ui-informe__var-card">
            <div className="ui-informe__var-titulo">
              <span className="ui-informe__punto" style={{ background: COLOR_VARIABLE[codigo] }} />
              <span className="ui-informe__eyebrow">{infoVar.nombre}</span>
              {variable?.alertas ? <small className="ui-informe__alerta-txt">{`${variable.alertas} ${variable.alertas === 1 ? 'alerta' : 'alertas'}`}</small> : null}
            </div>
            {variable ? (
              <>
                <div className="ui-informe__var-valor">
                  <strong>{formatoNumero(variable.promedio, infoVar.decimales)}</strong>
                  <small>{infoVar.unidad}</small>
                </div>
                <div className="ui-informe__var-extremos">
                  {`Mín ${formatoNumero(variable.minimo, infoVar.decimales)} · Máx ${formatoNumero(variable.maximo, infoVar.decimales)} ${infoVar.unidad}`}
                </div>
                {pct != null && (
                  <div className="ui-informe__var-cumple">
                    <span className="ui-informe__var-pct">{`${pct.toFixed(1)} % en rango`}</span>
                    <span className="ui-informe__pista">
                      <span className="ui-informe__barra" style={{ width: `${limitar(pct, 0, 100)}%`, background: colorEstado(pct, meta) }} />
                    </span>
                  </div>
                )}
              </>
            ) : (
              <p className="ui-informe__muted">Sin lecturas en el periodo.</p>
            )}
          </Bloque>
        )
      })}
    </div>
  )
}

function Tendencia({ datos, codigo, alto, ancho }) {
  const serie = datos.graficas.series?.[codigo]
  const infoVar = VARIABLE_DATO[codigo] ?? VARIABLE_DATO.TEMP
  const rango = serie?.rango
  const puntos = (serie?.puntos ?? []).filter((p) => p.promedio != null)
  const sub = rango
    ? ancho < 240
      ? `${formatoNumero(rango.min, infoVar.decimales)}–${formatoNumero(rango.max, infoVar.decimales)} ${infoVar.unidad}`
      : `Rango permitido ${formatoNumero(rango.min, infoVar.decimales)}–${formatoNumero(rango.max, infoVar.decimales)} ${infoVar.unidad}`
    : 'Sin rango de advertencia'
  const altoGrafica = Math.max(100, alto - 48)
  // Línea con el color de la variable (como el PDF y la app) y sin área debajo, para que la banda
  // del rango permitido quede a la vista.
  return (
    <Bloque
      titulo={infoVar.corta}
      sub={sub}
      className="ui-informe__tendencia-bloque"
      style={{ '--chart-line': COLOR_VARIABLE[codigo], '--chart-area': 'transparent' }}
    >
      {puntos.length ? (
        <TrendChart
          data={puntos.map((p) => ({ label: p.etiqueta, time: p.etiqueta, value: Number(p.promedio) }))}
          unit={infoVar.unidad}
          decimals={infoVar.decimales}
          height={altoGrafica}
          bandas={rango ? [{ min: rango.min, max: rango.max, color: 'var(--success-soft)', opacidad: 0.85 }] : []}
          fueraDeRango={rango ? { min: rango.min, max: rango.max } : undefined}
          interactivo={false}
          label={`Tendencia de ${infoVar.corta}`}
        />
      ) : (
        <p className="ui-informe__muted">Sin serie en el periodo.</p>
      )}
    </Bloque>
  )
}

function Barras({ datos, tipo, alto }) {
  const datosBarras = datos.graficas[tipo === 'cumplimiento' ? 'barras_cumplimiento' : 'barras_alertas'] ?? {}
  const filas = (datosBarras.filas ?? []).filter((f) => f.valor != null)
  const meta = datosBarras.meta ?? (tipo === 'cumplimiento' ? 95 : 10)
  const sentido = datosBarras.sentido ?? (tipo === 'cumplimiento' ? 'mayor' : 'menor')
  const unidad = datosBarras.unidad ?? ''
  const dec = unidad === '%' ? 1 : 0
  const titulo = tipo === 'cumplimiento'
    ? `Cumplimiento por ${datos.graficas.intervalo_barras === 'hora' ? 'hora' : 'día'}`
    : `Alertas por ${datos.graficas.intervalo_barras === 'hora' ? 'hora' : 'día'}`
  const valores = filas.map((f) => Number(f.valor))
  const minimo = valores.length ? Math.min(...valores) : 0
  const maximo = valores.length ? Math.max(...valores) : 0
  const textoMeta = `Meta ${sentido === 'menor' ? '≤' : '≥'} ${meta}${unidad ? ` ${unidad}` : ''}`
  const sub = `${textoMeta} · mín ${formatoNumero(minimo, dec)} · máx ${formatoNumero(maximo, dec)}`
  // La barra con su valor escrito es la peor del periodo (la de menor cumplimiento o más alertas).
  const peor = valores.reduce((p, v, i) => ((sentido === 'menor' ? v > valores[p] : v < valores[p]) ? i : p), 0)
  const altoGrafica = Math.max(100, alto - 48)
  return (
    <Bloque titulo={titulo} sub={sub} className="ui-informe__barras">
      {filas.length ? (
        <BarChart
          data={filas.map((f) => ({ label: String(f.etiqueta ?? ''), value: Number(f.valor) }))}
          meta={{ valor: Number(meta), etiqueta: textoMeta, arriba: true }}
          // Como el PDF: porcentajes de 0 a 100 % y conteos con un tope redondo (marcas enteras).
          max={unidad === '%' ? 100 : topeRedondo(Math.max(maximo, Number(meta)) * 1.05)}
          eje
          colorBarra={(d) => colorEstado(d.value, Number(meta), sentido)}
          activeIndex={peor}
          unit={unidad}
          decimals={dec}
          height={altoGrafica}
          interactivo={false}
          label={titulo}
        />
      ) : (
        <p className="ui-informe__muted">Sin datos para graficar en el periodo.</p>
      )}
    </Bloque>
  )
}

function Calor({ datos, alto }) {
  const mapa = datos.graficas.mapa_calor ?? {}
  const valores = mapa.valores ?? []
  const maximo = Math.max(0, ...valores.flat().map(Number))
  const altoHeat = Math.max(120, alto - 42)
  return (
    <Bloque titulo="Fallas por hora y día" sub={`Máximo ${mapa.max ?? maximo} en el periodo`} className="ui-informe__calor">
      <Heatmap
        valores={valores}
        min={0}
        max={Math.max(1, maximo)}
        unit="fallas"
        decimals={0}
        tono="chart-danger"
        dias={mapa.dias?.length === 7 ? mapa.dias : DIAS}
        height={altoHeat}
        label="Fallas por hora y día"
      />
    </Bloque>
  )
}

// Renglones que ocupa un punto de la lista (máximo 2, como el recorte de CSS) con 10.5 px de letra
// (≈ 5.4 px por carácter) en el ancho útil del bloque (bordes, relleno y viñeta: 34 px).
const renglones = (texto, ancho) => Math.min(2, Math.max(1, Math.ceil((String(texto).length * 5.4) / Math.max(60, ancho - 34))))

// Muestra los puntos que caben completos en el alto del bloque: borde, relleno y cabecera ≈ 38 px,
// cada renglón 13.7 px (10.5 px × 1.3) y 4 px entre puntos. Así no se pierde un hallazgo por
// calcular de más.
function Lista({ titulo, items, vacio = 'Sin información en el periodo.', sub, className = '', alto, ancho = 360 }) {
  const lista = Array.isArray(items) ? items : []
  let visibles = lista
  if (alto) {
    let usado = 38
    visibles = []
    for (const item of lista) {
      const extra = renglones(item, ancho) * 13.7 + (visibles.length ? 4 : 0)
      if (visibles.length && usado + extra > alto) break
      usado += extra
      visibles.push(item)
    }
  }
  return (
    <Bloque titulo={titulo} sub={sub} className={className}>
      {visibles.length ? (
        <ul className="ui-informe__lista">
          {visibles.map((item, i) => <li key={i} title={item}>{item}</li>)}
        </ul>
      ) : (
        <p className="ui-informe__muted">{vacio}</p>
      )}
    </Bloque>
  )
}

// Cada fila mide ≈ 25 px (nombre 13 px, 3 de separación, barra de 4 y 5 entre filas) y el bloque
// ≈ 38 px de borde, relleno y cabecera. Se muestran las que caben completas (las de menor
// disponibilidad primero) y, si faltan, «y N dispositivos más»: nunca se cortan en silencio.
function Disponibilidad({ datos, alto }) {
  const filas = Object.entries(datos.disponibilidad ?? {})
    .map(([codigo, info]) => ({ codigo, ...info }))
    .sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0))
  const caben = (espacio) => Math.max(1, Math.floor((espacio - 38 + 5) / 25))
  const maximo = !alto ? 6 : filas.length <= caben(alto) ? filas.length : caben(alto - 19)
  return (
    <Bloque titulo="Disponibilidad" sub="Meta ≥ 98 %" className="ui-informe__disponibilidad">
      {filas.length ? (
        <div className="ui-informe__filas-variable">
          {filas.slice(0, maximo).map((fila) => {
            const pct = limitar(Number(fila.pct ?? 0), 0, 100)
            return (
              <div key={fila.codigo} className="ui-informe__fila-variable">
                <div className="ui-informe__fila-variable-cabeza">
                  <span className="ui-informe__fila-nombre">{fila.nombre || fila.codigo}</span>
                  <strong>{pct.toFixed(1)} %</strong>
                </div>
                <span className="ui-informe__pista">
                  <span className="ui-informe__barra" style={{ width: `${pct}%`, background: pct >= 98 ? 'var(--chart-ok)' : 'var(--chart-warn)' }} />
                </span>
              </div>
            )
          })}
          {filas.length > maximo && <small className="ui-informe__muted">{`y ${filas.length - maximo} dispositivos más`}</small>}
        </div>
      ) : (
        <p className="ui-informe__muted">Sin datos de disponibilidad.</p>
      )}
    </Bloque>
  )
}

function Gestion({ datos }) {
  const gestion = datos.gestion ?? {}
  const estados = gestion.estados ?? {}
  return (
    <Bloque titulo="Gestión de alertas" className="ui-informe__gestion">
      {gestion.total || Object.keys(estados).length ? (
        <div className="ui-informe__prosa">
          <p><strong>{`Total: ${gestion.total ?? 0}`}</strong></p>
          <p>{`Atendidas: ${estados.ATENDIDA ?? 0} · Descartadas: ${estados.DESCARTADA ?? 0} · Pendientes: ${estados.PENDIENTE ?? 0}`}</p>
          {gestion.tiempo_medio_min != null && <p>{`Tiempo medio de atención: ${duracionLegible(gestion.tiempo_medio_min)}`}</p>}
          {gestion.responsables?.length ? (
            <p>{`Responsables: ${gestion.responsables.slice(0, 2).map((r) => `${r.usuario} (${r.total})`).join(', ')}`}</p>
          ) : null}
        </div>
      ) : (
        <p className="ui-informe__muted">Sin alertas en el periodo.</p>
      )}
    </Bloque>
  )
}

function AlertasResumen({ datos }) {
  const gestion = datos.gestion ?? {}
  const estados = gestion.estados ?? {}
  const porVariable = datos.c.alertas?.por_variable ?? {}
  // Como el PDF: solo las variables con alertas.
  const variables = ['TEMP', 'HUM', 'AIRE']
    .map((codigo) => [codigo, porVariable[codigo] ?? datos.variables.find((v) => v.variable === codigo)?.alertas ?? 0])
    .filter(([, total]) => total > 0)
    .map(([codigo, total]) => `${VARIABLE_DATO[codigo].corta} ${total}`)
  return (
    <Bloque titulo="Alertas del periodo" sub={`${datos.alertasTotal} en total`} className="ui-informe__gestion">
      <div className="ui-informe__prosa">
        <p>{`Atendidas ${estados.ATENDIDA ?? 0} · Descartadas ${estados.DESCARTADA ?? 0} · Pendientes ${estados.PENDIENTE ?? 0}`}</p>
        {gestion.tiempo_medio_min != null && <p>{`Tiempo medio de atención: ${duracionLegible(gestion.tiempo_medio_min)}`}</p>}
        {variables.length > 0 && <p>{`Por variable: ${variables.join(' · ')}`}</p>}
      </div>
    </Bloque>
  )
}

function itemsIncidentes(datos) {
  return datos.incidentes.slice(0, 3).map((incidente) => {
    const infoVar = VARIABLE_DATO[incidente.variable] ?? VARIABLE_DATO.TEMP
    const pico = incidente.valor_pico == null ? '—' : formatoNumero(incidente.valor_pico, infoVar.decimales)
    const inicio = incidente.inicio ? `${fechaCorta(incidente.inicio)} ${hora(incidente.inicio)}` : '—'
    return `${incidente.dispositivo} · ${incidente.variable_nombre || infoVar.corta} · ${inicio} · ${duracionLegible(incidente.duracion_min)} · pico ${pico} · ${incidente.nivel}`
  })
}

function itemsObservaciones(datos) {
  return datos.observaciones.slice(0, 4).map((obs) => `${obs.dispositivo} · ${obs.variable_nombre || obs.variable || ''} · ${obs.usuario || ''}: ${obs.texto || ''}`)
}

function Prosa({ titulo, texto, alto }) {
  return (
    <Bloque titulo={titulo} className="ui-informe__analisis">
      <ProsaClamp texto={texto} alto={alto ?? 160} vacio="Sin análisis en el periodo." />
    </Bloque>
  )
}

function itemsHallazgos(datos) {
  const items = [...(datos.graficas.hallazgos ?? [])]
  if (datos.observaciones.length) {
    const obs = datos.observaciones[0]
    items.push(`Observación: ${obs.dispositivo} · ${obs.variable_nombre || obs.variable || ''}: ${obs.texto || ''}`)
  }
  return items
}

function Firmas({ firmas }) {
  const items = ['elaboro', 'reviso']
    .map((campo) => [campo, firmas?.[campo]])
    .filter(([, firma]) => firma?.nombre)
  if (!items.length) return null
  return (
    <div className="ui-informe__firmas" style={{ height: FIRMAS_ALTO }}>
      {items.map(([campo, firma]) => (
        <div key={campo}>
          <span className="ui-informe__firma-linea" />
          <strong>{firma.nombre}</strong>
          <small>{firma.cargo || (campo === 'elaboro' ? 'Elaboró' : 'Revisó')}</small>
          <span className="ui-informe__eyebrow">{campo === 'elaboro' ? 'Elaboró' : 'Revisó'}</span>
        </div>
      ))}
    </div>
  )
}

function DetalleLecturas({ filas, titulo = 'Detalle por dispositivo', sub }) {
  const celdas = filas.map((fila) => (
    <tr key={`${fila.nombre}-${fila.area}`}>
      <td title={fila.nombre}>{fila.nombre}</td>
      <td title={fila.area}>{fila.area}</td>
      {fila.celdas.map((celda, i) => <td key={i} className="ui-num" title={celda}>{celda}</td>)}
    </tr>
  ))
  return (
    <Bloque titulo={titulo} sub={sub ?? `${filas.length} registros`} className="ui-informe__tabla-bloque">
      <table className="ui-informe__tabla">
        <colgroup>
          <col style={{ width: '27%' }} />
          <col style={{ width: '15%' }} />
          <col style={{ width: '19.33%' }} />
          <col style={{ width: '19.33%' }} />
          <col style={{ width: '19.34%' }} />
        </colgroup>
        <thead>
          <tr>
            <th>Dispositivo</th>
            <th>Área</th>
            <th>Temp. °C</th>
            <th>Humedad %HR</th>
            <th>Aire ppm</th>
          </tr>
        </thead>
        <tbody>{celdas}</tbody>
      </table>
    </Bloque>
  )
}

function DetalleIncidentes({ filas, titulo = 'Detalle de incidentes', sub, nota }) {
  return (
    <Bloque titulo={titulo} sub={sub ?? `${filas.length} registros`} className="ui-informe__tabla-bloque">
      <table className="ui-informe__tabla">
        <colgroup>
          <col style={{ width: '26%' }} />
          <col style={{ width: '14%' }} />
          <col style={{ width: '18%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '15%' }} />
          <col style={{ width: '14%' }} />
        </colgroup>
        <thead>
          <tr>
            <th>Dispositivo</th>
            <th>Variable</th>
            <th>Inicio</th>
            <th>Duración</th>
            <th>Pico</th>
            <th>Nivel</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((fila, i) => (
            <tr key={`${fila.dispositivo}-${fila.inicio}-${i}`}>
              <td title={fila.dispositivo}>{fila.dispositivo}</td>
              <td title={fila.variable}>{fila.variable}</td>
              <td title={fila.inicio}>{fila.inicio}</td>
              <td title={fila.duracion}>{fila.duracion}</td>
              <td title={fila.pico}>{fila.pico}</td>
              <td title={fila.nivel}>{fila.nivel}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {nota && <p className="ui-informe__muted ui-informe__nota">{nota}</p>}
    </Bloque>
  )
}

// Hoja con el pie del PDF: «Núcleo · Reporte de monitoreo ambiental» y «Página N de M».
function Pagina({ ancho, alto, marca, numero, total, children }) {
  const pagina = `Página ${numero} de ${total}`
  return (
    <article
      className={`ui-hoja ui-hoja--informe${ancho > alto ? ' ui-hoja--ancha' : ''}`}
      style={{ width: ancho, height: alto, minHeight: alto, '--reporte-marca': marca }}
      aria-label={pagina}
    >
      {children}
      <footer className="ui-hoja__pie ui-informe__pie">
        <span><strong>Núcleo</strong> · Reporte de monitoreo ambiental</span>
        <span>{pagina}</span>
      </footer>
    </article>
  )
}

function datosPagina(datos, hojaConf, plantilla, pagina, total) {
  const ancho = datos.medida.ancho
  const util = ancho - PAD.lados * 2
  const cabecera = plantilla === 'EJECUTIVO' && pagina === 1 ? CABECERA_PORTADA : CABECERA
  const firmas = Object.values(hojaConf.firmas ?? {}).some((f) => f?.nombre)
  const cuerpo = datos.medida.alto - PAD.arriba - PAD.abajo - cabecera - GAP
  return { ancho, util, cuerpo, cabecera, firmas, total }
}

function PaginaEjecutivo1({ datos, hojaConf, marca }) {
  const { ancho, util, cuerpo } = datosPagina(datos, hojaConf, 'EJECUTIVO', 1, 2)
  const ancha = ancho > datos.medida.alto
  let contenido
  if (ancha) {
    const kpi = limitar(cuerpo * 0.11, 64, 96)
    const fila = cuerpo - kpi - GAP
    const wg = util * 0.28
    const ws = util * 0.40
    const wv = util - wg - ws - 2 * GAP
    contenido = (
      <div className="ui-informe__cuerpo ui-informe__cuerpo--bloques" style={{ height: cuerpo, gap: GAP }}>
        <div className="ui-informe__fila" style={{ height: fila, gridTemplateColumns: `${wg}px ${ws}px ${wv}px` }}>
          <Medidor datos={datos} alto={fila} ancho={wg} />
          <Resumen texto={datos.r.contenido} alto={fila} />
          <VariablesCumplimiento datos={datos} alto={fila} />
        </div>
        <div style={{ height: kpi }}>
          <Kpis items={kpisEjecutivo(datos)} ancho={util} alto={kpi} />
        </div>
      </div>
    )
  } else {
    const kpi = limitar(cuerpo * 0.11, 64, 98)
    const variable = limitar(cuerpo * 0.25, 130, 250)
    const hero = limitar(cuerpo * 0.44, 200, 390)
    const wg = util * 0.36
    contenido = (
      <div className="ui-informe__cuerpo ui-informe__cuerpo--bloques" style={{ height: cuerpo, gap: GAP }}>
        <div className="ui-informe__fila" style={{ height: hero, gridTemplateColumns: `${wg}px ${util - wg - GAP}px` }}>
          <Medidor datos={datos} alto={hero} ancho={wg} />
          <Resumen texto={datos.r.contenido} alto={hero} />
        </div>
        <div style={{ height: kpi }}>
          <Kpis items={kpisEjecutivo(datos)} ancho={util} alto={kpi} />
        </div>
        <div style={{ height: variable }}>
          <VariablesCumplimiento datos={datos} alto={variable} />
        </div>
      </div>
    )
  }
  return (
    <Pagina ancho={ancho} alto={datos.medida.alto} marca={marca} numero={1} total={2}>
      <Cabecera datos={datos} portada />
      {contenido}
    </Pagina>
  )
}

function PaginaEjecutivo2({ datos, hojaConf, marca }) {
  const { ancho, util, cuerpo } = datosPagina(datos, hojaConf, 'EJECUTIVO', 2, 2)
  const ancha = ancho > datos.medida.alto
  const firmas = Object.values(hojaConf.firmas ?? {}).some((f) => f?.nombre)
  const altoFirmas = firmas ? FIRMAS_ALTO + GAP : 0
  const disponible = Math.max(120, cuerpo - altoFirmas)
  const codigos = ['TEMP', 'HUM', 'AIRE'].filter((codigo) => datos.variables.some((v) => v.variable === codigo) || datos.graficas.series?.[codigo])
  const vars = codigos.length ? codigos : ['TEMP']
  const gap = GAP
  let filas
  if (ancha) {
    const hT = disponible * 0.46
    const hInf = disponible - hT - gap
    const wT = (util - gap * (vars.length - 1)) / vars.length
    const wB = util * 0.31
    const wC = util * 0.33
    const wH = util - wB - wC - 2 * gap
    filas = (
      <>
        <div className="ui-informe__fila" style={{ height: hT, gridTemplateColumns: `repeat(${vars.length}, ${wT}px)` }}>
          {vars.map((codigo) => <Tendencia key={codigo} datos={datos} codigo={codigo} alto={hT} ancho={wT} />)}
        </div>
        <div className="ui-informe__fila" style={{ height: hInf, gridTemplateColumns: `${wB}px ${wC}px ${wH}px` }}>
          <Barras datos={datos} tipo="cumplimiento" alto={hInf} />
          <Calor datos={datos} alto={hInf} />
          <Lista titulo="Hallazgos" items={itemsHallazgos(datos)} alto={hInf} ancho={wH} />
        </div>
      </>
    )
  } else {
    const hInf = limitar(disponible * 0.28, 150, 280)
    const resto = Math.max(200, disponible - hInf - 2 * gap)
    const hT = Math.floor(resto * 0.56)
    const hM = resto - hT
    const wT = (util - gap * (vars.length - 1)) / vars.length
    const wB = util * 0.55
    const wH = util * 0.57
    filas = (
      <>
        <div className="ui-informe__fila" style={{ height: hT, gridTemplateColumns: `repeat(${vars.length}, ${wT}px)` }}>
          {vars.map((codigo) => <Tendencia key={codigo} datos={datos} codigo={codigo} alto={hT} ancho={wT} />)}
        </div>
        <div className="ui-informe__fila" style={{ height: hM, gridTemplateColumns: `${wB}px ${util - wB - gap}px` }}>
          <Barras datos={datos} tipo="cumplimiento" alto={hM} />
          <Calor datos={datos} alto={hM} />
        </div>
        <div className="ui-informe__fila" style={{ height: hInf, gridTemplateColumns: `${wH}px ${util - wH - gap}px` }}>
          <Lista titulo="Hallazgos" items={itemsHallazgos(datos)} alto={hInf} ancho={wH} />
          {datos.observaciones.length
            ? <Lista titulo="Observaciones" items={itemsObservaciones(datos)} alto={hInf} ancho={util - wH - gap} />
            : <Gestion datos={datos} />}
        </div>
      </>
    )
  }
  return (
    <Pagina ancho={ancho} alto={datos.medida.alto} marca={marca} numero={2} total={2}>
      <Cabecera datos={datos} />
      <div className="ui-informe__cuerpo ui-informe__cuerpo--bloques" style={{ height: disponible, gap }}>
        {filas}
      </div>
      {firmas ? <Firmas firmas={hojaConf.firmas} /> : null}
    </Pagina>
  )
}

function PaginaEsencial({ datos, hojaConf, marca, plantilla, filasTabla, tipo, total: totalPaginas }) {
  const { ancho, util, cuerpo } = datosPagina(datos, hojaConf, plantilla, 1, 2)
  const ancha = ancho > datos.medida.alto
  const firmas = Object.values(hojaConf.firmas ?? {}).some((f) => f?.nombre)
  const altaFirmas = firmas ? FIRMAS_ALTO + GAP : 0
  const total = Math.max(160, cuerpo - altaFirmas)
  const gap = GAP
  const incluirDetalle = !ancha && filasTabla.length > 0 && filasTabla.length <= 4 && !firmas
  const escalar = (alturas) => {
    if (incluirDetalle) return alturas
    const suma = alturas.reduce((a, b) => a + b, 0)
    const utilH = total - gap * (alturas.length - 1)
    if (suma <= 0 || utilH <= 0) return alturas
    const factor = utilH / suma
    return alturas.map((h) => Math.floor(h * factor))
  }
  let filas
  if (ancha) {
    const h1 = total * 0.24
    const h2 = total * 0.36
    const h3 = total * 0.30
    if (plantilla === 'CUMPLIMIENTO') {
      const wG = util * 0.25
      const wV = util * 0.33
      const wGest = util * 0.20
      const wD = util - wG - wV - wGest - 3 * gap
      filas = (
        <>
          <div className="ui-informe__fila" style={{ height: h1, gridTemplateColumns: `${wG}px ${wV}px ${wGest}px ${wD}px` }}>
            <Medidor datos={datos} alto={h1} ancho={wG} />
            <VariablesCumplimiento datos={datos} alto={h1} />
            <Gestion datos={datos} />
            <Disponibilidad datos={datos} alto={h1} />
          </div>
          <div className="ui-informe__fila" style={{ height: h2, gridTemplateColumns: `${util * 0.52}px ${util * 0.48 - gap}px` }}>
            <Tendencia datos={datos} codigo={datos.graficas.principal} alto={h2} ancho={util * 0.52} />
            <Calor datos={datos} alto={h2} />
          </div>
          <div className="ui-informe__fila" style={{ height: h3, gridTemplateColumns: `${util * 0.44}px ${util * 0.56 - gap}px` }}>
            <Barras datos={datos} tipo="cumplimiento" alto={h3} />
            <Lista titulo="Hallazgos" items={itemsHallazgos(datos)} alto={h3} ancho={util * 0.56 - gap} />
          </div>
        </>
      )
    } else if (plantilla === 'OPERATIVO') {
      const wK = util * 0.36
      const wB = util * 0.40
      const wD = util * 0.28
      filas = (
        <>
          <div className="ui-informe__fila" style={{ height: h1, gridTemplateColumns: `${wK}px ${util - wK - gap}px` }}>
            <Kpis items={itemsKpis(datos, true)} ancho={wK} alto={h1} />
            <TarjetasVariables datos={datos} />
          </div>
          <div className="ui-informe__fila" style={{ height: h2, gridTemplateColumns: `${util * 0.52}px ${util * 0.48 - gap}px` }}>
            <Tendencia datos={datos} codigo={datos.graficas.principal} alto={h2} ancho={util * 0.52} />
            <Calor datos={datos} alto={h2} />
          </div>
          <div className="ui-informe__fila" style={{ height: h3, gridTemplateColumns: `${wB}px ${wD}px ${util - wB - wD - 2 * gap}px` }}>
            <Barras datos={datos} tipo="cumplimiento" alto={h3} />
            <Disponibilidad datos={datos} alto={h3} />
            <Prosa titulo="Análisis" texto={datos.r.contenido} alto={h3} />
          </div>
        </>
      )
    } else {
      const wA = util * 0.34
      const wI = util * 0.34
      const wB = util * 0.36
      const wO = util * 0.28
      filas = (
        <>
          <div className="ui-informe__fila" style={{ height: h1, gridTemplateColumns: `${wA}px ${wI}px ${util - wA - wI - 2 * gap}px` }}>
            <AlertasResumen datos={datos} />
            <Lista titulo="Incidentes principales" sub={`${datos.incidentesTotal} en el periodo`} items={itemsIncidentes(datos)} alto={h1} vacio="Sin incidentes en el periodo." ancho={wI} />
            <Kpis items={kpisIncidentes(datos).slice(0, 3)} ancho={util - wA - wI - 2 * gap} alto={h1} />
          </div>
          <div className="ui-informe__fila" style={{ height: h2, gridTemplateColumns: `${util * 0.50}px ${util * 0.50 - gap}px` }}>
            <Tendencia datos={datos} codigo={datos.graficas.principal} alto={h2} ancho={util * 0.50} />
            <Calor datos={datos} alto={h2} />
          </div>
          <div className="ui-informe__fila" style={{ height: h3, gridTemplateColumns: `${wB}px ${wO}px ${util - wB - wO - 2 * gap}px` }}>
            <Barras datos={datos} tipo="alertas" alto={h3} />
            <Lista titulo="Observaciones" items={itemsObservaciones(datos)} alto={h3} ancho={wO} />
            <Prosa titulo="Análisis" texto={datos.r.contenido} alto={h3} />
          </div>
        </>
      )
    }
  } else if (plantilla === 'CUMPLIMIENTO') {
    const pesos = [0.17, 0.17, 0.20, 0.12, 0.14]
    let [h1, h2, h3, h4, h5] = pesos.map((p) => Math.floor(total * p))
    ;[h1, h2, h3, h4, h5] = escalar([h1, h2, h3, h4, h5])
    const wg = util * 0.35
    const wb = util * 0.55
    const wd = util * 0.50
    filas = (
      <>
        <div className="ui-informe__fila" style={{ height: h1, gridTemplateColumns: `${wg}px ${util - wg - gap}px` }}>
          <Medidor datos={datos} alto={h1} ancho={wg} />
          <VariablesCumplimiento datos={datos} alto={h1} />
        </div>
        <div style={{ height: h2 }}>
          <Tendencia datos={datos} codigo={datos.graficas.principal} alto={h2} ancho={util} />
        </div>
        <div className="ui-informe__fila" style={{ height: h3, gridTemplateColumns: `${wb}px ${util - wb - gap}px` }}>
          <Barras datos={datos} tipo="cumplimiento" alto={h3} />
          <Calor datos={datos} alto={h3} />
        </div>
        <div className="ui-informe__fila" style={{ height: h4, gridTemplateColumns: `${wd}px ${util - wd - gap}px` }}>
          <Disponibilidad datos={datos} alto={h4} />
          <Gestion datos={datos} />
        </div>
        <div style={{ height: h5 }}>
          <Lista titulo="Hallazgos" items={itemsHallazgos(datos)} alto={h5} className="ui-informe__hallazgos" ancho={util} />
        </div>
        {incluirDetalle ? (
          <div style={{ height: Math.max(0, total - h1 - h2 - h3 - h4 - h5 - 5 * gap) }}>
            <DetalleLecturas filas={filasTabla} />
          </div>
        ) : null}
      </>
    )
  } else if (plantilla === 'OPERATIVO') {
    let [hK, hV, h2, h3, h4] = [
      limitar(total * 0.07, 46, 58),
      Math.floor(total * 0.15),
      Math.floor(total * 0.17),
      Math.floor(total * 0.21),
      Math.floor(total * 0.15),
    ]
    ;[hK, hV, h2, h3, h4] = escalar([hK, hV, h2, h3, h4])
    const wb = util * 0.55
    const wd = util * 0.45
    filas = (
      <>
        <div style={{ height: hK }}>
          <Kpis items={itemsKpis(datos, true)} ancho={util} alto={hK} />
        </div>
        <div style={{ height: hV }}>
          <TarjetasVariables datos={datos} />
        </div>
        <div style={{ height: h2 }}>
          <Tendencia datos={datos} codigo={datos.graficas.principal} alto={h2} ancho={util} />
        </div>
        <div className="ui-informe__fila" style={{ height: h3, gridTemplateColumns: `${wb}px ${util - wb - gap}px` }}>
          <Barras datos={datos} tipo="cumplimiento" alto={h3} />
          <Calor datos={datos} alto={h3} />
        </div>
        <div className="ui-informe__fila" style={{ height: h4, gridTemplateColumns: `${wd}px ${util - wd - gap}px` }}>
          <Disponibilidad datos={datos} alto={h4} />
          <Prosa titulo="Análisis" texto={datos.r.contenido} alto={h4} />
        </div>
        {incluirDetalle ? (
          <div style={{ height: Math.max(0, total - hK - hV - h2 - h3 - h4 - 5 * gap) }}>
            <DetalleLecturas filas={filasTabla} />
          </div>
        ) : null}
      </>
    )
  } else {
    let [hK, h2, h3, h4, h5] = [
      limitar(total * 0.065, 44, 56),
      Math.floor(total * 0.17),
      Math.floor(total * 0.17),
      Math.floor(total * 0.21),
      Math.floor(total * 0.17),
    ]
    ;[hK, h2, h3, h4, h5] = escalar([hK, h2, h3, h4, h5])
    const wa = util * 0.48
    const wb = util * 0.55
    const wo = util * 0.50
    filas = (
      <>
        <div style={{ height: hK }}>
          <Kpis items={kpisIncidentes(datos)} ancho={util} alto={hK} />
        </div>
        <div className="ui-informe__fila" style={{ height: h2, gridTemplateColumns: `${wa}px ${util - wa - gap}px` }}>
          <AlertasResumen datos={datos} />
          <Lista titulo="Incidentes principales" sub={`${datos.incidentesTotal} en el periodo`} items={itemsIncidentes(datos)} alto={h2} vacio="Sin incidentes en el periodo." ancho={util - wa - gap} />
        </div>
        <div style={{ height: h3 }}>
          <Tendencia datos={datos} codigo={datos.graficas.principal} alto={h3} ancho={util} />
        </div>
        <div className="ui-informe__fila" style={{ height: h4, gridTemplateColumns: `${wb}px ${util - wb - gap}px` }}>
          <Barras datos={datos} tipo="alertas" alto={h4} />
          <Calor datos={datos} alto={h4} />
        </div>
        <div className="ui-informe__fila" style={{ height: h5, gridTemplateColumns: `${wo}px ${util - wo - gap}px` }}>
          <Lista titulo="Observaciones" items={itemsObservaciones(datos)} alto={h5} ancho={wo} />
          <Prosa titulo="Análisis" texto={datos.r.contenido} alto={h5} />
        </div>
        {incluirDetalle ? (
          <div style={{ height: Math.max(0, total - hK - h2 - h3 - h4 - h5 - 5 * gap) }}>
            {tipo === 'incidentes'
              ? <DetalleIncidentes filas={filasTabla} />
              : <DetalleLecturas filas={filasTabla} />}
          </div>
        ) : null}
      </>
    )
  }
  const cabeceraAlto = CABECERA
  const altoCuerpo = datos.medida.alto - PAD.arriba - PAD.abajo - cabeceraAlto - GAP - altaFirmas
  return (
    <Pagina ancho={ancho} alto={datos.medida.alto} marca={marca} numero={1} total={totalPaginas}>
      <Cabecera datos={datos} />
      <div className="ui-informe__cuerpo ui-informe__cuerpo--bloques" style={{ height: Math.max(120, altoCuerpo), gap }}>
        {filas}
      </div>
      {firmas ? <Firmas firmas={hojaConf.firmas} /> : null}
    </Pagina>
  )
}

function kpisIncidentes(datos) {
  const estados = datos.gestion?.estados ?? {}
  const pcts = Object.values(datos.disponibilidad ?? {}).map((x) => x.pct).filter((x) => x != null)
  const disp = pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null
  return [
    ['Alertas', String(datos.alertasTotal), datos.alertasTotal ? 'var(--warning)' : null, null],
    ['Incidentes', String(datos.incidentesTotal), datos.incidentesTotal ? 'var(--warning)' : null, null],
    ['Pendientes', String(estados.PENDIENTE ?? 0), estados.PENDIENTE ? 'var(--warning)' : null, null],
    ['Disponibilidad', disp == null ? '—' : `${disp.toFixed(1)} %`, disp == null ? null : disp >= 98 ? 'var(--chart-ok)' : 'var(--chart-warn)', 'Meta ≥ 98 %'],
  ]
}

function PaginaAnexo({ datos, hojaConf, marca, plantilla, filas, tipo, pagina, totalPaginas }) {
  const { ancho, cuerpo } = datosPagina(datos, hojaConf, plantilla, pagina, totalPaginas)
  const firmas = Object.values(hojaConf.firmas ?? {}).some((f) => f?.nombre)
  const ultima = pagina === totalPaginas
  const altoFirmas = ultima && firmas ? FIRMAS_ALTO + GAP : 0
  const altoTabla = Math.max(120, cuerpo - altoFirmas)
  return (
    <Pagina ancho={ancho} alto={datos.medida.alto} marca={marca} numero={pagina} total={totalPaginas}>
      <Cabecera datos={datos} anexo={tipo === 'lecturas' ? 'Anexo · detalle de lecturas' : 'Anexo · detalle de incidentes'} />
      <div className="ui-informe__cuerpo" style={{ height: altoTabla }}>
        {tipo === 'lecturas' ? (
          <DetalleLecturas filas={filas} titulo="Detalle de lecturas" sub={`${datos.detalle.length} registros`} />
        ) : (
          <DetalleIncidentes
            filas={filas}
            titulo="Detalle de incidentes"
            sub={`${datos.incidentes.length} registros`}
            nota={ultima && datos.incidentesTotal > datos.incidentes.length
              ? `Se muestran ${datos.incidentes.length} de ${datos.incidentesTotal} registros del periodo.`
              : null}
          />
        )}
      </div>
      {ultima && firmas ? <Firmas firmas={hojaConf.firmas} /> : null}
    </Pagina>
  )
}

function InformeFormalInterno({ r, areas, ed, controlZoom = false }) {
  const plantilla = plantillaFormal(r, ed)
  const edConFormato = ed ?? {}
  const hojaConf = {
    tamano: 'carta',
    orientacion: 'vertical',
    portada: false,
    firmas: {},
    analisis_largo: 'normal',
    ...(edConFormato.conf?.hoja ?? {}),
  }
  const medida = medidaHoja(hojaConf)
  const datosBase = prepararFormal(r, areas, ed)
  const datos = { ...datosBase, medida }
  const marca = r.organizacion_color || '#2BC47A'
  const { setDimensiones } = useZoomHoja()
  useLayoutEffect(() => {
    setDimensiones(medida.ancho, medida.alto)
  }, [medida.ancho, medida.alto, setDimensiones])
  if (!plantilla) return null
  if (plantilla === 'EJECUTIVO') {
    return (
      <VisorHoja controlZoom={controlZoom}>
        <PaginaEjecutivo1 datos={datos} hojaConf={hojaConf} marca={marca} />
        <PaginaEjecutivo2 datos={datos} hojaConf={hojaConf} marca={marca} />
      </VisorHoja>
    )
  }
  const filas = plantilla === 'INCIDENTES'
    ? filasIncidentes(datos.incidentes)
    : (plantilla === 'OPERATIVO' || plantilla === 'CUMPLIMIENTO' ? filasLecturas(datos.detalle) : [])
  const tipo = plantilla === 'INCIDENTES' ? 'incidentes' : 'lecturas'
  const ancha = medida.ancho > medida.alto
  const firmas = Object.values(hojaConf.firmas ?? {}).some((f) => f?.nombre)
  const conAnexo = filas.length > 0 && (ancha || filas.length > 4 || firmas)
  // El anexo se pagina por renglones (18 px cada uno, más el título y el encabezado de la tabla).
  const grupos = []
  if (conAnexo) {
    const cuerpoAnexo = medida.alto - PAD.arriba - PAD.abajo - CABECERA_ANEXO - GAP
    const filaAlto = 18
    const reservaNota = tipo === 'incidentes' && datos.incidentesTotal > filas.length ? 1 : 0
    const capacidad = Math.max(1, Math.floor((cuerpoAnexo - 38) / filaAlto) - reservaNota)
    for (let i = 0; i < filas.length; i += capacidad) grupos.push(filas.slice(i, i + capacidad))
  }
  const total = 1 + grupos.length
  const paginas = [
    <PaginaEsencial
      key="esencial"
      datos={datos}
      hojaConf={hojaConf}
      marca={marca}
      plantilla={plantilla}
      filasTabla={filas}
      tipo={tipo}
      total={total}
    />,
    ...grupos.map((grupo, i) => (
      <PaginaAnexo
        key={`anexo-${i}`}
        datos={datos}
        hojaConf={hojaConf}
        marca={marca}
        plantilla={plantilla}
        filas={grupo}
        tipo={tipo}
        pagina={i + 2}
        totalPaginas={total}
      />
    )),
  ]
  return <VisorHoja controlZoom={controlZoom}>{paginas}</VisorHoja>
}

export function InformeFormal({ r, areas, ed, controlZoom = false }) {
  const contexto = useZoomHoja()
  if (contexto) return <InformeFormalInterno r={r} areas={areas} ed={ed} controlZoom={controlZoom} />
  return (
    <ProveedorZoom>
      <InformeFormalInterno r={r} areas={areas} ed={ed} controlZoom={controlZoom} />
    </ProveedorZoom>
  )
}
