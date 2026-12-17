import { View, StyleSheet } from 'react-native'
import { Alerta } from '../../components/Alerta'
import { Cabecera } from '../../components/Cabecera'
import { Pantalla } from '../../components/Pantalla'
import { Button, Logo, T } from '../../components/ui'
import { colors } from '../../theme'
import { fechaLarga, hora, miles } from '../../utils/formato'
import { duracion as duracionLegible } from './tableros/datos'
import {
  BarrasInforme,
  MapaCalorInforme,
  MedidorInforme,
  TendenciaInforme,
} from './GraficasInforme'
import {
  colorEstado,
  INFO_VARIABLE,
  METAS,
  numero,
  prepararInforme,
} from './informe'

const P = colors.light

function Seccion({ titulo, sub, children, style }) {
  return (
    <View style={[s.seccion, style]}>
      {titulo || sub ? (
        <View style={s.cabezaSeccion}>
          <T peso={700} size={10.5} lh={14} color={P.success} mayus>
            {titulo}
          </T>
          {sub ? (
            <T size={10} lh={13} color={P.textMuted}>
              {sub}
            </T>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  )
}

function Encabezado({ datos }) {
  return (
    <View style={s.encabezado}>
      <View style={s.membrete}>
        <Logo size={11} tone="verde" />
        <T size={9.5} lh={12} peso={700} color={P.textMuted} style={{ flex: 1 }}>
          Reporte de monitoreo ambiental
        </T>
        <T size={9.5} lh={12} peso={700} color={P.textMuted}>{`Folio ${datos.folio}`}</T>
      </View>
      <T peso={700} size={20} lh={25} color={P.textPrimary}>{datos.titulo}</T>
      <T size={10.5} lh={14} color={P.textMuted}>
        {`${datos.area} · ${datos.periodoTexto} · ${datos.dispositivosTotal || datos.dispositivos.length || '—'} equipos · Generado ${datos.generadoTexto} · ${datos.origen}`}
      </T>
    </View>
  )
}

function Kpis({ items }) {
  return (
    <View style={s.kpis}>
      {items.map(([etiqueta, valor, color, sub]) => (
        <View key={etiqueta} style={s.kpi}>
          <T size={9} lh={12} peso={700} color={P.textMuted} mayus numberOfLines={1}>{etiqueta}</T>
          <T peso={800} size={20} lh={24} color={color || P.textPrimary} num numberOfLines={1}>{String(valor)}</T>
          {sub ? <T size={9} lh={12} color={P.textMuted} numberOfLines={1}>{sub}</T> : null}
        </View>
      ))}
    </View>
  )
}

function promedioDisponibilidad(datos) {
  const pcts = Object.values(datos.disponibilidad ?? {}).map((x) => x.pct).filter((x) => x != null)
  return pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null
}

function itemsKpis(datos, conCumplimiento = false) {
  const equipos = datos.dispositivosTotal || datos.dispositivos.length || Object.keys(datos.disponibilidad ?? {}).length || 0
  const items = [
    ['Lecturas', miles(datos.lecturas), null, null],
    ['Dispositivos', equipos ? String(equipos) : '—', null, null],
    ['Alertas', String(datos.alertasTotal), datos.alertasTotal ? P.warning : null, null],
    ['Días', String(datos.dias), null, null],
  ]
  if (conCumplimiento) {
    const global = datos.graficas.cumplimiento_global?.dentro_pct
    const meta = datos.graficas.metas?.cumplimiento ?? METAS.cumplimiento
    items[3] = ['Cumplimiento', global == null ? '—' : `${Number(global).toFixed(1)} %`, colorEstado(global, meta, 'mayor', P), `Meta ≥ ${meta} %`]
    const disp = promedioDisponibilidad(datos)
    items.push(['Disponibilidad', disp == null ? '—' : `${disp.toFixed(1)} %`, disp == null ? P.textMuted : disp >= 98 ? P.chartOk : P.chartWarn, 'Meta ≥ 98 %'])
  }
  return items
}

function kpisIncidentes(datos) {
  const estados = datos.gestion?.estados ?? {}
  const disp = promedioDisponibilidad(datos)
  return [
    ['Alertas', String(datos.alertasTotal), datos.alertasTotal ? P.warning : null, null],
    ['Incidentes', String(datos.incidentesTotal), datos.incidentesTotal ? P.warning : null, null],
    ['Pendientes', String(estados.PENDIENTE ?? 0), estados.PENDIENTE ? P.warning : null, null],
    ['Disponibilidad', disp == null ? '—' : `${disp.toFixed(1)} %`, disp == null ? P.textMuted : disp >= 98 ? P.chartOk : P.chartWarn, 'Meta ≥ 98 %'],
  ]
}

function Medidor({ datos }) {
  const global = datos.graficas.cumplimiento_global ?? {}
  const meta = datos.graficas.metas?.cumplimiento ?? METAS.cumplimiento
  return (
    <Seccion titulo="Cumplimiento" sub="Tiempo en rango">
      <MedidorInforme valor={global.dentro_pct} meta={meta} fueraMin={global.fuera_min} />
    </Seccion>
  )
}

function Resumen({ texto }) {
  const parrafos = String(texto || '').split(/\n+/).filter((p) => p.trim())
  return (
    <Seccion titulo="Resumen ejecutivo">
      {parrafos.length ? parrafos.map((p, i) => (
        <T key={i} size={12} lh={18} color={P.textSecondary} style={{ marginBottom: 6 }}>{p}</T>
      )) : <T size={12} color={P.textMuted}>Sin resumen en el periodo.</T>}
    </Seccion>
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
    <Seccion titulo="Cumplimiento por variable">
      {filas.length ? filas.map(({ codigo, info, variable }) => {
        const pct = Math.max(0, Math.min(100, Number(info.dentro_pct || 0)))
        const infoVar = INFO_VARIABLE[codigo] ?? INFO_VARIABLE.TEMP
        return (
          <View key={codigo} style={{ gap: 4, marginBottom: 8 }}>
            <View style={s.fila}>
              <View style={[s.punto, { backgroundColor: infoVar.color }]} />
              <T size={11} lh={15} color={P.textSecondary} style={{ flex: 1 }} numberOfLines={1}>
                {`${infoVar.corta}${variable?.promedio != null ? ` · ${numero(variable.promedio, infoVar.decimales)} ${infoVar.unidad}` : ''}`}
              </T>
              <T peso={700} size={11} lh={15} color={P.textPrimary} num>{`${pct.toFixed(1)} %`}</T>
            </View>
            <View style={s.pista}>
              <View style={[s.barra, { width: `${pct}%`, backgroundColor: colorEstado(pct, meta, 'mayor', P) }]} />
            </View>
          </View>
        )
      }) : <T size={12} color={P.textMuted}>Sin umbrales activos en el alcance.</T>}
    </Seccion>
  )
}

function TarjetasVariables({ datos }) {
  const meta = datos.graficas.metas?.cumplimiento ?? METAS.cumplimiento
  const codigos = ['TEMP', 'HUM', 'AIRE'].filter((codigo) => datos.cumplimiento?.[codigo] || datos.variables.some((v) => v.variable === codigo))
  if (!codigos.length) return null
  return (
    <View style={{ gap: 8 }}>
      {codigos.map((codigo) => {
        const infoVar = INFO_VARIABLE[codigo] ?? INFO_VARIABLE.TEMP
        const variable = datos.variables.find((v) => v.variable === codigo)
        const comp = datos.cumplimiento?.[codigo]
        const pct = comp?.dentro_pct == null ? null : Number(comp.dentro_pct)
        return (
          <View key={codigo} style={[s.seccion, { gap: 4 }]}>
            <View style={s.fila}>
              <View style={[s.punto, { backgroundColor: infoVar.color }]} />
              <T size={10.5} lh={14} peso={700} color={P.textSecondary} mayus style={{ flex: 1 }} numberOfLines={1}>{infoVar.corta}</T>
              {variable?.alertas ? <T size={10} lh={13} peso={700} color={P.warning}>{`${variable.alertas} ${variable.alertas === 1 ? 'alerta' : 'alertas'}`}</T> : null}
            </View>
            {variable ? (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
                  <T peso={800} size={22} lh={26} color={P.textPrimary} num>{numero(variable.promedio, infoVar.decimales)}</T>
                  <T size={11} lh={14} peso={600} color={P.textMuted}>{infoVar.unidad}</T>
                </View>
                <T size={10} lh={14} color={P.textSecondary}>
                  {`Mín ${numero(variable.minimo, infoVar.decimales)} · Máx ${numero(variable.maximo, infoVar.decimales)} ${infoVar.unidad}`}
                </T>
                {pct != null ? (
                  <>
                    <View style={s.pista}>
                      <View style={[s.barra, { width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: colorEstado(pct, meta, 'mayor', P) }]} />
                    </View>
                    <T size={10} lh={14} peso={600} color={P.textPrimary}>{`${pct.toFixed(1)} % en rango`}</T>
                  </>
                ) : null}
              </>
            ) : (
              <T size={11} color={P.textMuted}>Sin lecturas en el periodo.</T>
            )}
          </View>
        )
      })}
    </View>
  )
}

function TendenciaSeccion({ datos, codigo }) {
  const serie = datos.graficas.series?.[codigo]
  const infoVar = INFO_VARIABLE[codigo] ?? INFO_VARIABLE.TEMP
  const rango = serie?.rango
  const sub = rango
    ? `Rango permitido ${numero(rango.min, infoVar.decimales)}–${numero(rango.max, infoVar.decimales)} ${infoVar.unidad}`
    : 'Sin rango de advertencia'
  return (
    <Seccion titulo={infoVar.corta} sub={sub}>
      <TendenciaInforme serie={serie ? { ...serie, variable: codigo } : null} altura={170} />
    </Seccion>
  )
}

function BarrasSeccion({ datos, tipo }) {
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
  const min = valores.length ? Math.min(...valores) : 0
  const max = valores.length ? Math.max(...valores) : 0
  const metaTexto = `Meta ${sentido === 'menor' ? '≤' : '≥'} ${meta}${unidad ? ` ${unidad}` : ''}`
  const sub = valores.length ? `${metaTexto} · mín ${numero(min, dec)} · máx ${numero(max, dec)}` : metaTexto
  return (
    <Seccion titulo={titulo} sub={sub}>
      <BarrasInforme datos={{ ...datosBarras, filas }} altura={170} />
    </Seccion>
  )
}

function CalorSeccion({ datos }) {
  const mapa = datos.graficas.mapa_calor ?? {}
  const maximo = mapa.max ?? Math.max(0, ...(mapa.valores ?? []).flat().map((v) => Number(v) || 0))
  return (
    <Seccion titulo="Fallas por hora y día" sub={`Máximo ${maximo} en el periodo`}>
      <MapaCalorInforme mapa={mapa} />
    </Seccion>
  )
}

function ListaSeccion({ titulo, items, vacio = 'Sin información en el periodo.', sub }) {
  return (
    <Seccion titulo={titulo} sub={sub}>
      {items?.length ? items.map((item, i) => (
        <View key={i} style={s.viñetaFila}>
          <View style={s.viñeta} />
          <T size={11} lh={15} color={P.textSecondary} style={{ flex: 1 }}>{item}</T>
        </View>
      )) : <T size={11} lh={15} color={P.textMuted}>{vacio}</T>}
    </Seccion>
  )
}

function Disponibilidad({ datos }) {
  const filas = Object.entries(datos.disponibilidad ?? {})
    .map(([codigo, info]) => ({ codigo, ...info }))
    .sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0))
  return (
    <Seccion titulo="Disponibilidad" sub="Meta ≥ 98 %">
      {filas.length ? filas.slice(0, 6).map((fila) => {
        const pct = Math.max(0, Math.min(100, Number(fila.pct ?? 0)))
        return (
          <View key={fila.codigo} style={{ gap: 3, marginBottom: 7 }}>
            <View style={s.fila}>
              <T size={11} lh={15} color={P.textSecondary} style={{ flex: 1 }} numberOfLines={1}>{fila.nombre || fila.codigo}</T>
              <T peso={700} size={11} lh={15} color={P.textPrimary} num>{`${pct.toFixed(1)} %`}</T>
            </View>
            <View style={s.pista}>
              <View style={[s.barra, { width: `${pct}%`, backgroundColor: pct >= 98 ? P.chartOk : P.chartWarn }]} />
            </View>
          </View>
        )
      }) : <T size={11} color={P.textMuted}>Sin datos de disponibilidad.</T>}
      {filas.length > 6 ? <T size={10} color={P.textMuted}>{`y ${filas.length - 6} dispositivos más`}</T> : null}
    </Seccion>
  )
}

function Gestion({ datos }) {
  const gestion = datos.gestion ?? {}
  const estados = gestion.estados ?? {}
  if (!gestion.total && !Object.keys(estados).length) {
    return <Seccion titulo="Gestión de alertas"><T size={11} color={P.textMuted}>Sin alertas en el periodo.</T></Seccion>
  }
  return (
    <Seccion titulo="Gestión de alertas">
      <T size={11} lh={16} peso={700} color={P.textPrimary}>{`Total: ${gestion.total ?? 0}`}</T>
      <T size={11} lh={16} color={P.textSecondary}>{`Atendidas: ${estados.ATENDIDA ?? 0} · Descartadas: ${estados.DESCARTADA ?? 0} · Pendientes: ${estados.PENDIENTE ?? 0}`}</T>
      {gestion.tiempo_medio_min != null ? <T size={11} lh={16} color={P.textSecondary}>{`Tiempo medio de atención: ${duracionLegible(gestion.tiempo_medio_min)}`}</T> : null}
      {gestion.responsables?.length ? (
        <T size={11} lh={16} color={P.textSecondary}>
          {`Responsables: ${gestion.responsables.slice(0, 2).map((r) => `${r.usuario} (${r.total})`).join(', ')}`}
        </T>
      ) : null}
    </Seccion>
  )
}

function AlertasResumen({ datos }) {
  const gestion = datos.gestion ?? {}
  const estados = gestion.estados ?? {}
  const porVariable = datos.c.alertas?.por_variable ?? {}
  const variables = ['TEMP', 'HUM', 'AIRE']
    .filter((codigo) => datos.variables.some((v) => v.variable === codigo) || porVariable[codigo])
    .map((codigo) => `${(INFO_VARIABLE[codigo] ?? INFO_VARIABLE.TEMP).corta} ${porVariable[codigo] ?? datos.variables.find((v) => v.variable === codigo)?.alertas ?? 0}`)
  return (
    <Seccion titulo="Alertas del periodo" sub={`${datos.alertasTotal} en total`}>
      <T size={11} lh={16} color={P.textSecondary}>
        {`Atendidas ${estados.ATENDIDA ?? 0} · Descartadas ${estados.DESCARTADA ?? 0} · Pendientes ${estados.PENDIENTE ?? 0}`}
      </T>
      {gestion.tiempo_medio_min != null ? <T size={11} lh={16} color={P.textSecondary}>{`Tiempo medio de atención: ${duracionLegible(gestion.tiempo_medio_min)}`}</T> : null}
      {variables.length ? <T size={11} lh={16} color={P.textSecondary}>{`Por variable: ${variables.join(' · ')}`}</T> : null}
    </Seccion>
  )
}

function itemsIncidentes(datos) {
  return datos.incidentes.slice(0, 3).map((incidente) => {
    const infoVar = INFO_VARIABLE[incidente.variable] ?? INFO_VARIABLE.TEMP
    const pico = incidente.valor_pico == null ? '—' : numero(incidente.valor_pico, infoVar.decimales)
    return `${incidente.dispositivo} · ${incidente.variable_nombre || infoVar.corta} · ${incidente.inicio ? `${fechaLarga(incidente.inicio)} ${hora(incidente.inicio)}` : ''} · ${duracionLegible(incidente.duracion_min)} · pico ${pico} · ${incidente.nivel}`
  })
}

function itemsObservaciones(datos) {
  return datos.observaciones.slice(0, 4).map((obs) => `${obs.dispositivo} · ${obs.variable_nombre || obs.variable || ''} · ${obs.usuario || ''}: ${obs.texto || ''}`)
}

function itemsHallazgos(datos) {
  const items = [...(datos.hallazgos ?? [])]
  if (datos.observaciones.length) {
    const obs = datos.observaciones[0]
    items.push(`Observación: ${obs.dispositivo} · ${obs.variable_nombre || obs.variable || ''}: ${obs.texto || ''}`)
  }
  return items
}

function Prosa({ titulo, texto }) {
  const parrafos = String(texto || '').split(/\n+/).filter((p) => p.trim())
  return (
    <Seccion titulo={titulo}>
      {parrafos.length ? parrafos.map((p, i) => (
        <T key={i} size={11.5} lh={17} color={P.textSecondary} style={{ marginBottom: 6 }}>{p}</T>
      )) : <T size={11} color={P.textMuted}>Sin análisis en el periodo.</T>}
    </Seccion>
  )
}

function filasLecturas(datos) {
  return [...datos.detalle]
    .sort((a, b) => String(a.nombre || a.codigo).localeCompare(String(b.nombre || b.codigo), 'es'))
    .map((fila) => {
      const partes = ['TEMP', 'HUM', 'AIRE'].map((codigo) => {
        const info = fila[codigo]
        const infoVar = INFO_VARIABLE[codigo]
        if (!info || info.promedio == null) return `${infoVar.corta} —`
        const dec = infoVar.decimales
        return `${infoVar.corta} ${numero(info.minimo, dec)} / ${numero(info.promedio, dec)} / ${numero(info.maximo, dec)} ${infoVar.unidad}`
      })
      // Un renglón por variable: en un teléfono angosto no se parte una cifra a la mitad.
      return { codigo: fila.codigo || fila.nombre, nombre: fila.nombre || fila.codigo, area: fila.area || '—', partes }
    })
}

// Como en el PDF: hasta 4 filas el detalle va en la hoja; con más, es el anexo.
const FILAS_EN_HOJA = 4

function AnexoLecturas({ datos }) {
  const filas = filasLecturas(datos)
  if (!filas.length) return null
  const anexo = filas.length > FILAS_EN_HOJA
  return (
    <Seccion titulo={anexo ? 'Anexo · detalle de lecturas' : 'Detalle por dispositivo'} sub={`${filas.length} registros · mín / prom / máx`}>
      {filas.map((fila) => (
        <View key={fila.codigo} style={s.itemAnexo}>
          <T peso={700} size={11.5} lh={15} color={P.textPrimary}>{fila.nombre}</T>
          <T size={10} lh={13} color={P.textMuted}>{fila.area}</T>
          {fila.partes.map((parte) => (
            <T key={parte} size={10.5} lh={14} color={P.textSecondary}>{parte}</T>
          ))}
        </View>
      ))}
      {anexo ? <T size={10} lh={13} color={P.textMuted}>La tabla del anexo se incluye en el PDF.</T> : null}
    </Seccion>
  )
}

function AnexoIncidentes({ datos }) {
  if (!datos.incidentes.length) return null
  const anexo = datos.incidentes.length > FILAS_EN_HOJA
  const mostrados = datos.incidentesTotal > datos.incidentes.length
    ? `${datos.incidentes.length} de ${datos.incidentesTotal} en el periodo`
    : `${datos.incidentesTotal} en el periodo`
  return (
    <Seccion titulo={anexo ? 'Anexo · detalle de incidentes' : 'Detalle de incidentes'} sub={mostrados}>
      {datos.incidentes.map((incidente, i) => {
        const infoVar = INFO_VARIABLE[incidente.variable] ?? INFO_VARIABLE.TEMP
        const pico = incidente.valor_pico == null ? '—' : `${numero(incidente.valor_pico, infoVar.decimales)} ${infoVar.unidad}`
        return (
          <View key={`${incidente.dispositivo_codigo || incidente.dispositivo}-${incidente.inicio}-${i}`} style={s.itemAnexo}>
            <T peso={700} size={11.5} lh={15} color={P.textPrimary}>{incidente.dispositivo}</T>
            <T size={10.5} lh={14} color={P.textSecondary}>
              {`${incidente.variable_nombre || infoVar.corta} · ${fechaLarga(incidente.inicio)} ${hora(incidente.inicio)} · ${duracionLegible(incidente.duracion_min)} · pico ${pico} · ${incidente.nivel}`}
            </T>
          </View>
        )
      })}
      {anexo ? <T size={10} lh={13} color={P.textMuted}>La tabla del anexo se incluye en el PDF.</T> : null}
    </Seccion>
  )
}

function EtiquetaHoja({ texto }) {
  return (
    <View style={s.etiquetaHoja}>
      <T size={9.5} lh={12} peso={700} color={P.textMuted} mayus>{texto}</T>
      <View style={s.lineaHoja} />
    </View>
  )
}

function Documento({ datos }) {
  const plantilla = datos.plantilla
  if (plantilla === 'EJECUTIVO') {
    return (
      <>
        <Encabezado datos={datos} />
        <EtiquetaHoja texto="Hoja 1 de 2 · Resumen" />
        <Resumen texto={datos.r.contenido} />
        <Medidor datos={datos} />
        {(() => {
          const disp = promedioDisponibilidad(datos)
          const items = itemsKpis(datos)
          items.push(['Disponibilidad', disp == null ? '—' : `${disp.toFixed(1)} %`, disp == null ? P.textMuted : disp >= 98 ? P.chartOk : P.chartWarn, 'Meta ≥ 98 %'])
          return <Kpis items={items} />
        })()}
        <VariablesCumplimiento datos={datos} />
        <EtiquetaHoja texto="Hoja 2 de 2 · Tendencias y hallazgos" />
        {['TEMP', 'HUM', 'AIRE'].filter((c) => datos.variables.some((v) => v.variable === c) || datos.graficas.series?.[c]).map((codigo) => (
          <TendenciaSeccion key={codigo} datos={datos} codigo={codigo} />
        ))}
        <BarrasSeccion datos={datos} tipo="cumplimiento" />
        <CalorSeccion datos={datos} />
        <ListaSeccion titulo="Hallazgos" items={itemsHallazgos(datos)} />
        {datos.observaciones.length
          ? <ListaSeccion titulo="Observaciones" items={itemsObservaciones(datos)} />
          : <Gestion datos={datos} />}
      </>
    )
  }
  if (plantilla === 'CUMPLIMIENTO') {
    return (
      <>
        <Encabezado datos={datos} />
        <Medidor datos={datos} />
        <VariablesCumplimiento datos={datos} />
        <TendenciaSeccion datos={datos} codigo={datos.graficas.principal} />
        <BarrasSeccion datos={datos} tipo="cumplimiento" />
        <CalorSeccion datos={datos} />
        <Disponibilidad datos={datos} />
        <Gestion datos={datos} />
        <ListaSeccion titulo="Hallazgos" items={itemsHallazgos(datos)} />
        <AnexoLecturas datos={datos} />
      </>
    )
  }
  if (plantilla === 'INCIDENTES') {
    return (
      <>
        <Encabezado datos={datos} />
        <Kpis items={kpisIncidentes(datos)} />
        <AlertasResumen datos={datos} />
        <ListaSeccion titulo="Incidentes principales" sub={`${datos.incidentesTotal} en el periodo`} items={itemsIncidentes(datos)} vacio="Sin incidentes en el periodo." />
        <TendenciaSeccion datos={datos} codigo={datos.graficas.principal} />
        <BarrasSeccion datos={datos} tipo="alertas" />
        <CalorSeccion datos={datos} />
        <ListaSeccion titulo="Observaciones" items={itemsObservaciones(datos)} />
        <Prosa titulo="Análisis" texto={datos.r.contenido} />
        <AnexoIncidentes datos={datos} />
      </>
    )
  }
  if (!plantilla) {
    // Formato propio: sus tarjetas solo existen en el PDF. Aquí va un resumen que no se hace pasar
    // por una plantilla (cifras clave y la tendencia principal) y la nota de dónde está el detalle.
    const formato = datos.r.formato_nombre
    return (
      <>
        <Encabezado datos={datos} />
        <Seccion titulo="Resumen del reporte" sub={formato ? `Formato propio · ${formato}` : 'Formato propio'}>
          <T size={11} lh={16} color={P.textSecondary}>
            Este formato tiene su propio diseño: aquí ves las cifras clave y la tendencia principal. Toca «Abrir PDF» para ver el reporte completo.
          </T>
        </Seccion>
        <Kpis items={itemsKpis(datos, true)} />
        <TendenciaSeccion datos={datos} codigo={datos.graficas.principal} />
      </>
    )
  }
  // Operativo detallado
  return (
    <>
      <Encabezado datos={datos} />
      <Kpis items={itemsKpis(datos, true)} />
      <TarjetasVariables datos={datos} />
      <TendenciaSeccion datos={datos} codigo={datos.graficas.principal} />
      <BarrasSeccion datos={datos} tipo="cumplimiento" />
      <CalorSeccion datos={datos} />
      <Disponibilidad datos={datos} />
      <Prosa titulo="Análisis" texto={datos.r.contenido} />
      <AnexoLecturas datos={datos} />
    </>
  )
}

export function InformeVista({ reporte, onVolver, onPdf, abriendo, aviso }) {
  const datos = prepararInforme(reporte)
  const zona = (
    <>
      <Cabecera titulo="Reporte" onVolver={onVolver} />
      <T size={13} lh={19} color={colors.dark.textSecondary} numberOfLines={2}>
        {datos.titulo}
      </T>
      <View style={{ flexDirection: 'row', marginTop: 4 }}>
        <Button variant="secondary" size="sm" icon="download" accessibilityLabel="Abrir PDF del reporte" loading={!!abriendo} onPress={onPdf}>
          Abrir PDF
        </Button>
      </View>
    </>
  )
  return (
    <Pantalla zona={zona} pestanas={false} compacta>
      {aviso ? <Alerta tono={aviso.tono} titulo={aviso.titulo} texto={aviso.texto} /> : null}
      <View style={s.documento}>
        <Documento datos={datos} />
      </View>
    </Pantalla>
  )
}

const s = StyleSheet.create({
  documento: { backgroundColor: P.surface, borderRadius: 16, padding: 16, gap: 12, borderWidth: 1, borderColor: P.border },
  encabezado: { paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: P.textPrimary, gap: 3 },
  membrete: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingBottom: 4, borderBottomWidth: 1, borderBottomColor: P.border },
  seccion: { borderWidth: 1, borderColor: P.border, borderRadius: 8, padding: 10, backgroundColor: P.surface, gap: 4, minWidth: 0 },
  cabezaSeccion: { flexDirection: 'column', alignItems: 'flex-start', gap: 2, marginBottom: 2 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kpi: { flexGrow: 1, flexBasis: '46%', minWidth: 118, borderWidth: 1, borderColor: P.border, borderRadius: 8, padding: 9, gap: 2, backgroundColor: P.surface },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  punto: { width: 6, height: 6, borderRadius: 3 },
  pista: { height: 4, borderRadius: 99, backgroundColor: P.chartGrid, overflow: 'hidden' },
  barra: { height: '100%', borderRadius: 99 },
  viñetaFila: { flexDirection: 'row', gap: 7, alignItems: 'flex-start' },
  viñeta: { width: 4, height: 4, borderRadius: 2, backgroundColor: P.success, marginTop: 6 },
  etiquetaHoja: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  lineaHoja: { flex: 1, height: 1, backgroundColor: P.border },
  itemAnexo: { gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: P.border },
})
