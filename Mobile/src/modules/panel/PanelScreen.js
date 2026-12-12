import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Alerta } from '../../components/Alerta'
import { EstadoError, EstadoVacio } from '../../components/EstadoError'
import { BarraRango } from '../../components/BarraRango'
import { HojaInferior } from '../../components/HojaInferior'
import { SelectorDispositivo } from '../../components/SelectorDispositivo'
import { BarraCrece, PuntoVivo, useCuenta } from '../../components/Movimiento'
import { Pantalla } from '../../components/Pantalla'
import { Avatar, Button, Icon, IconButton, Input, Skeleton, Sparkline, T, Tabs } from '../../components/ui'
import { useSesion } from '../../context/SesionContext'
import { espacioBurbuja, useBurbujaVisible } from '../agente/BurbujaNico'
import { TemaFijo, useTema } from '../../context/TemaContext'
import { useAvisos } from '../../hooks/useAvisos'
import { fuenteFoto } from '../../services/auth'
import { useDatos } from '../../hooks/useDatos'
import { lecturaDe, umbralDe, useOperador } from '../../hooks/useOperador'
import { ESTADO_FORZADO } from '../../services/mock/handlers'
import { USAR_MOCKS } from '../../services/config'
import * as dispositivosApi from '../../services/dispositivos'
import * as lecturasApi from '../../services/lecturas'
import { enLinea, ESTADO_DISPOSITIVO, escala, nivelLectura, posicion, UNIDAD, VARIABLE } from '../../utils/convertir'
import { cuando, diaRelativo, esAyer, esHoy, fechaCorta, haceCuanto, hoyTexto, num } from '../../utils/formato'
import { CLAVES_DATOS } from '../../utils/claveDatos.mjs'
import { colors, marca } from '../../theme'

const TONO_ZONA = { normal: marca.verde, warning: colors.dark.warning, critical: colors.dark.danger }
const TEXTO_NIVEL = { normal: 'En rango', warning: 'Cerca del límite', critical: 'Fuera de rango' }

// Nombre del dispositivo sobre la cifra grande, con su punto en vivo. Con varios dispositivos
// (administrador, supervisor, analista) tocarlo abre el selector; el estado va en la franja de abajo.
function Equipo({ punto, icono, children }) {
  const { c } = useTema()
  const { datos: op, elegir } = useOperador()
  const varios = (op?.dispositivos?.length ?? 0) > 1
  const contenido = (abrir) => (
    <Pressable
      onPress={abrir}
      disabled={!abrir}
      accessibilityRole={abrir ? 'button' : undefined}
      accessibilityLabel={abrir ? `${children}. Cambiar de dispositivo` : undefined}
      hitSlop={8}
      style={({ pressed }) => [s.fila6, { alignSelf: 'stretch' }, abrir && s.toque, pressed && { opacity: 0.7 }]}
    >
      {icono ? <Icon name={icono} size={13} color={c.textMuted} /> : <PuntoVivo color={punto} />}
      <T mayus color={c.textMuted} numberOfLines={1} style={{ flexShrink: 1 }}>
        {children}
      </T>
      {abrir && <Icon name="chevron-down" size={14} color={c.textMuted} />}
    </Pressable>
  )
  if (!varios) return contenido(null)
  return (
    <SelectorDispositivo dispositivos={op.dispositivos} areas={op?.areas ?? []} valor={op.dispositivo?.num} onElegir={elegir}>
      {contenido}
    </SelectorDispositivo>
  )
}

// Área del equipo con su tipo y descripción. Para que el Panel quepa sin desplazarse la
// descripción va en un renglón con «…»; tocarla la muestra completa (y otra vez la recoge).
function AreaEquipo({ area }) {
  const [completa, setCompleta] = useState(false)
  if (!area) return null
  const titulo = `${area.nombre}${area.tipo_area_nombre ? ` · ${area.tipo_area_nombre}` : ''}`
  const linea = (
    <T size={12} lh={16} color="rgba(243,245,242,0.7)" numberOfLines={1}>
      {titulo}
    </T>
  )
  if (!area.descripcion) return linea
  return (
    <Pressable
      onPress={() => setCompleta((x) => !x)}
      accessibilityRole="button"
      accessibilityLabel={`${titulo}. ${area.descripcion}`}
      accessibilityHint={completa ? 'Recoge la descripción del área.' : 'Muestra la descripción completa del área.'}
      accessibilityState={{ expanded: completa }}
      hitSlop={6}
      style={({ pressed }) => [{ gap: 1 }, pressed && { opacity: 0.7 }]}
    >
      {linea}
      <T size={11} lh={15} color="rgba(243,245,242,0.55)" numberOfLines={completa ? undefined : 1}>
        {area.descripcion}
      </T>
    </Pressable>
  )
}

