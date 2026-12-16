// Inicio de Nico AI (sin mensajes): saludo, resumen del equipo y sugerencias. Todo cabe en la hoja sin
// desplazarse: el saludo y el resumen son fijos y compactos, y las sugerencias ocupan lo que sobra.
import { useState } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import { Aparece, Icon, T } from '../../components/ui'
import { useTema } from '../../context/TemaContext'
import { esLecturaVieja, textoUltimaLectura } from '../../hooks/useOperador'
import { UNIDAD, VARIABLE } from '../../utils/convertir'
import { hora } from '../../utils/formato'
import { marca } from '../../theme'

// Cara de Nico (recorte redondo con fondo transparente).
const CARA_NICO = require('../../../assets/nico-cara.png')
const ESTADO = { LINEA: 'En línea', SINCONEX: 'Sin conexión', CALENT: 'Calentando' }
const ORDEN = ['TEMP', 'HUM', 'AIRE']
const SEPARACION = 10

export function InicioNico({ saludo, d, pregunta, mostrarResumen, lecturas, alertas, tarjetas, onElegir }) {
  const { c } = useTema()
  const [alto, setAlto] = useState(null)
  return (
    <View style={s.inicio}>
      <View style={s.saludoFila}>
        <View style={s.insignia}>
          <Image source={CARA_NICO} style={s.cara} accessibilityIgnoresInvertColors />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T peso={800} size={20} lh={26} numberOfLines={2} style={{ letterSpacing: -0.4 }}>
            {saludo}
          </T>
          {d ? (
            <T size={13} lh={18} color={c.textMuted} numberOfLines={2}>
              {pregunta}
            </T>
          ) : null}
        </View>
      </View>
      {mostrarResumen && d && <ResumenInicio lecturas={lecturas} alertas={alertas} d={d} />}
      {/* Lo que queda de alto: la rejilla muestra solo las filas de sugerencias que caben completas. */}
      <View style={s.espacio} onLayout={(e) => setAlto(e.nativeEvent.layout.height)}>
        <Rejilla key={tarjetas.map((t) => t.texto).join('|')} tarjetas={tarjetas} alto={alto} onElegir={onElegir} />
      </View>
    </View>
  )
}

// Sugerencias en dos columnas. Se dibujan todas fuera de la vista para medir cada fila; luego
// quedan solo las filas que caben en `alto` (ninguna se corta ni se desplaza).
function Rejilla({ tarjetas, alto, onElegir }) {
  const [medidas, setMedidas] = useState({})
  // Si con el formato normal no caben todas las filas, se prueba el compacto (texto a 2 líneas, menos
  // relleno) antes de quitar sugerencias.
  const [compacta, setCompacta] = useState(false)
  const filas = []
  for (let i = 0; i < tarjetas.length; i += 2) filas.push(tarjetas.slice(i, i + 2))
  const midio = filas.every((_, i) => medidas[i] != null)
  let caben = filas.length
  if (midio && alto != null) {
    let usado = 0
    caben = 0
    for (let i = 0; i < filas.length; i++) {
      const siguiente = usado + (i ? SEPARACION : 0) + medidas[i]
      if (siguiente > alto + 0.5) break
      usado = siguiente
      caben = i + 1
    }
  }
  const reintentar = midio && alto != null && caben < filas.length && !compacta
  if (reintentar) {
    // Reintento con el formato compacto: se vuelve a medir con otras alturas (ajuste durante el render).
    setCompacta(true)
    setMedidas({})
  }
  const verlas = midio && alto != null && !reintentar
  return (
    <View style={[s.rejilla, !verlas && { opacity: 0 }]} pointerEvents={verlas ? 'auto' : 'none'}>
      {filas.slice(0, caben).map((fila, i) => (
        <View
          key={fila[0].texto}
          style={s.filaTarjetas}
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height
            setMedidas((m) => (m[i] === h ? m : { ...m, [i]: h }))
          }}
        >
          {fila.map((x, j) => (
            <Tarjeta key={x.texto} x={x} indice={i * 2 + j} compacta={compacta} onElegir={onElegir} />
          ))}
          {fila.length === 1 && <View style={{ flex: 1 }} />}
        </View>
      ))}
    </View>
  )
}

function Tarjeta({ x, indice, compacta, onElegir }) {
  const { c } = useTema()
  return (
    <Aparece indice={indice} style={{ flex: 1, minWidth: 0 }}>
      <Pressable
        onPress={() => onElegir(x.texto)}
        accessibilityRole="button"
        accessibilityLabel={x.texto}
        style={({ pressed }) => [
          s.tarjeta,
          compacta && s.tarjetaCompacta,
          { backgroundColor: x.destacada ? marca.tinta : c.surface, borderColor: x.destacada ? marca.tinta : c.border },
          pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
        ]}
      >
        <View style={s.tarjetaTitulo}>
          <View style={[s.icono, { backgroundColor: x.destacada ? marca.verde : c.accentSoft }]}>
            <Icon name={x.icono} size={13} color={x.destacada ? marca.tinta : c.success} />
          </View>
          <T peso={700} size={13} lh={16} numberOfLines={2} color={x.destacada ? marca.claro : undefined} style={{ flex: 1 }}>
            {x.titulo}
          </T>
        </View>
        <T size={12} lh={16} numberOfLines={compacta ? 2 : undefined} color={x.destacada ? marca.tenue : c.textMuted}>
          {x.texto}
        </T>
      </Pressable>
    </Aparece>
  )
}

