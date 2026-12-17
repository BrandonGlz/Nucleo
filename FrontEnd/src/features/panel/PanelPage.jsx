import { useMemo, useState } from 'react'
import { Card, EmptyState, PeriodFilter } from '../../design-system/componentes/index.js'
import { Select } from '../../components/Desplegable'
import { EstadoError } from '../../components/EstadoError'
import { Pantalla } from '../../components/Pantalla'
import { useAvisos } from '../../context/AvisosContext'
import { useSesion } from '../../context/SesionContext'
import { useAreasCat, useDispositivosCat, useUmbralesCat } from '../../hooks/useCatalogos'
import { useDatos } from '../../hooks/useDatos'
import { enLinea, nivelLectura, pagina, rangoUmbral, UNIDAD, VARIABLE } from '../../utils/convertir'
import { haceCuanto, hoyTexto, num } from '../../utils/formato'
import { cargarHistorial } from './datos'
import { TarjetaGrafica } from './GraficaPanel'
import { conLecturas, useUltimasLecturas } from './ultimasLecturas'
import { useCursorPanel } from './utilidadesGraficas'

// Panel principal: franja de cifras del dispositivo elegido (temperatura con su rango, humedad y
// aire) más el estado general (en línea y alertas pendientes), y debajo las gráficas del
// historial de las tres variables con un único filtro de periodo.
const PERIODO = { Hoy: 'hoy', '7 días': '7', '30 días': '30' }

const CIFRAS_CARGANDO = {
  cargando: true,
  principal: { etiqueta: 'Temperatura · cargando dispositivo', valor: '--.-', tonoValor: 'apagado', sub: 'Cargando lecturas…' },
  // La barra de rango ocupa el mismo renglón que en la franja cargada.
  barra: { desde: 30, ancho: 40, marca: 50 },
  cifras: [
    { etiqueta: 'Humedad', valor: '—', unidad: '%HR', sub: '—', tono: 'tenue' },
    { etiqueta: 'En línea', valor: '—', unidad: '/ —', sub: '—', tono: 'tenue' },
    { etiqueta: 'Aire', valor: '—', unidad: 'ppm', sub: '—', tono: 'tenue' },
    { etiqueta: 'Pendientes', valor: '—', sub: '—', tono: 'tenue' },
  ],
}

// Rótulos y tonos de la banda del Panel, los mismos de la app.
const TEXTO_NIVEL = { normal: 'En rango', warning: 'Cerca del límite', critical: 'Fuera de rango' }
const TONO_NIVEL = { normal: 'verde', warning: 'advertencia', critical: 'peligro' }

// Rango de advertencia: el mismo que usa la app en la banda del Panel («20 – 26.5 °C»).
const rangoAdvertencia = (u, unidad) =>
  u ? `${Number(u.advertencia_min)} – ${Number(u.advertencia_max)} ${unidad ?? ''}`.trim() : '—'

// Cifras de la franja negra. Las lecturas (temperatura, humedad y aire) son las últimas del
// dispositivo elegido en el selector, igual que las gráficas; «En línea» y «Pendientes» son de
// todo el alcance del usuario. Sin conexión se muestran las últimas guardadas y de cuándo son.
// `alertas` viene de AvisosProvider; null mientras no llega la primera respuesta.
function cifrasPanel({ dispositivos, umbrales }, alertas, d) {
  const vivo = enLinea(d)
  const lectura = (v) => d.lecturas.find((l) => l.variable === v)
  const umbral = (v) => umbrales.find((u) => u.dispositivo === d.num && u.variable === v)
  const ultima = d.lecturas.map((l) => l.fecha_hora).filter(Boolean).sort().at(-1) ?? d.ultima_conexion
  const cuando = ultima ? `última lectura ${haceCuanto(ultima).toLowerCase()}` : 'sin lecturas'

  const t = lectura('TEMP')
  const u = umbral('TEMP')
  const temp = t ? Number(t.valor) : null
  const nivel = temp == null ? null : nivelLectura(temp, u)
  let barra = null
  if (u) {
    const [min, max] = [Number(u.advertencia_min), Number(u.advertencia_max)]
    const escala = [min - (max - min) / 2, max + (max - min) / 2]
    const pct = (v) => Math.max(0, Math.min(100, ((v - escala[0]) / (escala[1] - escala[0])) * 100))
    barra = { desde: pct(min), ancho: pct(max) - pct(min), marca: temp == null ? pct(min) : pct(temp) }
  }

  const cifraVariable = (v) => {
    const l = lectura(v)
    const nivel = l ? nivelLectura(l.valor, umbral(v)) : null
    return {
      etiqueta: VARIABLE[v].corta,
      valor: num(l?.valor, VARIABLE[v].decimales),
      unidad: UNIDAD[v],
      sub: l ? (vivo ? rangoUmbral(umbral(v), UNIDAD[v]) : 'Última conocida') : 'Sin lecturas',
      // Cada variable conserva su color del Panel (humedad azul, aire verde) y pasa a ámbar o rojo por nivel.
      tono: !l || !vivo ? 'tenue' : nivel === 'normal' ? (v === 'HUM' ? 'azul' : 'verde') : TONO_NIVEL[nivel],
    }
  }
  const activos = dispositivos.filter(enLinea).length
  const pend = (alertas ?? []).filter((a) => a.estado === 'PENDIENTE')
  const criticas = pend.filter((a) => a.nivel === 'PELIGRO').length
  return {
    principal: {
      etiqueta: `Temperatura · ${d.nombre}${vivo ? '' : ` · ${cuando}`}`,
      valor: num(temp),
      unidad: '°C',
      tonoValor: temp == null ? 'apagado' : vivo ? undefined : 'tenue',
      tonoUnidad: vivo && nivel && nivel !== 'normal' ? TONO_NIVEL[nivel] : undefined,
      sub: temp == null
        ? 'Sin lecturas guardadas'
        : `${TEXTO_NIVEL[nivel]} · ${rangoAdvertencia(u, '°C')} · ${vivo ? cuando : 'sin conexión'}`,
      tonoSub: temp == null ? undefined : TONO_NIVEL[nivel],
    },
    barra,
    cifras: [
      cifraVariable('HUM'),
      { etiqueta: 'En línea', valor: activos, unidad: `/ ${dispositivos.length}`, sub: `${dispositivos.length - activos} sin conexión` },
      cifraVariable('AIRE'),
      {
        etiqueta: 'Pendientes', valor: alertas ? pend.length : '—', tono: pend.length ? 'peligro' : undefined,
        sub: alertas ? `${criticas} ${criticas === 1 ? 'crítica' : 'críticas'}` : '—',
      },
    ],
  }
}

