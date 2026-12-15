import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native'
import { EstadoError, EstadoVacio } from '../../components/EstadoError'
import { FilaChips } from '../../components/FilaChips'
import { Pantalla } from '../../components/Pantalla'
import { Aparece, Chip, Icon, IconCircle, Input, Skeleton, T } from '../../components/ui'
import { useAnimaciones } from '../../context/PreferenciasContext'
import { useSesion } from '../../context/SesionContext'
import { useTema } from '../../context/TemaContext'
import { pendientesDe, useOperador } from '../../hooks/useOperador'
import { useResolver } from './HojaResolver'
import { ESTADO_ALERTA, NIVEL_ALERTA, tituloAlerta, valorAlerta, VARIABLE } from '../../utils/convertir'
import { diaRelativo, haceCuanto } from '../../utils/formato'
import { colors, marca } from '../../theme'

const FILTROS = [
  ['todas', 'Todas', () => true],
  ['pendientes', 'Pendientes', (a) => a.estado === 'PENDIENTE'],
  ['atendidas', 'Atendidas', (a) => a.estado === 'ATENDIDA'],
  ['descartadas', 'Descartadas', (a) => a.estado === 'DESCARTADA'],
]
// Atienden y descartan alertas el administrador y el supervisor (como en la web).
export const puedeResolver = (u) => u?.rol === 'ADMIN' || u?.rol === 'SUPER'
const grupoDe = (iso) => diaRelativo(iso, { largo: true })
const UMBRAL = 96

// Tarjeta que se desliza: a la izquierda «Atender», a la derecha «Descartar». Sin animaciones o
// sin permiso queda fija (el detalle de la alerta tiene los mismos botones).
function Deslizable({ activo, alResolver, children }) {
  const { c } = useTema()
  const animar = useAnimaciones()
  const [x] = useState(() => new Animated.Value(0))
  const volver = () => Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start()
  const resolverRef = useRef(alResolver)
  useEffect(() => {
    resolverRef.current = alResolver
  })
  // El ref solo se lee dentro de los callbacks del gesto, no al dibujar.
  // oxlint-disable-next-line react/refs
  const [gesto] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
      onPanResponderMove: (_e, g) => x.setValue(Math.max(-140, Math.min(140, g.dx))),
      onPanResponderRelease: (_e, g) => {
        volver()
        if (g.dx <= -UMBRAL) resolverRef.current('atender')
        else if (g.dx >= UMBRAL) resolverRef.current('descartar')
      },
      onPanResponderTerminate: volver,
    }),
  )
  if (!activo) return children
  const fondo = x.interpolate({ inputRange: [-1, 0, 1], outputRange: [1, 0, 0], extrapolate: 'clamp' })
  return (
    <View style={s.deslizable}>
      {/* Capa decorativa bajo la tarjeta: los lectores de pantalla no la leen (atender/descartar tiene su hoja). */}
      <View style={[StyleSheet.absoluteFill, s.acciones]} aria-hidden importantForAccessibility="no-hide-descendants">
        <View style={[s.accion, { backgroundColor: c.offlineSoft, justifyContent: 'flex-start', paddingLeft: 20 }]}>
          <Icon name="circle-x" size={18} color={c.offline} />
          <T peso={700} size={12} color={c.offline}>
            Descartar
          </T>
        </View>
        <Animated.View style={[s.accion, { backgroundColor: c.success, justifyContent: 'flex-end', paddingRight: 20, opacity: animar ? fondo : 1 }]}>
          <T peso={700} size={12} color="#FFFFFF">
            Atender
          </T>
          <Icon name="check" size={18} color="#FFFFFF" />
        </Animated.View>
      </View>
      <Animated.View {...gesto.panHandlers} style={{ transform: [{ translateX: x }] }}>
        {children}
      </Animated.View>
    </View>
  )
}

const limiteCruzado = (a) =>
  a.nivel === 'PELIGRO' ? `máx ${Number(a.peligro_max)} ${a.unidad}` : `máx ${Number(a.advertencia_max)} ${a.unidad}`

