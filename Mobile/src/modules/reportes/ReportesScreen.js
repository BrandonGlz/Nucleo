import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, BackHandler, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { Alerta } from '../../components/Alerta'
import { Cabecera } from '../../components/Cabecera'
import { EstadoError, EstadoVacio } from '../../components/EstadoError'
import { HojaInferior } from '../../components/HojaInferior'
import { Pantalla } from '../../components/Pantalla'
import { Aparece, Badge, Button, Chip, IconButton, Input, Skeleton, T, Tabs } from '../../components/ui'
import { useTema } from '../../context/TemaContext'
import { useAnimaciones } from '../../context/PreferenciasContext'
import { useDatos } from '../../hooks/useDatos'
import * as reportesApi from '../../services/reportes'
import { CLAVES_DATOS } from '../../utils/claveDatos.mjs'
import { cuando, fechaLarga, hora, periodo } from '../../utils/formato'
import { colors } from '../../theme'
import { ListaTableros } from './tableros/ListaTableros'
import { InformeVista } from './InformeVista'

const ORIGEN = {
  MANUAL: { icono: 'user', texto: 'Manual' },
  PROGRAMADO: { icono: 'calendar-clock', texto: 'Programado' },
  AGENTE: { icono: 'sparkles', texto: 'Nico AI' },
  NICO: { icono: 'sparkles', texto: 'Nico AI' },
}
const ORIGENES = [
  ['', 'Todos'],
  ['MANUAL', 'Manual'],
  ['PROGRAMADO', 'Programado'],
  ['AGENTE', 'Nico AI'],
]
// Estado real de la generación en segundo plano.
const ESTADOS = {
  GENERANDO: { label: 'Generando…', tone: 'warning', icon: 'clock' },
  LISTO: { label: 'Listo', tone: 'success', icon: 'circle-check' },
  ENVIADO: { label: 'Enviado por correo', tone: 'success', icon: 'circle-check' },
  FALLO: { label: 'Falló', tone: 'danger', icon: 'triangle-alert' },
}
const estadoDe = (r) => ESTADOS[r.estado] ?? (r.origen === 'PROGRAMADO' ? ESTADOS.ENVIADO : ESTADOS.LISTO)
const listo = (r) => ['LISTO', 'ENVIADO'].includes(r.estado ?? 'LISTO')
const PERIODOS = [
  ['todos', 'Todos'],
  ['mes', 'Este mes'],
  ['pasado', 'Mes pasado'],
  ['7d', 'Últimos 7 días'],
]
function rangoDe(id) {
  const hoy = new Date()
  const inicioMes = (f) => new Date(f.getFullYear(), f.getMonth(), 1)
  if (id === 'mes') return { desde: inicioMes(hoy).toISOString(), hasta: new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1).toISOString() }
  if (id === 'pasado') return { desde: new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1).toISOString(), hasta: inicioMes(hoy).toISOString() }
  if (id === '7d') return { desde: new Date(hoy.getTime() - 7 * 86400000).toISOString(), hasta: new Date(hoy.getTime() + 86400000).toISOString() }
  return {}
}
// Espera a que la persona deje de escribir: la búsqueda va a la API y no conviene pedir
// una consulta por cada letra.
function useTextoConEspera(texto, espera = 350) {
  const [valor, setValor] = useState(texto)
  useEffect(() => {
    const timer = setTimeout(() => setValor(texto), espera)
    return () => clearTimeout(timer)
  }, [texto, espera])
  return valor
}

// Un reporte en una tarjeta compacta (sin tablas): título formato · área, periodo y fecha de
// generación en una línea, insignia solo si no está listo, resumen corto y el PDF al tocar la
// tarjeta. El «⋯» abre las opciones (historial de envíos). `resaltar` marca el aviso de la campana.
function EsqueletoReporte() {
  const { c } = useTema()
  return (
    <View style={[s.tarjeta, { backgroundColor: c.surface }]} accessibilityLabel="Cargando reporte">
      <View style={s.filaTarjeta}>
        <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
          <Skeleton width="74%" height={14} />
          <Skeleton width="58%" height={11} />
          <View style={{ gap: 5 }}>
            <Skeleton width="100%" height={11} />
            <Skeleton width="86%" height={11} />
          </View>
        </View>
        <Skeleton width={32} height={32} round />
      </View>
    </View>
  )
}

