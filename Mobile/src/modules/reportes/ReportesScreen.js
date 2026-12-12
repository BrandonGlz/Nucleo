import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { Alerta } from '../../components/Alerta'
import { Cabecera } from '../../components/Cabecera'
import { EstadoError, EstadoVacio } from '../../components/EstadoError'
import { Pantalla } from '../../components/Pantalla'
import { Aparece, Badge, Button, Chip, IconCircle, Input, Skeleton, T, Tabs } from '../../components/ui'
import { useTema } from '../../context/TemaContext'
import { useAnimaciones } from '../../context/PreferenciasContext'
import { useDatos } from '../../hooks/useDatos'
import * as reportesApi from '../../services/reportes'
import { CLAVES_DATOS } from '../../utils/claveDatos.mjs'
import { cuando, fechaLarga, hora, miles, periodo } from '../../utils/formato'
import { colors } from '../../theme'
import { ListaTableros } from './tableros/ListaTableros'

const ORIGEN = {
  MANUAL: { icono: 'user', texto: 'Manual' },
  PROGRAMADO: { icono: 'calendar-clock', texto: 'Programado' },
  AGENTE: { icono: 'sparkles', texto: 'Nico AI' },
  NICO: { icono: 'sparkles', texto: 'Nico AI' },
}
// Estado real de la generación en segundo plano.
const ESTADOS = {
  GENERANDO: { label: 'Generando…', tone: 'warning', icon: 'clock' },
  LISTO: { label: 'Listo', tone: 'success', icon: 'circle-check' },
  ENVIADO: { label: 'Enviado por correo', tone: 'success', icon: 'circle-check' },
  FALLO: { label: 'Falló', tone: 'danger', icon: 'triangle-alert' },
}
const estadoDe = (r) => ESTADOS[r.estado] ?? (r.origen === 'PROGRAMADO' ? ESTADOS.ENVIADO : ESTADOS.LISTO)
const lecturasDe = (r) => Object.values(r.cifras?.variables ?? {}).reduce((s, v) => s + (v?.muestras ?? 0), 0)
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

// Un reporte en una tarjeta (sin tablas): periodo, estado, origen, cifras clave, un extracto del
// texto de la IA y el PDF. `resaltar` marca el que abrió el aviso de la campana.
// Misma tarjeta que el reporte real: encabezado, distintivos, texto y acciones.
function EsqueletoReporte() {
  const { c } = useTema()
  return (
    <View style={[s.tarjeta, { backgroundColor: c.surface }]} accessibilityLabel="Cargando reporte">
      <View style={s.fila}>
        <Skeleton width={32} height={32} round />
        <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
          <Skeleton width="76%" height={14} />
          <Skeleton width="52%" height={11} />
        </View>
      </View>
      <View style={s.chips}>
        <Skeleton width={86} height={24} style={{ borderRadius: 999 }} />
        <Skeleton width={74} height={24} style={{ borderRadius: 999 }} />
      </View>
      <Skeleton width="88%" height={12} />
      <View style={{ gap: 5 }}>
        <Skeleton width="100%" height={12} />
        <Skeleton width="94%" height={12} />
        <Skeleton width="68%" height={12} />
      </View>
      <View style={s.acciones}>
        <Skeleton width={104} height={36} style={{ borderRadius: 999 }} />
        <Skeleton width={82} height={36} style={{ borderRadius: 999 }} />
      </View>
    </View>
  )
}

