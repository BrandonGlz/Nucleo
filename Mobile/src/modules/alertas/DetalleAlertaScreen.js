import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import { BarraRango } from '../../components/BarraRango'
import { Cabecera } from '../../components/Cabecera'
import { EstadoError } from '../../components/EstadoError'
import { Pantalla } from '../../components/Pantalla'
import { ActivityFeed, Badge, Button, Card, Skeleton, StatusBadge, T, TrendChart } from '../../components/ui'
import { puedeResolver } from './AlertasScreen'
import { useResolver } from './HojaResolver'
import { useSesion } from '../../context/SesionContext'
import { useTema } from '../../context/TemaContext'
import { useDatos } from '../../hooks/useDatos'
import { useOperador } from '../../hooks/useOperador'
import * as alertasApi from '../../services/alertas'
import * as lecturasApi from '../../services/lecturas'
import { ESTADO_ALERTA, NIVEL_ALERTA, pagina, tituloAlerta, VARIABLE } from '../../utils/convertir'
import { cuando, fechaCorta, hora, horaSeg, num } from '../../utils/formato'
import { CLAVES_DATOS } from '../../utils/claveDatos.mjs'
import { colors, marca } from '../../theme'

async function cargarDetalle(num_) {
  const a = await alertasApi.detalle(num_)
  const desde = new Date(new Date(a.fecha_hora).getTime() - 20 * 60000).toISOString()
  const hasta = new Date(new Date(a.fecha_hora).getTime() + 15 * 60000).toISOString()
  const [serie, notificaciones] = await Promise.all([
    lecturasApi.serie(a.dispositivo, a.variable, { intervalo: 'minuto', desde, hasta }),
    alertasApi.notificaciones().then(pagina),
  ])
  return {
    a, serie,
    notificaciones: notificaciones.filter((n) => n.alerta === a.num),
  }
}

