// Inicio de Nico AI (sin mensajes), como el estado vacío de la web: Nico con el saludo, las sugerencias y,
// al pie, una línea discreta con las últimas lecturas y el estado del equipo.
//
// Nada se mide ni se recorta (lección de la 0.2.28 en Android real): sin alturas fijas ni calculadas, sin
// `numberOfLines` en las sugerencias y sin capas con `opacity: 0` que esperen un `onLayout`. El bloque va
// centrado en un ScrollView con `flexGrow: 1`: si cabe, no se desplaza; si no cabe (letra grande, pantalla
// baja), crece y se desplaza en lugar de dejar el texto sin dibujar. Con poco espacio se ven 2 sugerencias
// en vez de 4, pero siempre con su texto.
import { Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { Aparece, Icon, T } from '../../components/ui'
import { useTema } from '../../context/TemaContext'
import { esLecturaVieja, lecturaDe, textoUltimaLectura } from '../../hooks/useOperador'
import { enLinea, UNIDAD, VARIABLE } from '../../utils/convertir'
import { marca } from '../../theme'

// Cara de Nico (recorte redondo con fondo transparente).
const CARA_NICO = require('../../../assets/nico-cara.png')
const ORDEN = ['TEMP', 'HUM', 'AIRE']
const NBSP = '\u00a0'
// Un código como «A-03» o «NC-0501» no se parte al final de la línea (unidor de palabras invisible, U+2060).
const sinPartir = (texto) => String(texto ?? '').replace(/\b([A-Z]{1,4})-(\d+)\b/g, '$1\u2060-\u2060$2')

export function InicioNico({ saludo, d, mostrarResumen, lecturas, alertas, tarjetas, onElegir }) {
  const { height, fontScale } = useWindowDimensions()
  // Pantalla baja o letra grande: 2 sugerencias en lugar de 4 (siempre legibles).
  const apretado = height < 700 || (fontScale || 1) > 1.15
  // Con poco alto (≈780 dp) Nico va junto al saludo; con más alto, arriba y centrado.
  const enFila = height < 800 || (fontScale || 1) > 1.15
  const visibles = tarjetas.slice(0, apretado ? 2 : 4)
  const filas = []
  for (let i = 0; i < visibles.length; i += 2) filas.push(visibles.slice(i, i + 2))
  return (
    <ScrollView
      style={s.hoja}
      contentContainerStyle={s.inicio}
      showsVerticalScrollIndicator={false}
      bounces={false}
      overScrollMode="never"
      keyboardShouldPersistTaps="handled"
    >
      <Aparece style={enFila ? s.saludoFila : s.saludo}>
        <View style={enFila ? s.insigniaChica : s.insignia}>
          <Image source={CARA_NICO} style={enFila ? s.caraChica : s.cara} accessibilityIgnoresInvertColors />
        </View>
        <T peso={800} size={22} lh={28} style={enFila ? s.saludoFilaTexto : s.saludoTexto}>
          {saludo}
        </T>
      </Aparece>
      <Aparece indice={1} style={s.rejilla}>
        {filas.map((fila) => (
          <View key={fila[0].texto} style={s.fila}>
            {fila.map((x) => (
              <Tarjeta key={x.texto} x={x} onElegir={onElegir} />
            ))}
            {fila.length === 1 && <View style={s.hueco} />}
          </View>
        ))}
      </Aparece>
      {mostrarResumen && d ? (
        <Aparece indice={2}>
          <Resumen lecturas={lecturas} alertas={alertas} d={d} />
        </Aparece>
      ) : null}
    </ScrollView>
  )
}

// Sugerencia: ícono y título en una fila, y debajo la pregunta completa (todo el texto, sin recortes).
function Tarjeta({ x, onElegir }) {
  const { c } = useTema()
  return (
    <Pressable
      onPress={() => onElegir(x.texto)}
      accessibilityRole="button"
      accessibilityLabel={`${x.titulo}. ${x.texto}`}
      style={({ pressed }) => [
        s.tarjeta,
        { backgroundColor: x.destacada ? marca.tinta : c.surface, borderColor: x.destacada ? marca.tinta : c.border },
        pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
      ]}
    >
      <View style={s.titulo}>
        <Icon name={x.icono} size={15} color={x.destacada ? marca.verde : c.accent} />
        <T peso={700} size={13} lh={17} color={x.destacada ? marca.claro : undefined} style={s.tituloTexto}>
          {sinPartir(x.titulo)}
        </T>
      </View>
      <T size={12} lh={17} color={x.destacada ? marca.tenue : c.textMuted}>
        {sinPartir(x.texto)}
      </T>
    </Pressable>
  )
}

// Línea discreta al pie, como en la web: las tres lecturas y, debajo, el estado del equipo y las alertas
// pendientes. Sin conexión dice lo mismo que el Panel: «Sin conexión · Última lectura · <día, hora>», con la
// `fecha_hora` de la temperatura tal como la devuelve la API (si falta, la más reciente), y los valores atenuados.
function Resumen({ lecturas, alertas, d }) {
  const { c } = useTema()
  const lista = lecturas ?? []
  const porVariable = ORDEN.map((v) => [v, lecturaDe({ lecturas: lista }, v)])
  const con = porVariable.filter(([, l]) => l).map(([, l]) => l)
  const sinConexion = !enLinea(d)
  const vieja = sinConexion || con.some((l) => esLecturaVieja(l, d))
  const referencia = lecturaDe({ lecturas: lista }, 'TEMP') ?? con.reduce((a, l) => (!a || l.fecha_hora > a.fecha_hora ? l : a), null)
  const pendientes = (alertas ?? []).filter((a) => a.dispositivo === d.num && a.estado === 'PENDIENTE').length
  const ultima = referencia ? textoUltimaLectura(referencia).replace(/ · (.*)$/, (_, f) => ` · ${f.replace(/ /g, NBSP)}`) : 'Sin lecturas registradas'
  const calentando = d.estado_dispositivo === 'CALENT'
  const estado = sinConexion ? 'Sin conexión' : calentando ? 'Calentando' : 'En línea'
  const colorEstado = sinConexion ? c.offline : calentando ? c.warning : c.success
  const detalle = con
    .map((l) => `${VARIABLE[l.variable].etiqueta} ${Number(l.valor).toFixed(VARIABLE[l.variable].decimales)} ${UNIDAD[l.variable]}`)
    .join(', ')
  return (
    <View style={s.resumen} accessible accessibilityLabel={`${estado}. ${vieja ? ultima : 'Últimas lecturas'}${detalle ? `: ${detalle}` : ''}. Alertas pendientes: ${pendientes}`}>
      <View style={s.lecturas}>
        {porVariable.map(([v, l]) => (
          <View key={v} style={s.lectura}>
            <Icon name={VARIABLE[v].icono} size={14} color={c.textMuted} strokeWidth={1.75} />
            <T peso={600} size={13} lh={18} num color={vieja && l ? c.textMuted : c.textSecondary}>
              {l ? `${Number(l.valor).toFixed(VARIABLE[v].decimales)} ${UNIDAD[v]}` : '—'}
            </T>
          </View>
        ))}
      </View>
      <View style={s.estadoFila}>
        <View style={s.estado}>
          <View style={s.estadoIcono}>
            <Icon name={sinConexion ? 'wifi-off' : 'circle-check'} size={14} color={colorEstado} />
          </View>
          <T size={12} lh={17} color={c.textMuted} style={s.estadoTexto}>
            <T peso={700} size={12} lh={17} color={colorEstado}>
              {estado}
            </T>
            {vieja ? ` · ${ultima}` : ''}
          </T>
        </View>
        <View style={s.pendientes}>
          <Icon name="bell" size={14} color={pendientes ? c.warning : c.textMuted} strokeWidth={1.75} />
          <T size={12} lh={17} color={pendientes ? c.warning : c.textMuted}>
            <T peso={700} size={12} lh={17} num color={pendientes ? c.warning : c.textSecondary}>
              {pendientes}
            </T>
            {pendientes === 1 ? ' pendiente' : ' pendientes'}
          </T>
        </View>
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  hoja: { flex: 1 },
  inicio: { flexGrow: 1, justifyContent: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 12 },
  saludo: { alignItems: 'center', gap: 10 },
  insignia: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: marca.tinta, borderWidth: 3, borderColor: 'rgba(43,196,122,0.22)' },
  cara: { width: '100%', height: '100%', borderRadius: 30 },
  saludoFila: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  insigniaChica: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: marca.tinta, borderWidth: 3, borderColor: 'rgba(43,196,122,0.22)' },
  caraChica: { width: '100%', height: '100%', borderRadius: 22 },
  saludoFilaTexto: { flex: 1, minWidth: 0, letterSpacing: -0.4 },
  saludoTexto: { textAlign: 'center', letterSpacing: -0.4 },
  rejilla: { gap: 8 },
  fila: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  hueco: { flex: 1 },
  tarjeta: { flex: 1, minWidth: 0, minHeight: 80, gap: 4, padding: 10, borderRadius: 16, borderWidth: 1 },
  titulo: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  tituloTexto: { flex: 1, minWidth: 0 },
  resumen: { gap: 8, paddingHorizontal: 4 },
  lecturas: { flexDirection: 'row', justifyContent: 'space-between' },
  lectura: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  estadoFila: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  estado: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  estadoIcono: { minHeight: 17, justifyContent: 'center' },
  estadoTexto: { flex: 1, minWidth: 0 },
  pendientes: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
})
