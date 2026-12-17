import { memo, useCallback, useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Cabecera } from '../../components/Cabecera'
import { EstadoVacio } from '../../components/EstadoError'
import { Pantalla } from '../../components/Pantalla'
import { Aparece, IconCircle, Segmentado, Skeleton, T } from '../../components/ui'
import { useSesion } from '../../context/SesionContext'
import { useTema } from '../../context/TemaContext'
import { useAvisos } from '../../hooks/useAvisos'
import { useOperador } from '../../hooks/useOperador'
import { puedeVerReportes } from '../../services/reportes'
import { puedeUsarAgente, tituloAlerta, valorAlerta } from '../../utils/convertir'
import { diaRelativo, haceCuanto } from '../../utils/formato'
import { colors } from '../../theme'

const vistaAlerta = (a) => ({
  icono: a.nivel === 'PELIGRO' ? 'octagon-alert' : 'triangle-alert',
  tono: a.nivel === 'PELIGRO' ? 'danger' : 'warning',
  titulo: tituloAlerta(a),
  texto: `${a.dispositivo_nombre} marcó ${valorAlerta(a)}`,
})
// Avisos del sistema: ícono por tipo y color por nivel (como en la web).
const ICONO_AVISO = { DISPOSITIVO: 'cpu', USUARIO: 'user', REPORTE: 'file-text', NICO: 'sparkles' }
const TONO_NIVEL = { PELIGRO: 'danger', ADVERTENCIA: 'warning', INFO: 'success' }
const vistaAviso = (v) => ({ icono: ICONO_AVISO[v.tipo] ?? 'info', tono: TONO_NIVEL[v.nivel] ?? 'neutral', titulo: v.titulo, texto: v.detalle })
const vista = (x) => (x.aviso ? vistaAviso(x.aviso) : vistaAlerta(x.alerta))
const grupo = (iso) => diaRelativo(iso)
const claveFila = (f) => String(f.id)
const espacioFila = (f) => (f.encabezado || !f.ultimo ? 8 : 14)

// Fila de aviso memorizada: al marcar uno como leído o cambiar el filtro solo se redibujan las
// filas que de verdad cambiaron.
const FilaNotificacion = memo(function FilaNotificacion({ x, indice, ir, onPress }) {
  const { c } = useTema()
  const v = vista(x)
  return (
    <Aparece indice={indice}>
      <Pressable
        onPress={() => onPress(x)}
        accessibilityRole="button"
        accessibilityHint={ir ? undefined : 'Marca el aviso como leído'}
        style={({ pressed }) => [s.aviso, { backgroundColor: c.surface }, !x.nuevo && { opacity: 0.78 }, pressed && { opacity: 0.7, transform: [{ scale: 0.99 }] }]}
      >
        <IconCircle name={v.icono} size="sm" tone={v.tono} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T peso={700} size={14} lh={19}>
            {v.titulo}
          </T>
          <T size={12} lh={17} color={c.textSecondary}>
            {v.texto}
          </T>
          <T size={11} color={c.textMuted}>
            {haceCuanto(x.fecha).replace(/^hace/, 'Hace')}
          </T>
        </View>
        {x.nuevo && <View style={[s.punto, { backgroundColor: c.accent }]} accessibilityLabel="Sin leer" />}
      </Pressable>
    </Aparece>
  )
})