// Las gráficas solo piden sus series: dispositivos, áreas, umbrales y últimas lecturas salen de
// los catálogos compartidos (useCatalogos) y de useUltimasLecturas.
export function PanelPage() {
  const { usuario, organizacion } = useSesion()
  const dispCat = useDispositivosCat()
  const areasCat = useAreasCat()
  const umbCat = useUmbralesCat()
  const ult = useUltimasLecturas()
  const { alertas, cargado: alertasListas } = useAvisos()
  const [elegido, setElegido] = useState('')
  const [periodo, setPeriodo] = useState('Hoy')
  // Cursor sincronizado de las tres gráficas
  const cursor = useCursorPanel()
  const clave = PERIODO[periodo]

  // Todo lo que la pantalla necesita al abrir se pide en paralelo; hasta tenerlo completo no se
  // elige dispositivo para no lanzar las series con datos a medias.
  const datosListos = Boolean(dispCat.datos && areasCat.datos && umbCat.datos && ult.datos)
  const datos = useMemo(() => {
    if (!datosListos) return null
    return {
      dispositivos: conLecturas(pagina(dispCat.datos), ult.datos),
      umbrales: pagina(umbCat.datos),
      areas: pagina(areasCat.datos),
    }
  }, [datosListos, dispCat.datos, umbCat.datos, areasCat.datos, ult.datos])
  const dispositivos = datos?.dispositivos ?? []
  // Mientras no se elige uno, se muestra el primero en línea (o el primero del alcance).
  const disp = elegido || String((dispositivos.find(enLinea) ?? dispositivos[0])?.num ?? '')
  const actual = dispositivos.find((d) => d.num === Number(disp))
  const area = datos?.areas.find((a) => a.num === actual?.area)
  const hist = useDatos(() => (disp ? cargarHistorial(disp, clave, actual?.lecturas) : new Promise(() => {})), [disp, clave], { clave: 'panel-historial' })

  const fuentes = [dispCat, areasCat, umbCat, ult]
  const conError = fuentes.filter((f) => f.estado === 'error')
  const cargando = fuentes.some((f) => f.estado === 'cargando')

  const encabezado = {
    eyebrow: [organizacion, hoyTexto(), area?.nombre].filter(Boolean).join(' · '),
    titulo: `Hola, ${usuario?.nombre ?? ''}`,
  }
  const filtros = (
    <div className="ui-panel-filtros">
      {(dispositivos.length > 1 || cargando) && (
        <Select
          icon="cpu"
          value={disp}
          disabled={!dispositivos.length}
          onChange={(e) => setElegido(e.target.value)}
          options={
            dispositivos.length
              ? dispositivos.map((d) => ({ value: String(d.num), label: `${d.nombre} · ${d.codigo_mqtt}` }))
              : [{ value: '', label: 'Cargando dispositivo seleccionado…' }]
          }
        />
      )}
      <PeriodFilter value={periodo} onChange={setPeriodo} />
    </div>
  )

  if (conError.length || hist.estado === 'error') {
    return (
      <Pantalla {...encabezado}>
        <EstadoError
          reintentar={() => {
            conError.forEach((f) => f.reintentar())
            if (hist.estado === 'error') hist.reintentar()
          }}
        />
      </Pantalla>
    )
  }
  if (datos && !dispositivos.length) {
    return (
      <Pantalla {...encabezado}>
        <Card className="nc-grow">
          <div className="ui-centro">
            <EmptyState icon="cpu" title="Sin dispositivos" message="Aún no hay dispositivos con mediciones a tu alcance." />
          </div>
        </Card>
      </Pantalla>
    )
  }

  const series = hist.estado === 'cargando' ? null : hist.datos
  const grafica = (variable, className) => (
    <TarjetaGrafica
      variable={variable}
      datos={series?.[variable]}
      umbral={datos?.umbrales.find((u) => u.dispositivo === actual?.num && u.variable === variable)}
      dispositivo={actual}
      periodo={clave}
      cursor={cursor}
      className={className}
    />
  )
  return (
    <Pantalla {...encabezado} acciones={filtros} cifras={actual && datos ? cifrasPanel(datos, alertasListas ? alertas : null, actual) : CIFRAS_CARGANDO}>
      {/* Temperatura arriba a todo el ancho; humedad y aire abajo, lado a lado */}
      <div className="ui-fila ui-gpanel-graficas">
        {grafica('TEMP', 'ui-gpanel-graficas__temp')}
        {grafica('HUM')}
        {grafica('AIRE')}
      </div>
    </Pantalla>
  )
}