// Tarjeta como las de Notificaciones: ícono del nivel (o de cómo quedó), título, dispositivo y valor,
// y abajo nivel, estado y cuándo. Las pendientes llevan el punto verde; las resueltas van tenues.
export const TarjetaAlerta = memo(function TarjetaAlerta({ a, onPress }) {
  const { c } = useTema()
  const nivel = NIVEL_ALERTA[a.nivel]
  const est = ESTADO_ALERTA[a.estado]
  const pendiente = a.estado === 'PENDIENTE'
  const icono = pendiente ? nivel.icon : est.icon
  const tono = pendiente ? nivel.tone : a.estado === 'ATENDIDA' ? 'success' : 'offline'
  return (
    <Pressable
      onPress={() => onPress(a.num)}
      accessibilityRole="button"
      style={({ pressed }) => [s.tarjeta, { backgroundColor: c.surface }, !pendiente && { opacity: 0.78 }, pressed && { opacity: 0.7, transform: [{ scale: 0.99 }] }]}
    >
      <IconCircle name={icono} size="sm" tone={tono} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T peso={700} size={14} lh={19}>
          {tituloAlerta(a)}
        </T>
        <T size={12} lh={17} color={c.textSecondary}>
          {`${a.dispositivo_nombre} marcó ${valorAlerta(a)} (${limiteCruzado(a)})`}
        </T>
        {!pendiente && a.observaciones ? (
          <T size={12} lh={17} color={c.textSecondary} numberOfLines={1} style={{ fontStyle: 'italic' }}>
            {`${a.estado === 'DESCARTADA' ? 'Motivo' : 'Qué se hizo'}: ${a.observaciones}`}
          </T>
        ) : null}
        <T size={11} color={pendiente ? c[nivel.tone] : c.textMuted}>
          {`${a.nivel === 'PELIGRO' ? 'Crítica' : 'Advertencia'} · ${est.label} · ${haceCuanto(a.fecha_hora).replace(/^hace/, 'Hace')}`}
        </T>
      </View>
      {pendiente && <View style={[s.puntoNuevo, { backgroundColor: c.accent }]} accessibilityLabel="Pendiente" />}
    </Pressable>
  )
})

// Misma tarjeta que la alerta real: ícono, título, detalle y punto de pendiente.
function EsqueletoAlerta() {
  const { c } = useTema()
  return (
    <View style={[s.tarjeta, { backgroundColor: c.surface }]} accessibilityLabel="Cargando alerta">
      <Skeleton width={32} height={32} round />
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <Skeleton width="72%" height={13} />
        <Skeleton width="92%" height={11} />
        <Skeleton width="54%" height={10} />
      </View>
      <Skeleton width={8} height={8} round style={{ marginTop: 6 }} />
    </View>
  )
}