const TarjetaReporte = memo(function TarjetaReporte({ r, resaltar, abriendo, onPdf, onEnvios }) {
  const { c } = useTema()
  const origen = ORIGEN[r.origen] ?? ORIGEN.MANUAL
  const alertas = r.cifras?.alertas?.total ?? 0
  const lecturas = lecturasDe(r)
  return (
    <View style={[s.tarjeta, { backgroundColor: c.surface }, resaltar && { borderWidth: 2, borderColor: c.accent }]}>
      <View style={s.fila}>
        <IconCircle name="file-text" size="sm" tone={resaltar ? 'success' : 'neutral'} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T peso={700} size={14} lh={19} numberOfLines={2}>
            {r.tituloCorto || r.titulo || `Reporte R-${String(r.num).padStart(4, '0')}`}
          </T>
          <T size={12} color={c.textMuted}>
            {periodo(r.periodo_inicio, r.periodo_fin)} · {r.formato_nombre || 'Predeterminado'}
          </T>
        </View>
      </View>
      <View style={s.chips}>
        <Badge tone={estadoDe(r).tone} icon={estadoDe(r).icon}>
          {estadoDe(r).label}
        </Badge>
        <Badge tone={r.origen === 'AGENTE' ? 'accent' : 'neutral'} icon={origen.icono}>
          {origen.texto}
        </Badge>
      </View>
      <T size={12} lh={17} color={c.textSecondary}>
        {`Generado ${cuando(r.fecha_generacion, ', ')} · ${miles(lecturas)} lecturas · ${alertas} ${alertas === 1 ? 'alerta' : 'alertas'}`}
      </T>
      {r.contenido ? (
        <T size={13} lh={19} numberOfLines={3}>
          {r.contenido.replace(/[#*_>`]/g, '').replace(/\s+/g, ' ').trim()}
        </T>
      ) : null}
      {r.estado === 'FALLO' && r.error ? (
        <T size={12} lh={17} color={c.danger}>
          {r.error}
        </T>
      ) : null}
      <View style={s.acciones}>
        <Button
          variant={resaltar ? 'primary' : 'secondary'}
          size="sm"
          icon="download"
          disabled={abriendo || r.estado === 'GENERANDO' || r.estado === 'FALLO'}
          onPress={() => onPdf(r.num)}
        >
          {abriendo ? 'Descargando…' : r.estado === 'GENERANDO' ? 'Generando…' : 'Abrir PDF'}
        </Button>
        <Button variant="ghost" size="sm" icon="send" onPress={() => onEnvios(r)}>
          Envíos
        </Button>
      </View>
    </View>
  )
})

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
  // La app busca y filtra en la API, igual que la web: `q` y `origen` van al servidor,
  // que devuelve solo lo que coincide (con sus acentos y su paginación).
  const busquedaApi = useTextoConEspera(busqueda.trim())
  const filtrosActivos = Boolean(busquedaApi || origen || periodo !== 'todos')
  useEffect(() => {
    if (!resaltado && !aviso) return
    /* eslint-disable react/set-state-in-effect -- abrir desde un aviso de reporte cambia de pestaña y limpia filtros */
    setPestana('reportes')
    // El aviso abre su reporte aunque la lista estuviera buscando algo: se limpian los
    // filtros que podrían dejarlo fuera, como hace la web.
    setBusqueda('')
    setOrigen('')
    setPeriodo('todos')
    /* eslint-enable react/set-state-in-effect */
  }, [resaltado, aviso])
  const { estado, datos, reintentar } = useDatos(
    () => reportesApi.lista({ ...rangoDe(periodo), q: busquedaApi || undefined, origen: origen || undefined }),
    [busquedaApi, origen, periodo],
    { clave: CLAVES_DATOS.reportesLista, esVacio: (d) => !d.length && !filtrosActivos },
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
    if (id !== 'reportes') setEnvios(null)
  }

  const abrir = useCallback((num) => {
    const reporte = (datos ?? []).find((r) => r.num === num)
    setAvisoPdf(null)
    // En web el aviso va arriba de la lista; en nativo Alert.alert sí muestra el diálogo.
    const avisar = (tono, titulo, texto) => {
      if (Platform.OS === 'web') setAvisoPdf({ tono, titulo, texto })
      else Alert.alert(titulo, texto)
    }
    if (reporte?.estado === 'GENERANDO') {
      avisar('warning', 'Generando…', 'El reporte todavía se está generando. Inténtalo en unos segundos.')
      return
    }
    if (reporte?.estado === 'FALLO') {
      avisar('danger', 'No se pudo generar', reporte.error || 'Vuelve a pedirlo desde la web o a Nico AI.')
      return
    }
    setAbriendo(num)
    reportesApi
      .abrirPdf(num)
      .catch((e) => avisar('danger', 'No se pudo abrir el PDF', e?.message || 'Revisa tu conexión e inténtalo de nuevo.'))
      .finally(() => setAbriendo(null))
  }, [datos])

  const zona = (
    <>
      <Cabecera titulo="Reportes" onVolver={() => navigation.goBack()} />
      <T size={13} lh={19} color={colors.dark.textSecondary}>
        {pestana === 'reportes'
          ? datos?.length
            ? `${datos.length} ${datos.length === 1 ? 'reporte' : 'reportes'} a tu alcance. Se piden y programan en la web o con Nico AI.`
            : 'Los reportes de tu organización o de tu área. Se piden y programan en la web o con Nico AI.'
          : 'Los tableros de tu organización, con datos en vivo.'}
      </T>
      {/* Pestañas de sección: cambian la pantalla entera, por eso van solas en la zona oscura y con
          ícono. La búsqueda y los filtros de cada lista van abajo, con su lista. */}
      <Tabs
        items={[
          { id: 'reportes', label: 'Reportes', icon: 'file-text' },
          { id: 'tableros', label: 'Tableros', icon: 'layout-dashboard' },
        ]}
        value={pestana}
        onChange={cambiarPestana}
        lleno
      />
    </>
  )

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
            <TarjetaReporte r={r} resaltar={r.num === resaltado} abriendo={abriendo === r.num} onPdf={abrir} onEnvios={setEnvios} />
          </Aparece>
        ),
        keyExtractor: (r) => String(r.num),
        espacio: 12,
        extraData: resaltado,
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
            <T size={13} color={c.textMuted} style={{ paddingVertical: 16 }}>No hay reportes con esos filtros.</T>
          ) : pestana === 'reportes' && resaltado && datos && !datos.some((r) => r.num === resaltado) ? (
            <T size={12} color={c.textMuted} style={{ textAlign: 'center' }}>
              {`El reporte ${resaltado} ya no está a tu alcance.`}
            </T>
          ) : null,
      }}
    >
      {pestana === 'tableros' ? (
        <Input
          icon="search"
          placeholder="Buscar tablero…"
          value={busquedaTableros}
          onChangeText={setBusquedaTableros}
          autoCapitalize="none"
        />
      ) : (
        <View style={{ gap: 10 }}>
          <Input
            icon="search"
            placeholder="Buscar reporte…"
            value={busqueda}
            onChangeText={setBusqueda}
            autoCapitalize="none"
          />
          {/* Pestañas de filtro de la lista: sin ícono, junto a su búsqueda. */}
          <View style={s.filtros}>
            {[
              ['', 'Todos'],
              ['MANUAL', 'Manual'],
              ['PROGRAMADO', 'Programado'],
              ['AGENTE', 'Nico AI'],
            ].map(([valor, etiqueta]) => (
              <Chip key={valor || 'todos'} selected={origen === valor} onPress={() => setOrigen(valor)}>
                {etiqueta}
              </Chip>
            ))}
          </View>
          <View style={s.filtros}>
            {PERIODOS.map(([valor, etiqueta]) => (
              <Chip key={valor} selected={periodo === valor} onPress={() => setPeriodo(valor)}>
                {etiqueta}
              </Chip>
            ))}
          </View>
        </View>
      )}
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
          <HojaEnvios reporte={envios} onCerrar={() => setEnvios(null)} />
        </>
      )}
    </Pantalla>
  )
}

function HojaEnvios({ reporte, onCerrar }) {
  const { c } = useTema()
  const envios = reporte?.envios ?? []
  return (
    <Modal visible={!!reporte} transparent animationType="slide" statusBarTranslucent onRequestClose={onCerrar}>
      <Pressable style={s.fondo} onPress={onCerrar} accessibilityLabel="Cerrar envíos" />
      <View style={[s.hoja, { backgroundColor: c.background }]}>
        <View style={[s.asa, { backgroundColor: c.border }]} />
        <T peso={700} size={18} style={{ paddingHorizontal: 20 }}>Historial de envíos</T>
        <T size={12} color={c.textMuted} style={{ paddingHorizontal: 20 }} numberOfLines={2}>{reporte?.titulo ?? ''}</T>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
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
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  tarjeta: { gap: 10, padding: 16, borderRadius: 22 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filtros: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  acciones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fondo: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  hoja: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '78%', paddingTop: 10, borderTopLeftRadius: 28, borderTopRightRadius: 28, gap: 8 },
  asa: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 6 },
  envio: { gap: 6, padding: 12, borderRadius: 16, borderWidth: 1 },
})