// Detalle de una alerta: valor que la disparó, curva alrededor del evento y línea de tiempo.
export function DetalleAlertaScreen({ navigation, route }) {
  const { c } = useTema()
  const { datos: op } = useOperador()
  const { usuario } = useSesion()
  const oper = usuario?.rol === 'OPER'
  const resolver = puedeResolver(usuario)
  const { estado, datos, reintentar } = useDatos(
    () => cargarDetalle(route.params.num),
    [route.params.num],
    { clave: CLAVES_DATOS.detalleAlerta },
  )
  const { abrir: abrirResolver, hoja } = useResolver()
  const a = datos?.a
  const volver = <Cabecera titulo="Alerta" onVolver={() => navigation.goBack()} />
  const datosGrafica = useMemo(
    () =>
      (datos?.serie ?? []).map((p, i) => ({
        label: i % 2 ? '' : hora(p.periodo),
        time: cuando(p.periodo, ' · '),
        value: Number(p.promedio),
      })),
    [datos?.serie],
  )
  const limiteGrafica = a ? Number(a.nivel === 'PELIGRO' ? a.peligro_max : a.advertencia_max) : null
  const umbralGrafica = useMemo(
    () => (limiteGrafica == null ? undefined : { max: limiteGrafica }),
    [limiteGrafica],
  )

  if (!a) {
    return (
      <Pantalla
        pestanas={false}
        deco="alerta"
        zona={
          <>
            {volver}
            <View style={s.badges}>
              <Skeleton width={92} height={24} style={{ borderRadius: 999 }} />
              <Skeleton width={76} height={24} style={{ borderRadius: 999 }} />
            </View>
            <View style={{ gap: 2 }}>
              <Skeleton width="72%" height={26} />
              <Skeleton width="92%" height={18} />
              <Skeleton width="58%" height={15} />
            </View>
            <Skeleton width={196} height={100} />
            <View style={{ gap: 8 }}>
              <Skeleton height={10} style={{ borderRadius: 99 }} />
              <View style={s.entre}>
                <Skeleton width={86} height={16} />
                <Skeleton width={126} height={16} />
              </View>
            </View>
          </>
        }
      >
        {estado === 'error' ? (
          <EstadoError onReintentar={reintentar} />
        ) : (
          // Misma forma que el detalle: gráfica y línea de tiempo.
          <>
            <Skeleton height={190} style={{ borderRadius: 24 }} />
            <View style={{ gap: 10, padding: 16, borderRadius: 24, backgroundColor: c.surface }}>
              <Skeleton width={96} height={16} />
              {[0, 1, 2].map((i) => (
                <View key={i} style={s.filaEsqueleto}>
                  <Skeleton width={32} height={32} round />
                  <View style={{ flex: 1, gap: 6 }}>
                    <Skeleton width="58%" height={13} />
                    <Skeleton width="78%" height={11} />
                  </View>
                  <Skeleton width={32} height={11} />
                </View>
              ))}
            </View>
          </>
        )}
      </Pantalla>
    )
  }

  const peligro = a.nivel === 'PELIGRO'
  const limite = Number(peligro ? a.peligro_max : a.advertencia_max)
  const valor = Number(a.lectura_valor)
  const color = peligro ? colors.dark.danger : colors.dark.warning
  const dec = VARIABLE[a.variable].decimales
  const tope = Math.max(valor, limite) * 1.25
  const est = ESTADO_ALERTA[a.estado]
  const notif = datos.notificaciones[0]
  const descartada = a.estado === 'DESCARTADA'
  // Quién la resolvió: la API ya manda el nombre; no se lista usuarios (OPER/ANALISTA reciben 403).
  const quien = a.atendida_por_nombre || (oper ? 'tu supervisor' : 'el supervisor')
  // El área de la alerta: el dispositivo puede no ser el que está a la vista (ADMIN y SUPER ven
  // alertas de varios); se busca en la lista de dispositivos y áreas que ya trae la app.
  const areaPropia =
    op?.areas?.find((ar) => ar.num === op?.dispositivos?.find((d) => d.num === a.dispositivo)?.area) ??
    (a.dispositivo === op?.dispositivo?.num ? op?.area ?? null : null)
  const linea = [
    { level: peligro ? 'critical' : 'warning', title: 'Creada', meta: `Lectura de ${num(valor, dec)} ${a.unidad} a las ${horaSeg(a.lectura_fecha_hora)}`, time: hora(a.fecha_hora) },
    notif && {
      level: 'info', icon: 'bell', title: 'Notificada',
      meta: notif.canal === 'PUSH' ? 'Push a ti y a tu supervisor' : 'Por correo',
      time: hora(notif.fecha_envio),
    },
    a.estado === 'PENDIENTE'
      ? { level: 'info', icon: 'clock', title: 'Pendiente', meta: oper ? 'Tu supervisor la atenderá' : resolver ? 'Atiéndela o descártala aquí abajo' : 'La atiende el supervisor', time: '' }
      : {
          level: a.estado === 'ATENDIDA' ? 'normal' : 'offline', icon: a.estado === 'ATENDIDA' ? undefined : 'circle-x',
          title: `${a.estado === 'ATENDIDA' ? 'Atendida' : 'Descartada'} por ${quien}`,
          meta: a.fecha_atencion ? fechaCorta(a.fecha_atencion) : '', time: hora(a.fecha_atencion),
        },
  ].filter(Boolean)

  const zona = (
    <>
      {volver}
      <View style={s.badges}>
        <StatusBadge status={NIVEL_ALERTA[a.nivel].status} />
        <Badge tone={a.estado === 'PENDIENTE' ? 'accent' : est.tone} icon={est.icon}>
          {est.label}
        </Badge>
      </View>
      <View style={{ gap: 2 }}>
        <T peso={700} size={20} lh={26} style={{ letterSpacing: -0.4 }}>
          {tituloAlerta(a)}
        </T>
        <T size={13} color={colors.dark.textSecondary}>
          {`${a.dispositivo_nombre}${areaPropia ? ` · ${areaPropia.nombre}` : ''}${areaPropia?.tipo_area_nombre ? ` · ${areaPropia.tipo_area_nombre}` : ''} · ${cuando(a.fecha_hora)}`}
        </T>
        {areaPropia?.descripcion ? (
          <T size={11} lh={15} color={colors.dark.textMuted}>
            {areaPropia.descripcion}
          </T>
        ) : null}
      </View>
      <T peso={800} size={a.variable === 'AIRE' ? 88 : 104} lh={100} num style={{ letterSpacing: -5.5 }}>
        {num(valor, dec)}
        <T peso={800} size={30} color={color}>{` ${a.unidad}`}</T>
      </T>
      <View style={{ gap: 8 }}>
        <View>
          <BarraRango desde={0} ancho={valor / tope} color={color} />
          <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: `${(limite / tope) * 100}%`, borderRadius: 99, backgroundColor: marca.verde }} />
          <View style={{ position: 'absolute', left: `${(limite / tope) * 100}%`, top: -6, width: 2, height: 22, borderRadius: 2, backgroundColor: marca.claro }} />
        </View>
        <View style={s.entre}>
          <T size={12} color={colors.dark.textMuted}>{`Máx ${limite} ${a.unidad}`}</T>
          <T peso={600} size={12} color={color}>{`+${num(valor - limite, dec)} sobre el máximo`}</T>
        </View>
      </View>
    </>
  )

  return (
    <Pantalla pestanas={false} deco="alerta" zona={zona}>
      <Card padding="sm">
        <TrendChart
          data={datosGrafica}
          unit={a.unidad}
          decimals={dec}
          threshold={umbralGrafica}
          activeIndex={4}
          height={150}
        />
      </Card>
      {a.estado !== 'PENDIENTE' && (
        <View style={[s.nota, { backgroundColor: c.surface }]}>
          <T mayus color={c.textMuted}>
            {descartada ? 'Motivo del descarte' : 'Qué se hizo'}
          </T>
          <T size={15} lh={22} color={a.observaciones ? c.textPrimary : c.textMuted} style={!a.observaciones && { fontStyle: 'italic' }}>
            {a.observaciones || 'No se registró una nota.'}
          </T>
          <T size={12} num color={c.textMuted}>
            {`${descartada ? 'Descartada' : 'Atendida'} por ${quien}${a.fecha_atencion ? ` · ${fechaCorta(a.fecha_atencion)}, ${hora(a.fecha_atencion)}` : ''}`}
          </T>
        </View>
      )}
      <View style={[s.linea, { backgroundColor: c.surface }]}>
        <T mayus color={c.textMuted} style={{ paddingTop: 8 }}>
          Línea de tiempo
        </T>
        <ActivityFeed items={linea} />
      </View>
      {resolver && a.estado === 'PENDIENTE' && (
        <View style={s.botones}>
          <View style={{ flex: 1 }}>
            <Button variant="secondary" size="lg" icon="circle-x" block onPress={() => abrirResolver(a, 'descartar')}>
              Descartar
            </Button>
          </View>
          <View style={{ flex: 1 }}>
            <Button size="lg" icon="check" block onPress={() => abrirResolver(a, 'atender')}>
              Atender
            </Button>
          </View>
        </View>
      )}
      {hoja}
    </Pantalla>
  )
}

const s = StyleSheet.create({
  badges: { flexDirection: 'row', gap: 6 },
  entre: { flexDirection: 'row', justifyContent: 'space-between' },
  botones: { flexDirection: 'row', gap: 10 },
  nota: { gap: 8, padding: 16, borderRadius: 24 },
  linea: { gap: 4, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 24 },
  filaEsqueleto: { flexDirection: 'row', alignItems: 'center', gap: 12 },
})
