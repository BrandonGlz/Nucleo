import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Cabecera } from '../../components/Cabecera'
import { Pantalla } from '../../components/Pantalla'
import { Aparece, Chip, IconCircle, T } from '../../components/ui'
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

// Centro de avisos (campana del Panel), como las notificaciones de la web: una por cada alerta
// notificada (el ADMIN ve todas las de su organización) y los avisos de dispositivos, usuarios,
// reportes y Nico AI. El no leído se cuenta igual que en la web.
// Tocar uno lo marca como leído y abre lo equivalente en la app: la alerta, el dispositivo en el
// Panel, Nico AI, Reportes (con el reporte del aviso resaltado) o Mi perfil (avisos de usuario).
export function NotificacionesScreen({ navigation }) {
  const { c } = useTema()
  const { usuario } = useSesion()
  const { datos: op, elegir } = useOperador()
  const { avisos, sinLeer, marcarLeido, marcarTodo } = useAvisos()
  const [filtro, setFiltro] = useState('todas')
  const visibles = avisos.filter(
    (x) => filtro === 'todas' || (filtro === 'sinleer' ? x.nuevo : filtro === 'sistema' ? !!x.aviso : !x.aviso),
  )
  const destino = (x) => {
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
  }
  const tocar = (x) => {
    marcarLeido(x)
    destino(x)?.()
  }
  // Lista plana (encabezado de día + aviso) para que el FlatList de Pantalla dibuje solo las filas cercanas.
  const filas = []
  let anterior
  for (const x of visibles) {
    const g = grupo(x.fecha)
    if (g !== anterior) filas.push({ id: `g-${g}`, encabezado: g, primero: filas.length === 0 })
    filas.push({ id: x.id, x, i: g === anterior ? filas.at(-1).i + 1 : 0 })
    anterior = g
  }
  filas.forEach((f, k) => {
    f.ultimo = !filas[k + 1] || !!filas[k + 1].encabezado
  })

  const zona = (
    <>
      <Cabecera titulo="Notificaciones" onVolver={() => navigation.goBack()} />
      <View style={s.entre}>
        <T size={13} color={colors.dark.textSecondary}>
          {sinLeer ? `${sinLeer} sin leer` : 'Todo leído'}
        </T>
        {sinLeer > 0 && (
          <Pressable onPress={marcarTodo} hitSlop={8} accessibilityRole="button" style={{ paddingVertical: 14, justifyContent: 'center' }}>
            <T peso={600} size={13} color={colors.dark.accent}>
              Marcar todas como leídas
            </T>
          </Pressable>
        )}
      </View>
    </>
  )

  const renderFila = ({ item: f }) => {
    if (f.encabezado) {
      return (
        <T mayus color={c.textMuted} style={f.primero ? undefined : { paddingTop: 4 }}>
          {f.encabezado}
        </T>
      )
    }
    const { x, i } = f
    const v = vista(x)
    const ir = !!destino(x)
    return (
      <Aparece indice={i}>
        <Pressable
          onPress={() => tocar(x)}
          accessibilityRole="button"
          accessibilityHint={ir ? undefined : 'Marca el aviso como leído'}
          style={({ pressed }) => [s.aviso, { backgroundColor: c.surface }, !x.nuevo && { opacity: 0.78 }, pressed && { opacity: 0.6 }]}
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
  }

  return (
    <Pantalla
      zona={zona}
      pestanas={false}
      compacta
      lista={{
        data: filas,
        renderItem: renderFila,
        keyExtractor: (f) => String(f.id),
        espacio: (f) => (f.encabezado || !f.ultimo ? 8 : 14),
        extraData: c,
      }}
    >
      <View style={s.chips}>
        {[
          ['todas', 'Todas'],
          ['sinleer', 'Sin leer'],
          ['alertas', 'Alertas'],
          ['sistema', 'Sistema'],
        ].map(([k, etiqueta]) => (
          // Filtro de la lista (sin ícono): «Sin leer» siempre muestra su número y solo es verde si hay alguno.
          <Chip key={k} selected={filtro === k} count={k === 'sinleer' ? sinLeer : undefined} atencion={k === 'sinleer' && sinLeer > 0} onPress={() => setFiltro(k)}>
            {etiqueta}
          </Chip>
        ))}
      </View>
      {filas.length === 0 && (
        <View style={[s.vacio, { backgroundColor: c.surface }]}>
          <IconCircle name="bell" size="sm" />
          <T size={14} lh={20} color={c.textSecondary} style={{ flex: 1 }}>
            {filtro === 'sinleer' ? 'No tienes avisos sin leer.' : 'Aún no hay avisos. Aquí verás cada alerta, quién la atendió y los avisos de tus dispositivos, reportes y Nico AI.'}
          </T>
        </View>
      )}
    </Pantalla>
  )
}

const s = StyleSheet.create({
  entre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  vacio: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 22 },
  aviso: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 20 },
  punto: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
})