const TarjetaReporte = memo(function TarjetaReporte({ r, resaltar, abriendo, onAbrir, onOpciones }) {
  const { c } = useTema()
  const titulo = r.tituloCorto || r.titulo || `Reporte R-${String(r.num).padStart(4, '0')}`
  const est = estadoDe(r)
  const insignia = r.archivado
    ? { tone: 'neutral', icon: 'circle-x', label: 'Archivado' }
    : listo(r)
      ? null
      : est
  const resumen = r.contenido ? r.contenido.replace(/[#*_>`]/g, '').replace(/\s+/g, ' ').trim() : ''
  const meta = `${periodo(r.periodo_inicio, r.periodo_fin)} · Generado ${cuando(r.fecha_generacion, ', ')}`
  const etiqueta =
    r.estado === 'FALLO'
      ? `Reporte ${titulo}, falló. ${r.error || 'No se pudo generar.'}`
      : r.estado === 'GENERANDO'
        ? `Reporte ${titulo}, generándose`
        : `Abrir PDF de ${titulo}. ${meta}.`
  return (
    <View style={[s.tarjeta, { backgroundColor: resaltar ? c.accentSoft : c.surface }]}>
      <View style={s.filaTarjeta}>
        <Pressable
          onPress={() => onAbrir(r)}
          disabled={abriendo}
          accessibilityRole="button"
          accessibilityLabel={etiqueta}
          accessibilityState={{ busy: !!abriendo }}
          style={({ pressed }) => [s.cuerpo, pressed && { opacity: 0.8 }]}
        >
          <View style={s.tituloFila}>
            <T peso={700} size={15} lh={20} numberOfLines={2} style={{ flex: 1, minWidth: 0 }}>
              {titulo}
            </T>
            {insignia ? (
              <Badge tone={insignia.tone} icon={insignia.icon}>
                {insignia.label}
              </Badge>
            ) : null}
          </View>
          <T size={11} lh={15} color={c.textMuted} numberOfLines={1}>
            {meta}
          </T>
          {r.estado === 'FALLO' && r.error ? (
            <T size={12} lh={17} color={c.danger} numberOfLines={2}>
              {r.error}
            </T>
          ) : resumen ? (
            <T size={12} lh={17} color={c.textSecondary} numberOfLines={2}>
              {resumen}
            </T>
          ) : null}
        </Pressable>
        <View style={s.menu}>
          {abriendo ? (
            <View style={s.cargando} accessible accessibilityLabel="Abriendo PDF">
              <ActivityIndicator size="small" color={c.accent} />
            </View>
          ) : (
            <IconButton
              icon="ellipsis"
              label={`Opciones del reporte R-${String(r.num).padStart(4, '0')}`}
              variant="ghost"
              size="sm"
              onPress={() => onOpciones(r)}
            />
          )}
        </View>
      </View>
    </View>
  )
})

// Filtros de la lista en hoja: origen y periodo. Se aplican al instante, como en la web; «Limpiar»
// deja los dos en «Todos» sin tocar la búsqueda.
function HojaFiltros({ visible, origen, periodo, onOrigen, onPeriodo, onLimpiar, onCerrar }) {
  const { c } = useTema()
  const activos = (origen ? 1 : 0) + (periodo !== 'todos' ? 1 : 0)
  return (
    <HojaInferior visible={visible} titulo="Filtros" onCerrar={onCerrar} etiquetaCerrar="Cerrar filtros" maxHeight="80%" gap={14}>
      <View style={{ gap: 8 }}>
        <T mayus color={c.textMuted}>
          Origen
        </T>
        <View style={s.chips}>
          {ORIGENES.map(([valor, etiqueta]) => (
            <Chip key={valor || 'todos'} selected={origen === valor} onPress={() => onOrigen(valor)}>
              {etiqueta}
            </Chip>
          ))}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <T mayus color={c.textMuted}>
          Periodo
        </T>
        <View style={s.chips}>
          {PERIODOS.map(([valor, etiqueta]) => (
            <Chip key={valor} selected={periodo === valor} onPress={() => onPeriodo(valor)}>
              {etiqueta}
            </Chip>
          ))}
        </View>
      </View>
      <View style={s.accionesHoja}>
        {activos ? (
          <View style={{ flex: 1 }}>
            <Button variant="secondary" size="md" block accessibilityLabel="Limpiar filtros" onPress={onLimpiar}>
              Limpiar
            </Button>
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Button variant="secondary" size="md" block onPress={onCerrar}>
            Listo
          </Button>
        </View>
      </View>
    </HojaInferior>
  )
}

// Menú «⋯» de cada tarjeta: la acción de consulta es el historial de envíos. El menú espera a
// terminar de bajar antes de abrir la hoja de envíos para no apilar dos modales en Android.
function HojaAcciones({ reporte, onCerrar, onEnvios, onPdf }) {
  const { c } = useTema()
  const [ultimo, setUltimo] = useState(reporte)
  const [elegido, setElegido] = useState(null)
  if (reporte && reporte !== ultimo) setUltimo(reporte)
  const r = reporte ?? ultimo
  return (
    <HojaInferior
      visible={!!reporte}
      titulo="Opciones del reporte"
      onCerrar={onCerrar}
      alCerrarse={() => {
        if (!elegido) return
        onEnvios(elegido)
        setElegido(null)
      }}
      etiquetaCerrar="Cerrar opciones"
      maxHeight="70%"
      gap={10}
    >
      <T size={12} lh={17} color={c.textMuted} numberOfLines={2}>
        {r ? `${r.tituloCorto || r.titulo || ''} · ${periodo(r.periodo_inicio, r.periodo_fin)}` : ''}
      </T>
      <Button
        variant="secondary"
        size="md"
        icon="download"
        block
        disabled={!r || !listo(r)}
        accessibilityLabel="Abrir PDF del reporte"
        onPress={() => {
          onCerrar()
          if (r) onPdf(r)
        }}
      >
        Abrir PDF
      </Button>
      <Button
        variant="secondary"
        size="md"
        icon="send"
        block
        onPress={() => {
          setElegido(r)
          onCerrar()
        }}
      >
        Historial de envíos
      </Button>
    </HojaInferior>
  )
}

// Reportes (ADMIN, SUPER y ANALISTA, como en la web): los que la cuenta puede ver, con su estado y
// fecha, y el PDF de cada uno. Se generan y programan en la web o con Nico AI; aquí solo se consultan.
export function ReportesScreen({ navigation, route }) {
  const { c } = useTema()
  const resaltado = route?.params?.num ?? null
  const aviso = route?.params?.aviso ?? null
  // La pantalla tiene dos pestañas: los reportes de siempre y los tableros de Analítica.
  // Un aviso de reporte abre directamente «Reportes», aunque se hubiera quedado en «Tableros».
  const [pestana, setPestana] = useState('reportes')
  const [busquedaTableros, setBusquedaTableros] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [origen, setOrigen] = useState('')
  const [periodo, setPeriodo] = useState('todos')
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false)
  const [menu, setMenu] = useState(null)
  // Reporte abierto en el informe (null = la lista).
  const [vista, setVista] = useState(null)
  // La app busca y filtra en la API, igual que la web: `q` y `origen` van al servidor,
  // que devuelve solo lo que coincide (con sus acentos y su paginación).
  const busquedaApi = useTextoConEspera(busqueda.trim())
  const filtrosTotales = (origen ? 1 : 0) + (periodo !== 'todos' ? 1 : 0)
  const sinFiltros = !busquedaApi && !origen && periodo === 'todos'
  useEffect(() => {
    if (!resaltado && !aviso) return
    /* eslint-disable react/set-state-in-effect -- abrir desde un aviso de reporte cambia de pestaña y limpia filtros */
    setPestana('reportes')
    // El aviso abre su reporte aunque la lista estuviera buscando algo: se limpian los
    // filtros que podrían dejarlo fuera, como hace la web.
    setBusqueda('')
    setOrigen('')
    setPeriodo('todos')
    setFiltrosAbiertos(false)
    setMenu(null)
    setVista(null)
    /* eslint-enable react/set-state-in-effect */
  }, [resaltado, aviso])
  const { estado, datos, reintentar } = useDatos(
    () => reportesApi.lista({ ...rangoDe(periodo), q: busquedaApi || undefined, origen: origen || undefined }),
    [busquedaApi, origen, periodo],
    { clave: CLAVES_DATOS.reportesLista, esVacio: (d) => !d.length && sinFiltros },
  )
  const [abriendo, setAbriendo] = useState(null)
  const [avisoPdf, setAvisoPdf] = useState(null)
  const [envios, setEnvios] = useState(null)
  const scrollRef = useRef(null)
  const desplazada = useRef(false)
  const animar = useAnimaciones()
  // La lista es un FlatList: se lleva el reporte resaltado a la vista por su posición (las filas lejanas
  // aún no existen, por eso `onScrollToIndexFailed` salta cerca y reintenta).
  const desplazarAResaltado = (num) => {
    if (num !== resaltado || desplazada.current) return
    const indice = (datos ?? []).findIndex((r) => r.num === num)
    const scroll = scrollRef.current
    if (indice < 0 || !scroll?.scrollToIndex) return
    desplazada.current = true
    scroll.scrollToIndex({ index: indice, viewOffset: 12, animated: animar })
  }
  useEffect(() => {
    desplazada.current = false
    if (!resaltado || !datos) return undefined
    // La tarjeta puede estar fuera de la ventana: se deja medir el layout y se lleva a la vista.
    const timer = setTimeout(() => desplazarAResaltado(resaltado), 80)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resaltado, datos])
  const cambiarPestana = (id) => {
    setPestana(id)
    if (id !== 'reportes') {
      setEnvios(null)
      setMenu(null)
      setFiltrosAbiertos(false)
    }
  }

  const avisar = useCallback((tono, titulo, texto) => {
    // En web el aviso va arriba de la lista; en nativo Alert.alert sí muestra el diálogo.
    if (Platform.OS === 'web') setAvisoPdf({ tono, titulo, texto })
    else Alert.alert(titulo, texto)
  }, [])

  // Un reporte que se genera o que falló no tiene informe ni PDF: se avisa y no se abre.
  const disponible = useCallback((reporte) => {
    setAvisoPdf(null)
    if (reporte?.estado === 'GENERANDO') {
      avisar('warning', 'Generando…', 'El reporte todavía se está generando. Inténtalo en unos segundos.')
      return false
    }
    if (reporte?.estado === 'FALLO') {
      avisar('danger', 'No se pudo generar', reporte.error || 'Vuelve a pedirlo desde la web o a Nico AI.')
      return false
    }
    return !!reporte
  }, [avisar])

  const abrirInforme = useCallback((reporte) => {
    if (disponible(reporte)) setVista(reporte)
  }, [disponible])

  // El botón atrás de Android cierra el informe y vuelve a la lista (no sale de Reportes).
  useEffect(() => {
    if (!vista) return undefined
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setVista(null)
      return true
    })
    return () => sub.remove()
  }, [vista])

  const abrirPdf = useCallback((reporte) => {
    if (!disponible(reporte)) return
    setAbriendo(reporte.num)
    reportesApi
      .abrirPdf(reporte.num)
      .catch((e) => avisar('danger', 'No se pudo abrir el PDF', e?.message || 'Revisa tu conexión e inténtalo de nuevo.'))
      .finally(() => setAbriendo(null))
  }, [avisar, disponible])

  // La zona oscura solo lleva lo que identifica la pantalla (título y secciones); la búsqueda y los
  // filtros van en la hoja, junto a la lista que filtran.
  const zona = (
    <>
      <Cabecera titulo="Reportes" onVolver={() => navigation.goBack()} />
      <T size={13} lh={19} color={colors.dark.textSecondary}>
        {pestana === 'reportes'
          ? datos?.length
            ? `${datos.length} ${datos.length === 1 ? 'reporte' : 'reportes'} a tu alcance`
            : 'Los reportes de tu organización o de tu área'
          : 'Los tableros de tu organización, con datos en vivo'}
      </T>
      <Tabs
        items={[
          { id: 'reportes', label: 'Reportes', icon: 'file-text' },
          { id: 'tableros', label: 'Tableros', icon: 'layout-dashboard' },
        ]}
        value={pestana}
        onChange={cambiarPestana}
        lleno
        accessibilityLabel="Secciones de reportes"
      />
    </>
  )

  const filtros =
    pestana === 'reportes' ? (
      <View style={s.barra}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Input
            icon="search"
            size="sm"
            placeholder="Buscar reporte…"
            value={busqueda}
            onChangeText={setBusqueda}
            autoCapitalize="none"
            accessibilityLabel="Buscar reporte"
          />
        </View>
        <View>
          <Button
            variant="secondary"
            size="sm"
            icon="sliders-horizontal"
            accessibilityLabel={`Filtros${filtrosTotales ? ` (${filtrosTotales})` : ''}`}
            onPress={() => setFiltrosAbiertos(true)}
          >
            Filtros
          </Button>
          {filtrosTotales ? (
            <View pointerEvents="none" style={[s.puntoFiltro, { backgroundColor: c.success, borderColor: c.controlFondo }]} />
          ) : null}
        </View>
      </View>
    ) : (
      <Input icon="search" placeholder="Buscar tablero…" value={busquedaTableros} onChangeText={setBusquedaTableros} autoCapitalize="none" accessibilityLabel="Buscar tablero" />
    )

  if (vista) {
    return (
      <InformeVista
        reporte={vista}
        onVolver={() => setVista(null)}
        onPdf={() => abrirPdf(vista)}
        abriendo={abriendo === vista.num}
        aviso={avisoPdf}
      />
    )
  }

  return (
    <Pantalla
      zona={zona}
      pestanas={false}
      compacta
      scrollRef={scrollRef}
      onRecargar={pestana === 'reportes' ? reintentar : undefined}
      lista={{
        data: pestana === 'reportes' && estado !== 'error' && estado !== 'vacio' && datos ? datos : [],
        renderItem: ({ item: r, index }) => (
          <Aparece indice={index}>
            <TarjetaReporte r={r} resaltar={r.num === resaltado} abriendo={abriendo === r.num} onAbrir={abrirInforme} onOpciones={setMenu} />
          </Aparece>
        ),
        keyExtractor: (r) => String(r.num),
        espacio: 12,
        extraData: `${resaltado ?? ''}:${abriendo ?? ''}`,
        // Las tarjetas son pocas y pesadas de medir: se dibuja de una vez un buen tramo (sin lotes sucesivos ni
        // filas que luego se retiran) y la ventana solo recorta las listas realmente largas.
        initialNumToRender: 14,
        maxToRenderPerBatch: 10,
        windowSize: 11,
        onScrollToIndexFailed: ({ index, averageItemLength }) => {
          scrollRef.current?.scrollToOffset({ offset: Math.max(0, index * averageItemLength - 12), animated: false })
          setTimeout(() => scrollRef.current?.scrollToIndex({ index, viewOffset: 12, animated: false }), 120)
        },
        pie:
          pestana === 'reportes' && datos && datos.length === 0 && estado !== 'error' && estado !== 'vacio' ? (
            <Aparece>
              <EstadoVacio icono="search" titulo="Sin coincidencias" mensaje="No hay reportes con esa búsqueda o filtros." />
            </Aparece>
          ) : pestana === 'reportes' && resaltado && datos && !datos.some((r) => r.num === resaltado) ? (
            <T size={12} color={c.textMuted} style={{ textAlign: 'center' }}>
              {`El reporte ${resaltado} ya no está a tu alcance.`}
            </T>
          ) : pestana === 'reportes' && datos?.length ? (
            <T size={12} lh={18} color={c.textMuted} style={{ textAlign: 'center', paddingHorizontal: 16 }}>
              Los reportes se piden y programan en la web o con Nico AI.
            </T>
          ) : null,
      }}
    >
      {filtros}
      {pestana === 'tableros' ? (
        <ListaTableros
          busqueda={busquedaTableros}
          onAbrir={(tablero) => navigation.navigate('TableroAnalitica', { tablero })}
        />
      ) : (
        <>
          {avisoPdf ? <Alerta tono={avisoPdf.tono} titulo={avisoPdf.titulo} texto={avisoPdf.texto} /> : null}
          {estado === 'error' ? (
            <EstadoError onReintentar={reintentar} />
          ) : estado === 'vacio' ? (
            <EstadoVacio icono="file-text" titulo="Sin reportes" mensaje="Aún no hay reportes a tu alcance. Pídelos desde la web o a Nico AI." />
          ) : !datos ? (
            [0, 1, 2].map((i) => <EsqueletoReporte key={i} />)
          ) : null}
          <HojaFiltros
            visible={filtrosAbiertos}
            origen={origen}
            periodo={periodo}
            onOrigen={setOrigen}
            onPeriodo={setPeriodo}
            onLimpiar={() => {
              setOrigen('')
              setPeriodo('todos')
            }}
            onCerrar={() => setFiltrosAbiertos(false)}
          />
          <HojaAcciones reporte={menu} onCerrar={() => setMenu(null)} onEnvios={setEnvios} onPdf={abrirPdf} />
          <HojaEnvios reporte={envios} onCerrar={() => setEnvios(null)} />
        </>
      )}
    </Pantalla>
  )
}

function HojaEnvios({ reporte, onCerrar }) {
  const { c } = useTema()
  // El último reporte se conserva mientras la hoja baja, para que no se vacíe antes de salir.
  const [ultimo, setUltimo] = useState(reporte)
  if (reporte && reporte !== ultimo) setUltimo(reporte)
  const envios = (reporte ?? ultimo)?.envios ?? []
  return (
    <HojaInferior visible={!!reporte} titulo="Historial de envíos" onCerrar={onCerrar} etiquetaCerrar="Cerrar envíos" maxHeight="78%" gap={8}>
      <T size={12} color={c.textMuted} numberOfLines={2}>
        {(reporte ?? ultimo)?.titulo ?? ''}
      </T>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingVertical: 8, gap: 8 }}>
        {envios.length === 0 ? (
          <T size={13} color={c.textMuted}>Este reporte no se ha enviado por correo</T>
        ) : envios.map((e) => (
          <View key={e.num} style={[s.envio, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={s.fila}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T peso={700} size={13}>{`${fechaLarga(e.fecha)} · ${hora(e.fecha)}`}</T>
                <T size={11} color={c.textMuted}>{`${ORIGEN[e.origen]?.texto ?? e.origen}${e.enviado_por_nombre ? ` · ${e.enviado_por_nombre}` : ''}`}</T>
              </View>
              <Badge tone={e.resultado === 'OK' ? 'success' : 'danger'} icon={e.resultado === 'OK' ? 'circle-check' : 'triangle-alert'}>
                {e.resultado === 'OK' ? 'Enviado' : 'Falló'}
              </Badge>
            </View>
            <T size={12} color={c.textSecondary} numberOfLines={2}>
              {(e.destinatarios ?? []).map((d) => d.nombre).join(', ') || 'Sin destinatarios'}
            </T>
            {e.error ? <T size={11} color={c.danger}>{e.error}</T> : null}
          </View>
        ))}
      </ScrollView>
    </HojaInferior>
  )
}

const s = StyleSheet.create({
  tarjeta: { paddingVertical: 14, paddingLeft: 16, paddingRight: 8, borderRadius: 22 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  filaTarjeta: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  cuerpo: { flex: 1, minWidth: 0, gap: 4 },
  tituloFila: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  menu: { width: 36, alignItems: 'center' },
  cargando: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  barra: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  puntoFiltro: { position: 'absolute', top: 3, right: 3, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  accionesHoja: { flexDirection: 'row', gap: 8 },
  envio: { gap: 6, padding: 12, borderRadius: 16, borderWidth: 1 },
})
