import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppState, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useIsFocused } from '@react-navigation/native'
import { Cabecera } from '../../../components/Cabecera'
import { EstadoError } from '../../../components/EstadoError'
import { HojaInferior } from '../../../components/HojaInferior'
import { Pantalla } from '../../../components/Pantalla'
import { Aparece, Button, Card, Chip, FilaOpcion, Icon, IconButton, Skeleton, T, Tabs } from '../../../components/ui'
import { useTema } from '../../../context/TemaContext'
import { useDatos } from '../../../hooks/useDatos'
import { colors, control } from '../../../theme'
import * as analiticaApi from '../../../services/analitica'
import * as dispositivosApi from '../../../services/dispositivos'
import * as organizacionesApi from '../../../services/organizaciones'
import { escucharPanel } from '../../../services/tiempoReal'
import { pagina } from '../../../utils/convertir'
import { CLAVES_DATOS } from '../../../utils/claveDatos.mjs'
import { haceCuanto, periodo as periodoTexto } from '../../../utils/formato'
import { TarjetaTablero } from './Tarjetas'
import { NOMBRE_VARIABLE, PERIODOS_BARRA } from './datos'

const NOMBRE_DIMENSION = { area: 'Área', dispositivo: 'Dispositivo', variable: 'Variable', nivel: 'Nivel', estado: 'Estado' }

// Consulta la página en vivo. Al cambiar filtros o página conserva los datos anteriores para que
// las tarjetas no parpadeen; solo la primera carga muestra esqueletos.
function useConsultaPagina({ tarjetas, filtros, cruzado }) {
  const [res, setRes] = useState({ estado: 'cargando', datos: null, error: null, actualizando: false })
  const [vuelta, setVuelta] = useState(0)
  const [recargando, setRecargando] = useState(false)
  const clave = JSON.stringify({ tarjetas, filtros, cruzado })

  useEffect(() => {
    let vivo = true
    // eslint-disable-next-line react/set-state-in-effect -- la consulta en vivo se refleja en la pantalla
    setRes((r) => ({ ...r, estado: r.datos ? 'listo' : 'cargando', actualizando: Boolean(r.datos), error: null }))
    analiticaApi
      .consultar({ tarjetas, filtros, cruzado })
      .then((datos) => vivo && setRes({ estado: 'listo', datos, error: null, actualizando: false }))
      .catch((error) => vivo && setRes((r) => ({ ...r, estado: r.datos ? 'listo' : 'error', error, actualizando: false })))
      .finally(() => setRecargando(false))
    return () => {
      vivo = false
    }
    // La clave normalizada reúne tarjetas, filtros y filtro cruzado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, vuelta])

  const refrescar = useCallback((visible = false) => {
    if (visible) setRecargando(true)
    setVuelta((v) => v + 1)
  }, [])

  return { ...res, recargando, refrescar }
}

function OrdenFilas({ tarjetas, datos, propiedades }) {
  const ordenadas = [...tarjetas].sort((a, b) => a.y - b.y || a.x - b.x)
  // Primero los KPI en cuadrícula de dos columnas compactas (también en 320–360 px); debajo, las
  // gráficas y listas a todo el ancho, en el mismo orden del tablero.
  const kpis = ordenadas.filter((tarjeta) => tarjeta.tipo === 'kpi')
  const resto = ordenadas.filter((tarjeta) => tarjeta.tipo !== 'kpi')
  const filasKpi = []
  for (let i = 0; i < kpis.length; i += 2) filasKpi.push([kpis[i], kpis[i + 1] || null])
  let indice = 0
  return (
    <>
      {filasKpi.map((fila) => (
        <Aparece key={`kpi-${fila[0].id}`} indice={indice++}>
          <View style={s.filaKpis}>
            {fila.map((tarjeta, i) =>
              tarjeta ? (
                <View key={tarjeta.id} style={s.celdaKpi}>
                  <TarjetaTablero tarjeta={tarjeta} datos={datos?.tarjetas?.[tarjeta.id]} {...propiedades(tarjeta)} />
                </View>
              ) : (
                <View key={`hueco-${i}`} style={s.celdaKpi} />
              ),
            )}
          </View>
        </Aparece>
      ))}
      {resto.map((tarjeta) => (
        <Aparece key={tarjeta.id} indice={indice++}>
          <TarjetaTablero tarjeta={tarjeta} datos={datos?.tarjetas?.[tarjeta.id]} {...propiedades(tarjeta)} />
        </Aparece>
      ))}
    </>
  )
}

// Hoja para elegir la página del tablero: nombres completos y check en la actual. Sustituye a la fila de
// chips horizontal, que en el celular se cortaba.
function HojaPaginas({ abierto, paginas, actualId, onElegir, alCerrar }) {
  const { c } = useTema()
  return (
    <HojaInferior visible={abierto} titulo="Página" onCerrar={alCerrar} etiquetaCerrar="Cerrar páginas" maxHeight="78%" gap={8}>
      <T size={12} color={c.textMuted}>Elige la página del tablero</T>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingTop: 4, paddingBottom: 8, gap: 8 }}>
        {paginas.map((pagina) => {
          const n = pagina.tarjetas?.length || 0
          return (
            <FilaOpcion
              key={pagina.id}
              icono="layout-dashboard"
              activo={pagina.id === actualId}
              onPress={() => onElegir(pagina.id)}
              accessibilityLabel={`Ir a ${pagina.nombre}`}
            >
              <T peso={700} size={13} lh={18} numberOfLines={2}>{pagina.nombre}</T>
              <T size={11} lh={15} color={c.textMuted}>{`${n} ${n === 1 ? 'tarjeta' : 'tarjetas'}`}</T>
            </FilaOpcion>
          )
        })}
      </ScrollView>
    </HojaInferior>
  )
}