// Lápiz para renombrar junto al nombre del equipo: ícono de 16 px en el mismo renglón (no suma
// alto) con 44 px de área táctil por el hitSlop.
function Renombrar({ onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Renombrar dispositivo"
      hitSlop={14}
      style={({ pressed }) => [s.lapiz, pressed && { opacity: 0.7 }]}
    >
      <Icon name="square-pen" size={16} color="rgba(243,245,242,0.7)" />
    </Pressable>
  )
}

function ZonaPanel({ usuario, op, estado, sinConexion, onAvisos, puedeRenombrar, alRenombrar, gigante = 88 }) {
  const { c } = useTema()
  const { sinLeer } = useAvisos()
  const temp = useCuenta(lecturaDe(op, 'TEMP')?.valor)
  const d = op?.dispositivo
  const l = lecturaDe(op, 'TEMP')
  const u = umbralDe(op, 'TEMP')
  const cabeza = (
    <View style={s.fila12}>
      <Avatar name={`${usuario.nombre} ${usuario.primer_apellido}`} size={40} foto={fuenteFoto(usuario.foto_url)} />
      <View style={{ flex: 1 }}>
        <T size={12} color={c.textMuted}>
          {hoyTexto()}
        </T>
        <T peso={700} size={20} lh={26} style={{ letterSpacing: -0.4 }}>
          Hola, {usuario.nombre}
        </T>
      </View>
      {usuario.organizacion ? <IconButton icon="bell" label="Notificaciones" badge={sinLeer || undefined} inverse onPress={onAvisos} /> : null}
    </View>
  )
  if (estado === 'error' || !d) {
    // Sin dispositivo (cuenta de plataforma o cuenta sin equipos) no hay lectura que mostrar:
    // se deja solo la etiqueta, sin cifra gigante ni barra, para no simular una carga eterna.
    const sinDispositivo = estado !== 'error' && estado !== 'cargando'
    return (
      <>
        {cabeza}
        {sinDispositivo ? (
          <T mayus color={c.textMuted}>
            Sin dispositivo
          </T>
        ) : (
          <>
            <View style={{ gap: 4 }}>
              <T mayus color={c.textMuted}>
                {estado === 'error' ? 'Sin datos' : 'Conectando…'}
              </T>
              <T peso={800} size={gigante} lh={gigante + 2} num style={[s.gigante, { color: 'rgba(243,245,242,0.16)' }]}>
                --.-
              </T>
            </View>
            <BarraRango />
          </>
        )}
      </>
    )
  }
  if (sinConexion) {
    return (
      <>
        {cabeza}
        <View style={{ gap: 4 }}>
          <View style={s.fila6}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Equipo icono="wifi-off">{`${d.nombre} · temperatura`}</Equipo>
            </View>
            {puedeRenombrar && <Renombrar onPress={alRenombrar} />}
          </View>
          <AreaEquipo area={op.area} />
          <T peso={800} size={gigante} lh={gigante + 2} num style={[s.gigante, { color: 'rgba(243,245,242,0.42)' }]}>
            {num(l?.valor)}
            <T peso={800} size={32} color="rgba(243,245,242,0.42)">{` ${UNIDAD.TEMP}`}</T>
          </T>
        </View>
        <T size={13} lh={20} color={c.textSecondary} style={{ maxWidth: 300 }}>
          El dispositivo sigue alertando con LED y buzzer aunque no llegue a la plataforma.
        </T>
      </>
    )
  }
  const calentando = d.estado_dispositivo === 'CALENT'
  const [min, max] = escala(u, 'TEMP')
  const nivel = nivelLectura(l?.valor, u)
  const color = TONO_ZONA[nivel]
  return (
    <>
      {cabeza}
      <View style={{ gap: 4 }}>
        {/* Recién encendido, el sensor de aire se estabiliza unos 20 min: el punto va en ámbar. */}
        <View style={s.fila6}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Equipo punto={calentando ? colors.dark.warning : marca.verde}>{`${d.nombre} · temperatura en vivo`}</Equipo>
          </View>
          {puedeRenombrar && <Renombrar onPress={alRenombrar} />}
        </View>
        <AreaEquipo area={op.area} />
        <T peso={800} size={gigante} lh={gigante + 2} num style={s.gigante}>
          {temp}
          <T peso={800} size={32} color={color} style={{ letterSpacing: -0.6 }}>{` ${UNIDAD.TEMP}`}</T>
        </T>
      </View>
      <View style={{ gap: 8 }}>
        <BarraRango
          desde={posicion(u.advertencia_min, min, max)}
          ancho={posicion(u.advertencia_max, min, max) - posicion(u.advertencia_min, min, max)}
          marca={posicion(l?.valor, min, max)}
        />
        <View style={s.entre}>
          <T size={12} num color={c.textMuted}>{`${min} °C`}</T>
          <T peso={600} size={12} num color={color}>
            {`${TEXTO_NIVEL[nivel]} · ${Number(u.advertencia_min)} – ${Number(u.advertencia_max)} °C`}
          </T>
          <T size={12} num color={c.textMuted}>{`${max} °C`}</T>
        </View>
      </View>
    </>
  )
}