// Tres mini-tarjetas en una fila: últimas lecturas, alertas pendientes y conexión del equipo.
// Con el equipo sin conexión las lecturas son la última medición registrada: atenuadas y con la
// marca «Última lectura · día, hora».
function ResumenInicio({ lecturas, alertas, d }) {
  const { c } = useTema()
  const ultimas = ORDEN.map((v) => [v, (lecturas ?? []).find((l) => l.variable === v)])
  const con = ultimas.filter(([, l]) => l).map(([, l]) => l)
  const vieja = con.some((l) => esLecturaVieja(l, d))
  const reciente = con.reduce((a, l) => (!a || l.fecha_hora > a.fecha_hora ? l : a), null)
  const pendientes = (alertas ?? []).filter((a) => a.dispositivo === d.num && a.estado === 'PENDIENTE').length
  const estado = ESTADO[d.estado_dispositivo] ?? 'Sin conexión'
  const marcaVieja = reciente ? textoUltimaLectura(reciente).replace(/ · (.*)$/, (_, f) => ` · ${f.replace(/ /g, ' ')}`) : ''
  const detalle = con
    .map((l) => `${VARIABLE[l.variable].etiqueta} ${Number(l.valor).toFixed(VARIABLE[l.variable].decimales)} ${UNIDAD[l.variable]}`)
    .join(', ')
  const caja = [s.mini, { backgroundColor: c.surface, borderColor: c.border }]
  return (
    <View style={s.resumenFila} accessibilityLabel="Resumen del equipo">
      <View
        style={[caja, { flex: 1.35 }]}
        accessible
        accessibilityLabel={con.length ? `${vieja ? textoUltimaLectura(reciente) : 'Últimas lecturas'}: ${detalle}` : 'Sin lecturas registradas'}
      >
        <T color={c.textMuted} size={11} peso={600} numberOfLines={1}>Últimas lecturas</T>
        {con.length ? (
          <>
            {ultimas.map(([v, l]) => (
              <View key={v} style={s.lectura}>
                <Icon name={VARIABLE[v].icono} size={12} color={c.textMuted} />
                <T peso={700} size={13} lh={18} num numberOfLines={1} color={vieja && l ? c.textMuted : undefined}>
                  {l ? `${Number(l.valor).toFixed(VARIABLE[v].decimales)} ${UNIDAD[v]}` : '—'}
                </T>
              </View>
            ))}
            <T size={10} lh={13} color={vieja ? c.warning : c.textMuted} numberOfLines={2}>
              {vieja ? marcaVieja : hora(reciente.fecha_hora)}
            </T>
          </>
        ) : (
          <T peso={700} size={12} lh={16} color={c.textMuted}>Sin lecturas registradas</T>
        )}
      </View>
      <View style={[caja, { flex: 1 }]} accessible accessibilityLabel={`Alertas pendientes de este dispositivo: ${pendientes}`}>
        <T color={c.textMuted} size={11} peso={600} numberOfLines={1}>Pendientes</T>
        <T peso={800} size={22} lh={28} num>{pendientes}</T>
      </View>
      <View style={[caja, { flex: 1 }]} accessible accessibilityLabel={`Conexión: ${estado}`}>
        <T color={c.textMuted} size={11} peso={600} numberOfLines={1}>Conexión</T>
        <T peso={800} size={13} lh={17} color={estado === 'En línea' ? c.success : c.warning} numberOfLines={2}>{estado}</T>
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  inicio: { flex: 1, padding: 16, gap: 12 },
  saludoFila: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  insignia: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: marca.tinta, borderWidth: 3, borderColor: 'rgba(43,196,122,0.22)' },
  cara: { width: '100%', height: '100%', borderRadius: 999 },
  espacio: { flex: 1, minHeight: 0, overflow: 'hidden', justifyContent: 'center' },
  rejilla: { gap: SEPARACION },
  filaTarjetas: { flexDirection: 'row', gap: SEPARACION, alignItems: 'stretch' },
  tarjeta: { flex: 1, gap: 6, padding: 10, borderRadius: 16, borderWidth: 1 },
  tarjetaCompacta: { gap: 3, padding: 8 },
  tarjetaTitulo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  icono: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  resumenFila: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  mini: { minWidth: 0, gap: 3, padding: 10, borderRadius: 14, borderWidth: 1 },
  lectura: { flexDirection: 'row', alignItems: 'center', gap: 6 },
})