// Centro de avisos (campana del Panel), como las notificaciones de la web: una por cada alerta
// notificada (el ADMIN ve todas las de su organización) y los avisos de dispositivos, usuarios,
// reportes y Nico AI. El no leído se cuenta igual que en la web.
// Tocar uno lo marca como leído y abre lo equivalente en la app: la alerta, el dispositivo en el
// Panel, Nico AI, Reportes (con el reporte del aviso resaltado) o Mi perfil (avisos de usuario).
export function NotificacionesScreen({ navigation }) {
  const { c } = useTema()
  const { usuario } = useSesion()
  const { datos: op, elegir } = useOperador()
  const { avisos, sinLeer, marcarLeido, marcarTodo, cargando } = useAvisos()
  const [filtro, setFiltro] = useState('todas')

  const visibles = useMemo(
    () =>
      avisos.filter(
        (x) => filtro === 'todas' || (filtro === 'sinleer' ? x.nuevo : filtro === 'sistema' ? !!x.aviso : !x.aviso),
      ),
    [avisos, filtro],
  )
  // Con el aviso cargado, cada filtro lleva su número; mientras llegan los datos van sin él.
  const cuentas = useMemo(
    () =>
      cargando
        ? { todas: undefined, sinleer: undefined, alertas: undefined, sistema: undefined }
        : {
            todas: avisos.length,
            sinleer: sinLeer,
            alertas: avisos.filter((x) => !x.aviso).length,
            sistema: avisos.filter((x) => !!x.aviso).length,
          },
    [avisos, cargando, sinLeer],
  )

  const puedeIr = useCallback(
    (x) => {
      if (!x.aviso) return true
      const v = x.aviso
      if (v.tipo === 'DISPOSITIVO') {
        const num = Number(/^\/dispositivos\/(\d+)/.exec(v.ruta ?? '')?.[1])
        return Boolean(op?.dispositivos?.some((d) => d.num === num))
      }
      if (v.tipo === 'NICO') return puedeUsarAgente(usuario)
      if (v.tipo === 'REPORTE') return puedeVerReportes(usuario)
      return v.tipo === 'USUARIO'
    },
    [op?.dispositivos, usuario],
  )

  const destino = useCallback(
    (x) => {
      if (!x.aviso) return () => navigation.navigate('DetalleAlerta', { num: x.alerta.num })
      const v = x.aviso
      if (v.tipo === 'DISPOSITIVO') {
        const num = Number(/^\/dispositivos\/(\d+)/.exec(v.ruta ?? '')?.[1])
        if (!op?.dispositivos?.some((d) => d.num === num)) return null
        return () => {
          elegir(num)
          navigation.navigate('Principal', { screen: 'Inicio' })
        }
      }
      if (v.tipo === 'NICO' && puedeUsarAgente(usuario)) return () => navigation.navigate('Principal', { screen: 'Agente' })
      // «Reporte 12 listo» / «Reporte programado 12 enviado»: la lista de reportes con ese resaltado.
      if (v.tipo === 'REPORTE' && puedeVerReportes(usuario)) {
        const num = Number(/\bReporte (?:programado )?(\d+)/.exec(v.titulo ?? '')?.[1]) || undefined
        // El parámetro `aviso` fuerza la pestaña «Reportes» aunque la pantalla estuviera en «Tableros».
        return () => navigation.navigate('Reportes', { num, aviso: Date.now() })
      }
      // Cambios de rol o de área (propios o, para el administrador, de otras cuentas): la app no
      // administra usuarios, así que lo coherente es Mi perfil, donde se ven el rol y el área vigentes.
      if (v.tipo === 'USUARIO') return () => navigation.navigate('Principal', { screen: 'Perfil' })
      return null
    },
    [navigation, op?.dispositivos, elegir, usuario],
  )
  const tocar = useCallback(
    (x) => {
      marcarLeido(x)
      destino(x)?.()
    },
    [marcarLeido, destino],
  )

  // Lista plana (encabezado de día + aviso) para que el FlatList de Pantalla dibuje solo las filas cercanas.
  const filas = useMemo(() => {
    const salida = []
    let anterior
    for (const x of visibles) {
      const g = grupo(x.fecha)
      if (g !== anterior) salida.push({ id: `g-${g}`, encabezado: g, primero: salida.length === 0 })
      salida.push({ id: x.id, x, ir: puedeIr(x), i: g === anterior ? salida.at(-1).i + 1 : 0 })
      anterior = g
    }
    salida.forEach((f, k) => {
      f.ultimo = !salida[k + 1] || !!salida[k + 1].encabezado
    })
    return salida
  }, [visibles, puedeIr])

  const zona = (
    <>
      <Cabecera titulo="Notificaciones" onVolver={() => navigation.goBack()} />
      <View style={[s.entre, cargando && { minHeight: 44 }]}>
        {cargando ? (
          <Skeleton width={96} height={17} />
        ) : (
          <T size={13} color={colors.dark.textSecondary}>
            {sinLeer ? `${sinLeer} sin leer` : 'Todo leído'}
          </T>
        )}
        {!cargando && sinLeer > 0 && (
          <Pressable onPress={marcarTodo} hitSlop={8} accessibilityRole="button" style={{ paddingVertical: 14, justifyContent: 'center' }}>
            <T peso={600} size={13} color={colors.dark.accent}>
              Marcar todas como leídas
            </T>
          </Pressable>
        )}
      </View>
    </>
  )

  const renderFila = useCallback(
    ({ item: f }) => {
      if (f.encabezado) {
        return (
          <T mayus color={c.textMuted} style={f.primero ? undefined : { paddingTop: 4 }}>
            {f.encabezado}
          </T>
        )
      }
      return <FilaNotificacion x={f.x} indice={f.i} ir={f.ir} onPress={tocar} />
    },
    [c.textMuted, tocar],
  )

  return (
    <Pantalla
      zona={zona}
      pestanas={false}
      compacta
      lista={{
        data: cargando ? [] : filas,
        renderItem: renderFila,
        keyExtractor: claveFila,
        espacio: espacioFila,
      }}
    >
      {/* Filtro (no sección): segmentado de ancho completo; «Sin leer» es lo que pide actuar y lleva el número verde. */}
      <Segmentado
        accessibilityLabel="Tipo de aviso"
        value={filtro}
        onChange={setFiltro}
        items={[
          { id: 'todas', label: 'Todas', count: cuentas.todas },
          { id: 'sinleer', label: 'Sin leer', count: cuentas.sinleer, atencion: cuentas.sinleer > 0 },
          { id: 'alertas', label: 'Alertas', count: cuentas.alertas },
          { id: 'sistema', label: 'Sistema', count: cuentas.sistema },
        ]}
      />
      {cargando ? (
        // Mientras llegan los datos: filas con la forma de un aviso, no un vacío falso.
        <View style={{ gap: 10 }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={[s.aviso, { backgroundColor: c.surface }]} accessibilityLabel="Cargando aviso">
              <Skeleton width={32} height={32} round />
              <View style={{ flex: 1, gap: 6 }}>
                <Skeleton width="62%" height={13} />
                <Skeleton width="88%" height={11} />
                <Skeleton width="30%" height={10} />
              </View>
            </View>
          ))}
        </View>
      ) : filas.length === 0 ? (
        <Aparece>
          <EstadoVacio
            icono={filtro === 'todas' ? 'bell' : 'circle-check'}
            titulo={filtro === 'sinleer' ? 'Todo leído' : filtro === 'todas' ? 'Aún no hay avisos' : 'Sin avisos'}
            mensaje={
              filtro === 'sinleer'
                ? 'No tienes avisos sin leer.'
                : filtro === 'todas'
                  ? 'Aquí verás cada alerta, quién la atendió y los avisos de tus dispositivos, reportes y Nico AI.'
                  : 'No hay avisos de este tipo.'
            }
          />
        </Aparece>
      ) : null}
    </Pantalla>
  )
}

const s = StyleSheet.create({
  entre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  aviso: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 20 },
  punto: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
})