// Mosaico de una variable: verde (humedad), tinta (aire) o apagado sin conexión. En pantallas bajas
// (`bajo`) la cifra y la sparkline se achican; `extra` agranda la sparkline cuando sobra alto.
function Mosaico({ variable, lectura, serie, tipo, sinConexion, desde, cargando, onPress, bajo, extra = 0 }) {
  const { c, oscuro } = useTema()
  const { width } = useWindowDimensions()
  // En 320 px la cifra de humedad con su unidad no cabe en la tarjeta y la unidad brinca de renglón.
  const chico = width < 360
  const info = VARIABLE[variable]
  const verde = tipo === 'verde' && !sinConexion
  const tinta = tipo === 'tinta' && !sinConexion
  const tenue = tinta ? colors.dark.textMuted : c.textMuted
  const tam = chico ? 35 : bajo ? 36 : 42
  const altoSerie = (bajo ? 28 : 36) + extra
  const tamUnidad = chico ? 15 : variable === 'AIRE' ? 16 : 18
  // En tableta la tarjeta es más ancha: la sparkline crece para no quedar perdida a la izquierda.
  const anchoSerie = width >= 600 ? 200 : 128
  const contenido = (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${info.etiqueta}: ver detalle`}
      style={({ pressed }) => [
        s.mosaico,
        { backgroundColor: verde ? marca.verde : tinta ? (oscuro ? '#1E2120' : marca.tinta) : c.surface },
        tinta && oscuro && { borderWidth: 1, borderColor: 'rgba(243,245,242,0.06)' },
        pressed && { opacity: 0.9 },
      ]}
    >
      {!sinConexion && <View style={[s.anilloMini, { borderColor: verde ? 'rgba(18,20,19,0.12)' : 'rgba(243,245,242,0.08)' }]} />}
      <View style={s.fila6}>
        <Icon name={info.icono} size={14} color={verde ? marca.tinta : tenue} />
        <T mayus color={verde ? marca.tinta : tenue}>
          {info.corta}
        </T>
      </View>
      <T peso={800} size={tam} lh={tam + 4} num color={sinConexion ? c.textMuted : verde ? marca.tinta : undefined} style={{ letterSpacing: -1.8 }}>
        {num(lectura?.valor, info.decimales)}
        <T peso={800} size={tamUnidad} color={verde ? marca.tinta : tenue}>
          {variable === 'AIRE' ? ` ${UNIDAD[variable]}` : UNIDAD[variable]}
        </T>
      </T>
      <View style={{ marginTop: 'auto' }}>
        {sinConexion ? (
          <View style={s.fila6}>
            <Icon name="wifi-off" size={14} color={c.offline} />
            <T peso={600} size={12} color={c.offline}>
              {haceCuanto(desde).replace(/^hace/, 'Hace')}
            </T>
          </View>
        ) : cargando ? (
          // El esqueleto ocupa el lugar de la sparkline hasta que llega la serie, igual que la
          // tarjeta de temperatura; así las tres gráficas se ven desde el primer momento.
          <Skeleton width={anchoSerie} height={altoSerie} style={{ borderRadius: 8 }} />
        ) : (
          <Sparkline data={serie} width={anchoSerie} height={altoSerie} color={verde ? marca.tinta : marca.verde} />
        )}
      </View>
    </Pressable>
  )
  if (tinta) return <TemaFijo tema="dark">{contenido}</TemaFijo>
  if (verde) return <TemaFijo tema="light">{contenido}</TemaFijo>
  return contenido
}

// Barras de temperatura: últimas 24 h (por hora) o últimos 7 días (por día). Sin datos recientes,
// las 24 h que terminan en la última lectura guardada (ultima), como en la web. `alto` es el de la
// gráfica: el Panel le da el que sobra en la pantalla para que todo quepa sin desplazarse.
function BarrasTemp({ serie, ultima, dispositivo, cargando = false, onPress, alto = 52, onLayout }) {
  const { c } = useTema()
  const { width } = useWindowDimensions()
  const [rango, setRango] = useState('24h')
  const semana = useDatos(
    () => (rango === '7d' ? lecturasApi.serie(dispositivo, 'TEMP', { intervalo: 'dia', desde: new Date(Date.now() - 7 * 864e5).toISOString() }) : Promise.resolve(null)),
    [rango, dispositivo],
    { clave: CLAVES_DATOS.panelSemana },
  )
  // La serie de 24 h la trae el Panel; la de 7 días se pide al cambiar de pestaña.
  const cargandoVista = rango === '24h' ? cargando : !semana.datos && semana.estado !== 'error'
  // Solo promedios numéricos: un NaN deja la barra sin altura (o cierra la app en Android).
  const puntos = (rango === '7d' ? (semana.datos ?? []) : serie).filter((p) => Number.isFinite(Number(p?.promedio)))
  const valores = puntos.map((p) => Number(p.promedio))
  // Con pocos puntos las barras no se estiran a todo el ancho (un bloque claro enorme): se dejan
  // huecos tenues a la izquierda hasta completar las 24 horas o los 7 días.
  const ranuras = rango === '7d' ? 7 : 24
  const huecos = Math.max(0, ranuras - valores.length)
  const pocos = valores.length < 2
  const mn = valores.length ? Math.min(...valores) : 0
  const mx = valores.length ? Math.max(...valores) : 1
  // «hasta ayer» u «hasta el 21 nov», igual que el eje (que ya dice «Ayer 17:00»)
  const hasta = !ultima ? '' : esHoy(ultima) ? ' hasta hoy' : esAyer(ultima) ? ' hasta ayer' : ` hasta el ${fechaCorta(ultima)}`
  const titulo = rango === '7d' ? 'Temperatura · 7 días' : `Temperatura · 24 h${hasta}`
  return (
    <View onLayout={onLayout} style={[s.tarjeta, { backgroundColor: c.surface, gap: 8 }]}>
      <View style={s.entre}>
        <Pressable onPress={onPress} hitSlop={{ top: 3, bottom: 3 }} accessibilityRole="button" accessibilityLabel={`${titulo}: ver detalle`} style={[s.fila6, s.toqueTitulo, { flexShrink: 1 }]}>
          <T peso={700} size={width < 360 ? 13 : 15} numberOfLines={1} style={{ flexShrink: 1 }}>
            {width < 360 ? 'Temperatura' : titulo}
          </T>
          {width >= 360 && <Icon name="chevron-right" size={16} color={c.textSecondary} />}
        </Pressable>
        <Tabs
          items={[
            { id: '24h', label: '24 h' },
            { id: '7d', label: '7 días' },
          ]}
          value={rango}
          onChange={setRango}
          compacto
        />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: rango === '7d' ? 8 : 3, height: alto }}>
        {cargandoVista ? (
          <Skeleton height={alto} style={{ borderRadius: 8 }} />
        ) : pocos ? (
          <View style={[s.vacioGrafica, { borderColor: c.border, height: alto }]}>
            <Icon name="chart-line" size={16} color={c.textMuted} />
            <T size={12} color={c.textSecondary} style={{ flexShrink: 1 }}>
              {valores.length
                ? `Solo una lectura (${num(valores[0], 1)} °C): aún no hay tendencia.`
                : 'Sin lecturas en este periodo.'}
            </T>
          </View>
        ) : (
          <>
            {Array.from({ length: huecos }, (_, i) => (
              <View key={`h${i}`} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: c.chartGrid }} />
            ))}
            {/* Sin escalón: el esqueleto ya reservó el espacio y las barras deben aparecer a la
                vez que las sparklines de humedad y aire, no una tras otra. */}
            {valores.map((v, i) => (
              <BarraCrece
                key={`${rango}-${i}`}
                style={{
                  flex: 1, borderRadius: 4, backgroundColor: c.grafica,
                  height: Math.round(8 + ((v - mn) / (mx - mn || 1)) * (alto - 8)),
                  // Rampa por posición relativa: igual con 3 barras que con 24; la última, opaca.
                  opacity: i === valores.length - 1 ? 1 : 0.2 + 0.55 * (i / (valores.length - 1)),
                }}
              />
            ))}
          </>
        )}
      </View>
      {cargandoVista ? (
        <View style={s.entre}>
          <Skeleton width={44} height={10} />
          <Skeleton width={86} height={10} />
          <Skeleton width={44} height={10} />
        </View>
      ) : !pocos && (
        <View style={s.entre}>
          <T size={11} color={c.textMuted}>{rango === '7d' ? diaRelativo(puntos[0].periodo) : cuando(puntos[0].periodo)}</T>
          <T size={11} num color={c.textMuted}>{`Mín ${mn.toFixed(1)} · Máx ${mx.toFixed(1)} °C`}</T>
          {/* El extremo derecho es la última barra: su día real («Hoy», «Ayer» o la fecha), no siempre «Hoy». */}
          <T size={11} color={c.textMuted}>
            {rango === '7d' ? diaRelativo(puntos.at(-1).periodo) : cuando(puntos.at(-1).periodo)}
          </T>
        </View>
      )}
    </View>
  )
}

// Estado del equipo en una franja (arriba de humedad y aire): conexión, lectura y batería, en un
// renglón con su ícono (el rótulo va en la etiqueta del lector de pantalla) para ahorrar alto.
function EstadoEquipo({ d }) {
  const { c } = useTema()
  const { width } = useWindowDimensions()
  const est = ESTADO_DISPOSITIVO[d.estado_dispositivo]
  const vivo = enLinea(d)
  const baja = d.nivel_bateria != null && d.nivel_bateria < 20
  // A 320 la celda de «Lectura» queda corta para «cada 120 s»: el relleno del separador baja
  // solo ahí para que el dato se lea completo. A 360 y más se conserva el de siempre.
  const rellenoCelda = width < 360 ? 8 : 12
  const celdas = [
    { k: 'Estado', v: est?.label ?? d.estado_dispositivo, icono: vivo ? 'signal' : 'wifi-off', color: vivo ? c.success : c.offline },
    {
      k: 'Lectura',
      v: vivo ? `cada ${d.intervalo_muestreo_seg} s` : haceCuanto(d.ultima_conexion).replace(/^hace/, 'Hace'),
      icono: 'clock',
      color: c.textMuted,
    },
    { k: 'Batería', v: d.nivel_bateria == null ? '—' : `${d.nivel_bateria} %`, icono: baja ? 'battery-low' : 'battery-full', color: baja ? c.danger : c.textMuted },
  ]
  return (
    <View style={[s.tarjeta, s.equipo, { backgroundColor: c.surface }]}>
      {celdas.map((x, i) => (
        <View
          key={x.k}
          accessible
          accessibilityLabel={`${x.k}: ${x.v}`}
          style={[s.celda, i > 0 && { borderLeftWidth: 1, borderLeftColor: c.border, paddingLeft: rellenoCelda }]}
        >
          <Icon name={x.icono} size={14} color={x.color} />
          <T peso={700} size={13} lh={18} numberOfLines={1} style={{ flexShrink: 1 }} color={x.k === 'Batería' && baja ? c.danger : undefined}>
            {x.v}
          </T>
        </View>
      ))}
    </View>
  )
}

// Misma silueta que el panel cargado: franja de estado, dos mosaicos y la tarjeta de temperatura.
function EsqueletoPanel() {
  const { c } = useTema()
  return (
    <>
      <View style={[s.tarjeta, s.equipo, { backgroundColor: c.surface }]}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={[s.celda, i > 0 && { borderLeftWidth: 1, borderLeftColor: c.border, paddingLeft: 12 }]}>
            <Skeleton width={14} height={14} />
            <Skeleton width={62} height={14} />
          </View>
        ))}
      </View>
      <View style={s.dos}>
        {[0, 1].map((i) => (
          <View key={i} style={[s.mosaico, { backgroundColor: c.surface }]}>
            <Skeleton width={52} height={11} />
            <Skeleton width={96} height={36} />
            <Skeleton width="86%" height={28} />
          </View>
        ))}
      </View>
      <View style={[s.tarjeta, { backgroundColor: c.surface, gap: 8 }]}>
        <View style={s.entre}>
          <Skeleton width="54%" height={16} />
          <Skeleton width={104} height={38} style={{ borderRadius: 999 }} />
        </View>
        <Skeleton height={52} style={{ borderRadius: 8 }} />
        <View style={s.entre}>
          <Skeleton width={44} height={10} />
          <Skeleton width={86} height={10} />
          <Skeleton width={44} height={10} />
        </View>
      </View>
    </>
  )
}

// Panel: el dispositivo en vivo arriba; abajo la franja de estado (conexión, lectura, batería),
// humedad, aire y la temperatura de 24 h o 7 días. La campana abre el centro de avisos. Todo cabe
// sin desplazarse (ver `useAltoGrafica`).
// La app no tiene una pantalla aparte de Dispositivos: el detalle visible del equipo es el Panel.
// El administrador puede renombrarlo desde el encabezado, con una hoja y la misma validación de la API.
function HojaRenombrar({ visible, nombre, alCambiarNombre, error, guardando, onCerrar, onGuardar }) {
  return (
    <HojaInferior visible={visible} titulo="Renombrar dispositivo" onCerrar={onCerrar} etiquetaCerrar="Cancelar">
      <Input
        label="Nombre"
        value={nombre}
        maxLength={60}
        autoCapitalize="sentences"
        accessibilityLabel="Nombre del dispositivo"
        placeholder="Nombre del dispositivo"
        error={error}
        onChangeText={(texto) => alCambiarNombre(texto)}
      />
      <View style={[s.fila12, { justifyContent: 'flex-end' }]}>
        <Button variant="secondary" onPress={onCerrar} disabled={guardando}>
          Cancelar
        </Button>
        <Button onPress={onGuardar} disabled={guardando || !nombre.trim()}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
      </View>
    </HojaInferior>
  )
}

// Alto mínimo y máximo de la gráfica de temperatura y lo más que crece la sparkline de los mosaicos.
const GRAFICA_MIN = 44
const GRAFICA_MAX = 150
const SPARK_EXTRA_MAX = 40

// El Panel cabe en la pantalla sin desplazarse: se miden la zona oscura, el bloque de arriba de la
// hoja (aviso, franja de estado y mosaicos) y la parte fija de la tarjeta de temperatura, y la
// gráfica toma el alto que sobra (entre 44 y 150 px); lo que aún sobre agranda las sparklines
// hasta 40 px, para que en pantallas altas no queden huecos. Si ni con el mínimo cabe (letra del
// sistema muy grande), la página se desplaza como siempre. Los márgenes repiten los de `Pantalla`
// compacta (zona: inset superior + 8 arriba y 22 abajo; hoja: -4 + 16 arriba, 12 entre bloques y
// el pie de la barra inferior o de la burbuja de Nico cuando se ve).
function useAltoGrafica(conSparkline) {
  const { height } = useWindowDimensions()
  const inset = useSafeAreaInsets()
  const burbuja = useBurbujaVisible()
  // Cada medida guarda con qué gráfica (`g`) y sparkline (`e`) se dibujó, para restarlas.
  const [m, setM] = useState({ zona: 0, arriba: 0, e: 0, tarjeta: 0, g: 0 })
  const base = 100 + inset.bottom
  const pie = burbuja ? Math.max(base, espacioBurbuja(true, inset.bottom)) : base
  // Pantallas bajas (menos de 800 px útiles): cifra principal y mosaicos más chicos.
  const bajo = height - inset.top - inset.bottom < 800
  let grafica = 52
  let extra = 0
  if (m.zona && m.arriba && m.tarjeta) {
    const fijo = m.zona + inset.top + 8 + 22 + (16 - 4) + (m.arriba - m.e) + 12 + (m.tarjeta - m.g) + pie
    const libre = height - fijo - 2
    grafica = Math.max(GRAFICA_MIN, Math.min(GRAFICA_MAX, libre))
    // Sin conexión los mosaicos no llevan sparkline: lo que sobra queda como aire al final.
    extra = conSparkline ? Math.max(0, Math.min(SPARK_EXTRA_MAX, libre - grafica)) : 0
  }
  // onLayout llega tras dibujar con los valores de este render: se guardan junto con la medida.
  const medir = (campo, extraMedida) => (e) => {
    const alto = Math.round(e.nativeEvent.layout.height)
    setM((x) => (x[campo] === alto && (!extraMedida || x[extraMedida[0]] === extraMedida[1]) ? x : { ...x, [campo]: alto, ...(extraMedida && { [extraMedida[0]]: extraMedida[1] }) }))
  }
  return {
    grafica,
    extra,
    bajo,
    medirZona: medir('zona'),
    medirArriba: medir('arriba', ['e', extra]),
    medirTarjeta: medir('tarjeta', ['g', grafica]),
  }
}

export function PanelScreen({ navigation }) {
  const { usuario } = useSesion()
  const { estado, datos: op, reintentar, refrescar } = useOperador()
  const d = op?.dispositivo
  const [renombrando, setRenombrando] = useState(false)
  const [nombreBorrador, setNombreBorrador] = useState('')
  const [errorNombre, setErrorNombre] = useState('')
  const [guardandoNombre, setGuardandoNombre] = useState(false)
  const [avisoNombre, setAvisoNombre] = useState(false)
  useEffect(() => {
    if (!avisoNombre) return undefined
    const t = setTimeout(() => setAvisoNombre(false), 4000)
    return () => clearTimeout(t)
  }, [avisoNombre])
  const series = useDatos(
    () => (d ? Promise.all(['TEMP', 'HUM', 'AIRE'].map((v) => lecturasApi.serieConDatos(d.num, v, { ultima: lecturaDe(op, v)?.fecha_hora }))) : new Promise(() => {})),
    [d?.num, d?.ultima_conexion],
    { clave: CLAVES_DATOS.panelSerie },
  )
  const sinConexion = (USAR_MOCKS && ESTADO_FORZADO === 'sinConexion') || (d && !enLinea(d))
  const alto = useAltoGrafica(!sinConexion)
  // La hoja no espera a las series: cada gráfica muestra su esqueleto y se llena cuando llega.
  const cargando = estado === 'cargando' && !op
  const seriesCargando = series.estado === 'cargando' && !series.datos
  const [sT, sH, sA] = series.datos ?? []
  const ver = (variable) => navigation.navigate('Variable', { variable })

  const abrirRenombrar = () => {
    setAvisoNombre(false)
    setNombreBorrador(d?.nombre ?? '')
    setErrorNombre('')
    setGuardandoNombre(false)
    setRenombrando(true)
  }

  const guardarNombre = async () => {
    const limpio = nombreBorrador.trim()
    if (!limpio) {
      setErrorNombre('Escribe un nombre para el dispositivo.')
      return
    }
    setGuardandoNombre(true)
    setErrorNombre('')
    try {
      await dispositivosApi.cambiarNombre(d.num, limpio)
      setRenombrando(false)
      setGuardandoNombre(false)
      setAvisoNombre(true)
      refrescar()
    } catch (e) {
      setErrorNombre(e?.datos?.nombre?.[0] ?? 'No se pudo guardar el nombre.')
      setGuardandoNombre(false)
    }
  }

  return (
    <>
      <Pantalla
        zona={
          <View onLayout={alto.medirZona} style={{ gap: 12 }}>
            <ZonaPanel usuario={usuario} op={op} estado={estado} sinConexion={sinConexion} onAvisos={() => navigation.navigate('Notificaciones')} puedeRenombrar={usuario.rol === 'ADMIN'} alRenombrar={abrirRenombrar} gigante={alto.bajo ? 72 : 88} />
          </View>
        }
        recargando={false}
        onRecargar={reintentar}
        compacta
      >
        {estado === 'error' ? (
          <EstadoError onReintentar={reintentar} />
        ) : !cargando && !d ? (
          <EstadoVacio
            titulo="Sin dispositivos"
            mensaje={
              usuario.organizacion
                ? 'Tu cuenta aún no tiene dispositivos a la vista. Pide al administrador que te asigne uno o que registre los de tu área.'
                : 'La cuenta de plataforma administra las organizaciones desde la web; no tiene dispositivos propios.'
            }
          />
        ) : cargando ? (
          <EsqueletoPanel />
        ) : (
          <>
            <View onLayout={alto.medirArriba} style={{ gap: 12 }}>
              {avisoNombre && <Alerta tono="success" titulo="Nombre guardado." />}
              <EstadoEquipo d={d} />
              <View style={s.dos}>
                <Mosaico variable="HUM" tipo="verde" lectura={lecturaDe(op, 'HUM')} serie={(sH?.puntos ?? []).slice(-6).map((p) => Number(p.promedio))} sinConexion={sinConexion} desde={d.ultima_conexion} cargando={seriesCargando} onPress={() => ver('HUM')} bajo={alto.bajo} extra={alto.extra} />
                <Mosaico variable="AIRE" tipo="tinta" lectura={lecturaDe(op, 'AIRE')} serie={(sA?.puntos ?? []).slice(-6).map((p) => Number(p.promedio))} sinConexion={sinConexion} desde={d.ultima_conexion} cargando={seriesCargando} onPress={() => ver('AIRE')} bajo={alto.bajo} extra={alto.extra} />
              </View>
            </View>
            <BarrasTemp serie={sT?.puntos ?? []} ultima={sT?.ultima} dispositivo={d.num} cargando={seriesCargando} onPress={() => ver('TEMP')} alto={alto.grafica} onLayout={alto.medirTarjeta} />
          </>
        )}
      </Pantalla>
      <HojaRenombrar
        visible={renombrando && Boolean(d)}
        nombre={nombreBorrador}
        alCambiarNombre={(texto) => {
          setErrorNombre('')
          setNombreBorrador(texto)
        }}
        error={errorNombre}
        guardando={guardandoNombre}
        onCerrar={() => {
          if (!guardandoNombre) setRenombrando(false)
        }}
        onGuardar={guardarNombre}
      />
    </>
  )
}

const s = StyleSheet.create({
  fila12: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fila6: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  // Los títulos que abren otra pantalla conservan su renglón pero con 44 px de área táctil.
  toque: { minHeight: 44, justifyContent: 'center', marginVertical: -14 },
  // 38 px de alto (el de las pestañas de al lado) más 3 px de hitSlop arriba y abajo: 44 táctiles.
  toqueTitulo: { minHeight: 38, justifyContent: 'center' },
  lapiz: { width: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
  entre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  gigante: { letterSpacing: -4.6, includeFontPadding: false },
  dos: { flexDirection: 'row', gap: 12 },
  mosaico: { flex: 1, gap: 4, padding: 14, borderRadius: 28, overflow: 'hidden' },
  anilloMini: { position: 'absolute', right: -70, top: -70, width: 160, height: 160, borderRadius: 80, borderWidth: 2 },
  tarjeta: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 28 },
  equipo: { flexDirection: 'row', gap: 12, paddingVertical: 10 },
  celda: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  vacioGrafica: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed',
  },
})