// Alertas: el operador ve las de su dispositivo; las demás cuentas, todas las de su alcance (como en
// la web). El administrador y el supervisor las atienden o descartan deslizando la tarjeta.
export function AlertasScreen({ navigation }) {
  const { c } = useTema()
  const { usuario } = useSesion()
  const oper = usuario.rol === 'OPER'
  const { estado, datos: op, reintentar, refrescar } = useOperador()
  const [filtro, setFiltro] = useState('todas')
  const [buscar, setBuscar] = useState('')
  const resolver = puedeResolver(usuario)
  const { abrir: abrirResolver, hoja } = useResolver(refrescar)
  const abrirDetalle = useCallback((num) => navigation.navigate('DetalleAlerta', { num }), [navigation])
  const alertas = [...(op?.alertas ?? [])].sort((x, y) => (x.fecha_hora < y.fecha_hora ? 1 : -1))
  const criticas = alertas.filter((a) => a.estado === 'PENDIENTE' && a.nivel === 'PELIGRO').length
  const advertencias = alertas.filter((a) => a.estado === 'PENDIENTE' && a.nivel === 'ADVERTENCIA').length
  const pendientes = pendientesDe(op).length
  const atendidas = alertas.filter((a) => a.estado === 'ATENDIDA').length
  const descartadas = alertas.filter((a) => a.estado === 'DESCARTADA').length
  const vacio = estado === 'listo' && alertas.length === 0
  const q = buscar.trim().toLowerCase()
  const visibles = alertas
    .filter(FILTROS.find(([k]) => k === filtro)[2])
    .filter((a) => !q || `${tituloAlerta(a)} ${a.dispositivo_nombre} ${VARIABLE[a.variable]?.etiqueta ?? ''}`.toLowerCase().includes(q))
  // Lista plana (encabezado de día + alerta) para que el FlatList de Pantalla dibuje solo las filas cercanas.
  const filas = []
  let anterior
  for (const a of visibles) {
    const g = grupoDe(a.fecha_hora)
    if (g !== anterior) filas.push({ id: `g-${g}`, encabezado: g })
    filas.push({ id: a.num, a, i: g === anterior ? filas.at(-1).i + 1 : 0 })
    anterior = g
  }
  filas.forEach((f, k) => {
    f.ultimo = !filas[k + 1] || !!filas[k + 1].encabezado
  })
  const renderFila = ({ item: f }) =>
    f.encabezado ? (
      <T mayus color={c.textMuted} style={{ paddingTop: 4 }}>
        {f.encabezado}
      </T>
    ) : (
      <Aparece key={`${filtro}-${f.a.num}`} indice={f.i}>
        <Deslizable activo={resolver && f.a.estado === 'PENDIENTE'} alResolver={(accion) => abrirResolver(f.a, accion)}>
          <TarjetaAlerta a={f.a} onPress={abrirDetalle} />
        </Deslizable>
      </Aparece>
    )

  const zona = (
    <>
      <View style={[s.entre, { alignItems: 'flex-end' }]}>
        <T peso={700} size={34} lh={40} style={{ letterSpacing: -1.2 }}>
          Alertas
        </T>
        <T size={12} color={colors.dark.textMuted} style={{ paddingBottom: 8 }}>
          {!oper ? 'Todos tus dispositivos' : op?.dispositivo ? `${op.dispositivo.nombre} · ${op.area?.nombre ?? ''}${op.area?.tipo_area_nombre ? ` · ${op.area.tipo_area_nombre}` : ''}` : ' '}
        </T>
      </View>
      {estado === 'cargando' ? (
        <Skeleton height={96} width={180} />
      ) : estado === 'error' ? (
        <View style={[s.fila14, { paddingTop: 8, paddingBottom: 4 }]}>
          <View style={[s.check, { backgroundColor: colors.dark.dangerSoft }]}>
            <Icon name="wifi-off" size={30} color={colors.dark.danger} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T peso={700} size={24} lh={30} style={{ letterSpacing: -0.5 }}>
              Sin datos
            </T>
            <T size={13} color={colors.dark.textSecondary}>
              No se pudieron cargar las alertas.
            </T>
          </View>
        </View>
      ) : vacio ? (
        <View style={[s.fila14, { paddingTop: 8, paddingBottom: 4 }]}>
          <View style={s.check}>
            <Icon name="circle-check" size={30} color={marca.tinta} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T peso={700} size={24} lh={30} style={{ letterSpacing: -0.5 }}>
              Todo en rango
            </T>
            <T size={13} color={colors.dark.textSecondary}>
              Sin alertas. Te avisaremos si algo cambia.
            </T>
          </View>
        </View>
      ) : (
        <View style={[s.fila14, { alignItems: 'flex-end' }]}>
          <T peso={800} size={112} lh={104} num color={marca.verde} style={{ letterSpacing: -6.7 }}>
            {pendientes}
          </T>
          <View style={{ gap: 2, paddingBottom: 12 }}>
            <T peso={700} size={20} lh={24}>
              {pendientes === 1 ? 'pendiente' : 'pendientes'}
            </T>
            <T size={13} color={colors.dark.textSecondary}>
              {`${atendidas} ${atendidas === 1 ? 'atendida' : 'atendidas'} · ${descartadas} ${descartadas === 1 ? 'descartada' : 'descartadas'}`}
            </T>
          </View>
        </View>
      )}
      {estado !== 'cargando' && estado !== 'error' && !vacio && (
        <View style={s.gravedad}>
          {[
            [criticas, criticas === 1 ? 'crítica' : 'críticas', colors.dark.danger],
            [advertencias, advertencias === 1 ? 'advertencia' : 'advertencias', colors.dark.warning],
          ].map(([n, etiqueta, color]) => (
            <View key={etiqueta} style={s.pildora}>
              <View style={[s.punto, { backgroundColor: color }]} />
              <T peso={600} size={12}>{`${n} ${etiqueta}`}</T>
            </View>
          ))}
        </View>
      )}
    </>
  )

  return (
    <Pantalla
      zona={zona}
      onRecargar={reintentar}
      lista={{
        data: estado === 'listo' && !vacio ? filas : [],
        renderItem: renderFila,
        keyExtractor: (f) => `${filtro}-${f.id}`,
        espacio: (f) => (f.encabezado || !f.ultimo ? 8 : 10),
        pie:
          estado === 'listo' && !vacio ? (
            <View style={{ gap: 14 }}>
              {!visibles.length && (
                <Aparece>
                  <EstadoVacio
                    icono={q ? 'search' : 'circle-check'}
                    titulo={q ? 'Sin coincidencias' : 'Nada por aquí'}
                    mensaje={q ? 'Ninguna alerta coincide con la búsqueda.' : 'No hay alertas con este filtro.'}
                  />
                </Aparece>
              )}
              <T size={13} lh={20} color={c.textMuted} style={{ textAlign: 'center', paddingHorizontal: 16 }}>
                {resolver
                  ? 'Desliza una alerta pendiente a la izquierda para atenderla o a la derecha para descartarla.'
                  : oper
                    ? 'Tu supervisor atiende las alertas. Aquí puedes consultarlas.'
                    : 'Los supervisores atienden las alertas. Aquí puedes consultarlas.'}
              </T>
            </View>
          ) : null,
      }}
    >
      {estado === 'error' ? (
        <EstadoError onReintentar={reintentar} />
      ) : (
        <>
          {!vacio && estado !== 'cargando' && (
            <Input icon="search" placeholder="Buscar alertas…" value={buscar} onChangeText={setBuscar} accessibilityLabel="Buscar alertas" />
          )}
          {/* Filtro (no sección): sin ícono y junto a su lista; el contador es neutro y verde solo en
              «Pendientes», que es lo que pide actuar. */}
          <FilaChips>
            {FILTROS.map(([k, etiqueta]) => {
              const cuenta = { todas: alertas.length, pendientes, atendidas, descartadas }[k]
              return (
                <Chip
                  key={k}
                  selected={filtro === k}
                  count={estado === 'listo' && !vacio ? cuenta : undefined}
                  atencion={k === 'pendientes' && pendientes > 0}
                  onPress={() => setFiltro(k)}
                >
                  {etiqueta}
                </Chip>
              )
            })}
          </FilaChips>
          {estado === 'cargando' ? (
            [0, 1, 2, 3].map((i) => <EsqueletoAlerta key={i} />)
          ) : vacio ? (
            <View style={[s.fila12, s.aviso, { backgroundColor: c.surface }]}>
              <IconCircle name="bell" size="sm" />
              <T size={14} lh={20} color={c.textSecondary} style={{ flex: 1 }}>
                Recibirás una notificación en cuanto una lectura salga de rango.
              </T>
            </View>
          ) : null}
        </>
      )}
      {hoja}
    </Pantalla>
  )
}

const s = StyleSheet.create({
  entre: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  fila14: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  fila12: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  check: { width: 64, height: 64, borderRadius: 32, backgroundColor: marca.verde, alignItems: 'center', justifyContent: 'center' },
  tarjeta: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 20 },
  puntoNuevo: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  aviso: { padding: 16, borderRadius: 22 },
  gravedad: { flexDirection: 'row', gap: 8 },
  pildora: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(243,245,242,0.08)' },
  punto: { width: 8, height: 8, borderRadius: 4 },
  deslizable: { borderRadius: 20, overflow: 'hidden' },
  acciones: { flexDirection: 'row', justifyContent: 'space-between' },
  accion: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
})