// Carga inicial con la silueta del diseño nuevo: dos filas de dos KPI y una gráfica.
function CargandoTablero() {
  const { c } = useTema()
  return (
    <View style={{ gap: 10 }}>
      {[0, 1].map((fila) => (
        <View key={fila} style={s.filaKpis}>
          {[0, 1].map((col) => (
            <Card key={col} padding="sm" style={{ flex: 1, borderRadius: 16, padding: 10, gap: 6, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
              <Skeleton width="58%" height={11} />
              <Skeleton width="45%" height={22} />
              <Skeleton width="72%" height={10} />
              <Skeleton height={24} />
            </Card>
          ))}
        </View>
      ))}
      <Card padding="sm" style={{ borderRadius: 16, padding: 12, gap: 8, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
        <Skeleton width="42%" height={12} />
        <Skeleton height={150} />
      </Card>
    </View>
  )
}

// Hoja de filtros: áreas y dispositivos (acotados por las áreas). Se aplica con «Listo».
function HojaFiltros({ abierto, areas, dispositivos, filtros, alCerrar, alAplicar }) {
  const { c } = useTema()
  const [borrador, setBorrador] = useState(filtros)
  useEffect(() => {
    if (abierto) setBorrador({ ...filtros, areas: [...filtros.areas], dispositivos: [...filtros.dispositivos] })
    // Solo al abrir: los cambios de la consulta no deben pisar lo que se está eligiendo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto])
  const dispositivosVisibles = dispositivos.filter((d) => !borrador.areas.length || borrador.areas.includes(d.area))
  const alternarArea = (num) => {
    const areasNuevas = borrador.areas.includes(num) ? borrador.areas.filter((x) => x !== num) : [...borrador.areas, num]
    const dispositivosNuevos = borrador.dispositivos.filter((d) => {
      const dispositivo = dispositivos.find((x) => x.num === d)
      return !areasNuevas.length || (dispositivo && areasNuevas.includes(dispositivo.area))
    })
    setBorrador((b) => ({ ...b, areas: areasNuevas, dispositivos: dispositivosNuevos }))
  }
  const alternarDispositivo = (num) => {
    setBorrador((b) => ({ ...b, dispositivos: b.dispositivos.includes(num) ? b.dispositivos.filter((x) => x !== num) : [...b.dispositivos, num] }))
  }
  return (
    <HojaInferior visible={abierto} onCerrar={alCerrar} etiquetaCerrar="Cerrar filtros" maxHeight="85%" paddingHorizontal={0} gap={8}>
      <View style={s.hojaCabeza}>
        <T peso={700} size={18}>Filtros</T>
        <IconButton icon="x" label="Cerrar filtros" variant="ghost" size="sm" onPress={alCerrar} />
      </View>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 16, gap: 18 }}>
        <View style={{ gap: 8 }}>
          <T mayus color={c.textMuted}>Áreas</T>
          <View style={s.filtros}>
            <Chip selected={!borrador.areas.length} onPress={() => setBorrador((b) => ({ ...b, areas: [], dispositivos: [] }))}>Todas</Chip>
            {areas.map((area) => (
              <Chip key={area.num} selected={borrador.areas.includes(area.num)} onPress={() => alternarArea(area.num)}>
                {area.nombre}
              </Chip>
            ))}
          </View>
        </View>
        <View style={{ gap: 8 }}>
          <T mayus color={c.textMuted}>Dispositivos</T>
          <View style={s.filtros}>
            <Chip selected={!borrador.dispositivos.length} onPress={() => setBorrador((b) => ({ ...b, dispositivos: [] }))}>Todos</Chip>
            {dispositivosVisibles.map((dispositivo) => (
              <Chip key={dispositivo.num} selected={borrador.dispositivos.includes(dispositivo.num)} onPress={() => alternarDispositivo(dispositivo.num)}>
                {dispositivo.nombre}
              </Chip>
            ))}
          </View>
        </View>
      </ScrollView>
      <View style={[s.hojaAcciones, { borderTopColor: c.border }]}>
        <Button variant="secondary" size="md" block onPress={() => { alAplicar(borrador); alCerrar() }}>
          Listo
        </Button>
      </View>
    </HojaInferior>
  )
}

function ChipCruzado({ etiqueta, onQuitar }) {
  const { c } = useTema()
  return (
    <Pressable
      onPress={onQuitar}
      accessibilityRole="button"
      accessibilityLabel={`Quitar filtro ${etiqueta}`}
      style={({ pressed }) => [s.chipCruzado, { backgroundColor: c.surfaceMuted, borderColor: c.border }, pressed && { opacity: 0.7 }]}
    >
      <T size={12} peso={600} numberOfLines={1}>{etiqueta}</T>
      <Icon name="x" size={13} color={c.textMuted} />
    </Pressable>
  )
}

// Vista de solo lectura de un tablero de Analítica dentro de Reportes: barra compacta de periodo y
// página, filtros, KPI en cuadrícula de dos columnas y gráficas/listas debajo a todo el ancho.
export function TableroScreen({ navigation, route }) {
  const { c } = useTema()
  const { width } = useWindowDimensions()
  // En 320 px los tres periodos ya ocupan casi todo el ancho: la página pasa debajo, en la misma barra.
  const barraAngosta = width < 360
  const tablero = route?.params?.tablero
  const paginas = tablero?.conf?.paginas || []
  const [paginaId, setPaginaId] = useState(paginas[0]?.id || null)
  const [filtros, setFiltros] = useState({
    periodo: tablero?.conf?.filtros?.periodo || '30d',
    areas: [],
    dispositivos: [],
    desde: '',
    hasta: '',
  })
  const [cruzado, setCruzado] = useState(null)
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false)
  const [paginasAbiertas, setPaginasAbiertas] = useState(false)
  const [hallazgos, setHallazgos] = useState({})
  const [generando, setGenerando] = useState({})
  const [errorHallazgos, setErrorHallazgos] = useState({})
  const [, setLatido] = useState(0)
  const timerEvento = useRef(null)
  const enfocada = useIsFocused()

  const catalogos = useDatos(
    () => Promise.all([organizacionesApi.areas().then(pagina), dispositivosApi.lista().then(pagina)]).then(([areas, dispositivos]) => ({ areas, dispositivos })),
    [],
    { clave: CLAVES_DATOS.tableroCatalogos },
  )
  const areas = useMemo(() => catalogos.datos?.areas || [], [catalogos.datos])
  const dispositivos = useMemo(() => catalogos.datos?.dispositivos || [], [catalogos.datos])
  const paginaActual = paginas.find((p) => p.id === paginaId) || paginas[0]
  const tarjetas = paginaActual?.tarjetas || []
  const consulta = useConsultaPagina({ tarjetas, filtros, cruzado })
  const incluyeAhora = filtros.periodo !== 'mes_anterior'
  const etiquetaPeriodo = PERIODOS_BARRA.find(([id]) => id === filtros.periodo)?.[1] || ''
  const rangoPeriodo = consulta.datos?.periodo
  const textoPeriodo = etiquetaPeriodo
    ? 'Personalizado'
    : rangoPeriodo
      ? periodoTexto(rangoPeriodo.inicio, rangoPeriodo.fin)
      : 'Personalizado'

  // Texto «Actualizado hace…» sin parpadeos: se refresca cada 5 s.
  useEffect(() => {
    const timer = setInterval(() => setLatido((v) => v + 1), 5000)
    return () => clearInterval(timer)
  }, [])

  // En vivo: el mismo WebSocket de la app, con 5 s para agrupar eventos, y 60 s si el periodo
  // incluye «ahora». Se pausa al salir de la pantalla y con la app en segundo plano.
  useEffect(() => {
    if (!enfocada) return undefined
    const desuscribir = escucharPanel(() => {
      if (AppState.currentState !== 'active') return
      clearTimeout(timerEvento.current)
      timerEvento.current = setTimeout(() => consulta.refrescar(false), 5000)
    })
    const intervalo = incluyeAhora
      ? setInterval(() => {
          if (AppState.currentState === 'active') consulta.refrescar(false)
        }, 60000)
      : null
    const alVolver = (estado) => {
      if (estado === 'active') consulta.refrescar(false)
    }
    const suscripcion = AppState.addEventListener('change', alVolver)
    return () => {
      desuscribir()
      clearTimeout(timerEvento.current)
      clearInterval(intervalo)
      suscripcion.remove()
    }
    // `consulta.refrescar` es estable; solo importa el foco y si el periodo incluye ahora.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enfocada, incluyeAhora])

  const etiquetaCruzado = useMemo(() => {
    if (!cruzado) return ''
    if (cruzado.dimension === 'area') return areas.find((a) => String(a.num) === String(cruzado.valor))?.nombre || `Área ${cruzado.valor}`
    if (cruzado.dimension === 'dispositivo') return dispositivos.find((d) => String(d.num) === String(cruzado.valor))?.nombre || `Dispositivo ${cruzado.valor}`
    if (cruzado.dimension === 'variable') return NOMBRE_VARIABLE[cruzado.valor] || String(cruzado.valor)
    return String(cruzado.valor)
  }, [cruzado, areas, dispositivos])

  if (!tablero) {
    return (
      <Pantalla zona={<Cabecera titulo="Tablero" onVolver={() => navigation.goBack()} />} pestanas={false}>
        <Card padding="sm" style={{ borderRadius: 22, gap: 8 }}>
          <T peso={700}>No se encontró el tablero</T>
          <T size={13} color={c.textSecondary}>Vuelve a la lista de tableros e inténtalo de nuevo.</T>
          <Button variant="secondary" size="sm" onPress={() => navigation.goBack()}>Volver</Button>
        </Card>
      </Pantalla>
    )
  }

  // Cuenta grupos de filtros activos, como la barra de la web, no cada selección.
  const activos =
    (filtros.areas.length ? 1 : 0) +
    (filtros.dispositivos.length ? 1 : 0)
  const seleccionarCruzado = (tarjeta, seleccion) => {
    if (!seleccion?.dimension || seleccion.valor == null) return
    setCruzado((actual) =>
      actual && actual.dimension === seleccion.dimension && String(actual.valor) === String(seleccion.valor)
        ? null
        : { ...seleccion, origen: tarjeta.id },
    )
  }
  const cambiarPagina = (id) => {
    setPaginaId(id)
    setCruzado(null)
  }
  const elegirPagina = (id) => {
    if (id !== paginaActual?.id) cambiarPagina(id)
    setPaginasAbiertas(false)
  }
  const aplicarFiltros = (nuevos) => {
    setFiltros((f) => ({ ...f, ...nuevos }))
    setCruzado(null)
  }
  const cambiarPeriodo = (periodo) => {
    setFiltros((f) => ({ ...f, periodo, desde: '', hasta: '' }))
    setCruzado(null)
  }
  const generarHallazgos = async (tarjeta) => {
    setGenerando((m) => ({ ...m, [tarjeta.id]: true }))
    setErrorHallazgos((m) => ({ ...m, [tarjeta.id]: false }))
    try {
      const respuesta = await analiticaApi.hallazgos({ tarjetas, filtros, cruzado })
      setHallazgos((m) => ({ ...m, [tarjeta.id]: respuesta }))
    } catch {
      setErrorHallazgos((m) => ({ ...m, [tarjeta.id]: true }))
    } finally {
      setGenerando((m) => ({ ...m, [tarjeta.id]: false }))
    }
  }
  const propiedades = (tarjeta) => ({
    cargando: consulta.actualizando || !consulta.datos,
    seleccion: cruzado?.origen === tarjeta.id ? cruzado : null,
    alSeleccionar: (seleccion) => seleccionarCruzado(tarjeta, seleccion),
    alGenerarHallazgos: generarHallazgos,
    generando: generando[tarjeta.id],
    hallazgos: hallazgos[tarjeta.id],
    errorHallazgos: errorHallazgos[tarjeta.id],
    alReintentar: () => consulta.refrescar(false),
  })

  const zona = (
    <>
      <Cabecera titulo={tablero.nombre} onVolver={() => navigation.goBack()} />
      <T size={12} lh={17} color={colors.dark.textSecondary} numberOfLines={2}>
        {tablero.descripcion || 'Tablero de Analítica · solo consulta'}
      </T>
    </>
  )

  return (
    <Pantalla zona={zona} pestanas={false} compacta onRecargar={() => consulta.refrescar(true)} recargando={consulta.recargando}>
      {/* Barra compacta: periodo y página en una sola fila (en 320 px la página pasa debajo); debajo
          filtros (áreas/dispositivos) y el «Actualizado hace…» discreto. El botón de actualizar se
          quitó: jalar para refrescar ya lo hace. */}
      <View style={[s.barraSuperior, barraAngosta && s.barraSuperiorAngosta]}>
        <Tabs
          compacto
          items={PERIODOS_BARRA.map(([id, label]) => ({ id, label }))}
          value={etiquetaPeriodo ? filtros.periodo : ''}
          onChange={cambiarPeriodo}
          tipo="filtro"
          accessibilityLabel="Periodo"
        />
        {paginas.length > 1 && paginaActual ? (
          <Pressable
            onPress={() => setPaginasAbiertas(true)}
            accessibilityRole="button"
            accessibilityLabel={`Página: ${paginaActual.nombre}. Cambiar página`}
            accessibilityState={{ expanded: paginasAbiertas }}
            hitSlop={{ top: 4, bottom: 4 }}
            style={({ pressed }) => [
              s.selectorPagina,
              !barraAngosta && s.selectorPaginaFila,
              { backgroundColor: c.controlFondo, borderColor: c.controlBorde },
              pressed && { opacity: 0.7 },
            ]}
          >
            <T peso={600} size={12} lh={16} color={c.textPrimary} numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
              {paginaActual.nombre}
            </T>
            <Icon name="chevron-down" size={12} color={c.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {/* El periodo personalizado está retirado por ahora (igual que en la web): solo se muestra
          el rango si el tablero ya trae uno guardado. */}
      {!etiquetaPeriodo ? (
        <T size={11} lh={15} color={c.textSecondary} numberOfLines={2}>{textoPeriodo}</T>
      ) : null}

      <View style={s.barraAcciones}>
        <Button variant="secondary" size="sm" icon="sliders-horizontal" onPress={() => setFiltrosAbiertos(true)}>
          {`Filtros${activos ? ` · ${activos}` : ''}`}
        </Button>
        <T size={11} lh={15} color={c.textMuted} style={{ flex: 1, textAlign: 'right' }}>
          {consulta.actualizando
            ? 'Actualizando…'
            : consulta.datos?.generado
              ? `Actualizado ${haceCuanto(consulta.datos.generado).toLowerCase()}`
              : consulta.estado === 'error'
                ? 'Sin conexión'
                : 'Cargando…'}
        </T>
      </View>

      {cruzado ? (
        <View style={s.filtros}>
          <Aparece>
            <ChipCruzado etiqueta={`${NOMBRE_DIMENSION[cruzado.dimension] || 'Filtro'}: ${etiquetaCruzado}`} onQuitar={() => setCruzado(null)} />
          </Aparece>
        </View>
      ) : null}

      {consulta.error && consulta.datos ? (
        <Pressable onPress={() => consulta.refrescar(false)} accessibilityRole="button" style={[s.aviso, { backgroundColor: c.warningSoft }]}>
          <Icon name="triangle-alert" size={14} color={c.warning} />
          <T size={12} color={c.warning} style={{ flex: 1 }}>No se pudo actualizar. Toca para reintentar.</T>
        </Pressable>
      ) : null}

      {consulta.estado === 'error' && !consulta.datos ? (
        <EstadoError mensaje="Revisa tu conexión a internet e inténtalo de nuevo." onReintentar={() => consulta.refrescar(false)} />
      ) : !paginaActual || !tarjetas.length ? (
        <Card padding="sm" style={{ borderRadius: 16, gap: 8, padding: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="layout-dashboard" size={18} color={c.textMuted} />
            <T peso={700} size={14}>Tablero sin tarjetas</T>
          </View>
          <T size={12} color={c.textSecondary}>Este tablero todavía no tiene tarjetas.</T>
        </Card>
      ) : !consulta.datos ? (
        <CargandoTablero />
      ) : (
        <OrdenFilas tarjetas={tarjetas} datos={consulta.datos} propiedades={propiedades} />
      )}

      <HojaFiltros
        abierto={filtrosAbiertos}
        areas={areas}
        dispositivos={dispositivos}
        filtros={filtros}
        alCerrar={() => setFiltrosAbiertos(false)}
        alAplicar={aplicarFiltros}
      />
      <HojaPaginas
        abierto={paginasAbiertas}
        paginas={paginas}
        actualId={paginaActual?.id}
        onElegir={elegirPagina}
        alCerrar={() => setPaginasAbiertas(false)}
      />
    </Pantalla>
  )
}

const s = StyleSheet.create({
  filtros: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 1 },
  barraSuperior: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barraSuperiorAngosta: { flexDirection: 'column', alignItems: 'stretch', gap: 6 },
  barraAcciones: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectorPagina: { minHeight: control.altoSm, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 999, borderWidth: control.borde },
  selectorPaginaFila: { flex: 1, minWidth: 0 },
  filaKpis: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  celdaKpi: { flex: 1, minWidth: 0 },
  chipCruzado: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, maxWidth: '100%' },
  aviso: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12 },
  hojaCabeza: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  hojaAcciones: { padding: 16, borderTopWidth: 1 },
})
