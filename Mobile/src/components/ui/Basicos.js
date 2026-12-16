import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Animated, Image, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native'
import { useAnimaciones } from '../../context/PreferenciasContext'
import { useTema } from '../../context/TemaContext'
import { conAlfa, control, font, radius } from '../../theme'
import { Icon } from './Icon'
import { MOV, usePresion, useSigue } from './mov'
import { T } from './Texto'

// Los tokens de movimiento viven en mov.js; se reexportan porque las pantallas los importan de aquí.
export { MOV }

const BotonAnimado = Animated.createAnimatedComponent(Pressable)

// Padding vertical de toque para que un control de `alto` llegue a los 44 px (hitSlop, sin agrandarlo).
const toqueVertical = (alto) => Math.max(0, Math.ceil((control.toque - alto) / 2))

// Entrada de un bloque o fila: aparece y sube un poco, escalonado por `indice` (como ui-sube en la web).
export function Aparece({ indice = 0, style, children }) {
  const animar = useAnimaciones()
  const [p] = useState(() => new Animated.Value(animar ? 0 : 1))
  useEffect(() => {
    if (!animar) return
    Animated.timing(p, { toValue: 1, duration: MOV.base, delay: Math.min(indice, 6) * 30, easing: MOV.entrada, useNativeDriver: true }).start()
  }, [animar, indice, p])
  const sube = p.interpolate({ inputRange: [0, 1], outputRange: [8, 0] })
  return <Animated.View style={[style, { opacity: p, transform: [{ translateY: sube }] }]}>{children}</Animated.View>
}

// Tonos de nc-tone--*: fondo y color de texto.
export function tono(c, t) {
  return {
    neutral: [c.surfaceMuted, c.textSecondary],
    accent: [c.accent, c.accentContrast],
    ink: [c.textPrimary, c.surface],
    success: [c.successSoft, c.success],
    warning: [c.warningSoft, c.warning],
    danger: [c.dangerSoft, c.danger],
    offline: [c.offlineSoft, c.offline],
  }[t ?? 'neutral']
}

export const STATUS = {
  normal: { tone: 'success', icon: 'circle-check', label: 'Normal' },
  warning: { tone: 'warning', icon: 'triangle-alert', label: 'Advertencia' },
  critical: { tone: 'danger', icon: 'octagon-alert', label: 'Crítico' },
  offline: { tone: 'offline', icon: 'wifi-off', label: 'Sin señal' },
}
export const LEVEL = {
  info: { tone: 'neutral', icon: 'info' },
  normal: { tone: 'success', icon: 'circle-check' },
  warning: { tone: 'warning', icon: 'triangle-alert' },
  critical: { tone: 'danger', icon: 'octagon-alert' },
  offline: { tone: 'offline', icon: 'wifi-off' },
}

export function Badge({ tone: t, icon, dot, size, children }) {
  const { c } = useTema()
  const [bg, fg] = tono(c, t)
  const lg = size === 'lg'
  return (
    <View style={[s.badge, { backgroundColor: bg, height: lg ? 30 : 24, paddingLeft: lg ? 10 : 8, paddingRight: lg ? 12 : 10 }]}>
      {icon ? <Icon name={icon} size={14} color={fg} /> : dot ? <View style={[s.dot, { backgroundColor: fg }]} /> : null}
      <T peso={600} size={lg ? 13 : 12} lh={16} color={fg}>
        {children}
      </T>
    </View>
  )
}

export function StatusBadge({ status = 'normal', label, size }) {
  const st = STATUS[status]
  return (
    <Badge tone={st.tone} icon={st.icon} size={size}>
      {label ?? st.label}
    </Badge>
  )
}

export function IconCircle({ name, size = 'md', tone: t = 'neutral' }) {
  const { c } = useTema()
  // El círculo neutro lleva el verde suave del acento (en oscuro queda como antes).
  const [bg, fg] = t === 'neutral' ? [c.iconoNeutro, c.iconoNeutroTexto] : tono(c, t)
  const lado = { sm: 32, md: 40, lg: 48 }[size] ?? 40
  return (
    <View style={[s.circulo, { width: lado, height: lado, backgroundColor: bg }]}>
      <Icon name={name} size={Math.round(lado * 0.45)} color={fg} />
    </View>
  )
}

const iniciales = (n = '') =>
  n
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()

// `foto`: fuente de la imagen ({uri, headers}); si falta o no carga, quedan las iniciales.
export function Avatar({ name, size = 40, foto }) {
  const { c } = useTema()
  const [fallida, setFallida] = useState(null) // { uri, auth } de la imagen que no cargó
  const [cargada, setCargada] = useState(null) // { uri, auth, url } del blob web
  const uri = foto?.uri
  const auth = foto?.headers?.Authorization
  // react-native-web ignora los headers de <Image>: en la web la foto se pide con fetch y el
  // token, y se muestra con un blob local. En nativo el Image sí manda el encabezado.
  useEffect(() => {
    if (Platform.OS !== 'web' || !uri || !auth) return undefined
    let vivo = true
    let creada = null
    fetch(uri, { headers: { Authorization: auth } })
      .then((respuesta) => (respuesta.ok ? respuesta.blob() : null))
      .then((blob) => {
        if (!vivo || !blob) return
        creada = URL.createObjectURL(blob)
        setCargada({ uri, auth, url: creada })
      })
      .catch(() => {})
    return () => {
      vivo = false
      if (creada) URL.revokeObjectURL(creada)
    }
  }, [uri, auth])
  const urlWeb = cargada && cargada.uri === uri && cargada.auth === auth ? cargada.url : null
  // Misma fuente mientras no cambien la ruta ni el token: un objeto nuevo en cada render haría
  // que la imagen se volviera a pedir.
  const fuente = useMemo(() => {
    if (!uri) return null
    if (Platform.OS === 'web' && auth) return urlWeb ? { uri: urlWeb } : null
    return { uri, ...(auth ? { headers: { Authorization: auth } } : {}) }
  }, [uri, auth, urlWeb])
  const falloActual = fallida && fallida.uri === uri && fallida.auth === auth
  const conFoto = !!fuente?.uri && !falloActual
  return (
    <View style={[s.circulo, { width: size, height: size, backgroundColor: c.accentSoft, borderWidth: 1, borderColor: c.border, overflow: 'hidden' }]}>
      {conFoto ? (
        <Image
          source={fuente}
          style={{ width: size, height: size }}
          onError={() => setFallida({ uri, auth })}
          accessibilityLabel={name ? `Foto de ${name}` : 'Foto de perfil'}
        />
      ) : (
        <T peso={700} size={Math.round(size * 0.38)} style={{ letterSpacing: -0.2 }}>
          {iniciales(name)}
        </T>
      )}
    </View>
  )
}

export function Battery({ level = 0, hideLabel, color }) {
  const { c } = useTema()
  const fg = color ?? (level <= 15 ? c.danger : level <= 30 ? c.warning : c.textSecondary)
  return (
    <View style={s.fila6}>
      <View style={[s.bateria, { borderColor: fg }]}>
        <View style={{ width: `${Math.max(4, Math.min(100, level))}%`, height: '100%', borderRadius: 1.5, backgroundColor: fg }} />
        <View style={[s.borne, { backgroundColor: fg }]} />
      </View>
      {!hideLabel && (
        <T peso={600} size={13} num color={fg}>
          {Math.round(level)}%
        </T>
      )}
    </View>
  )
}

export function Card({ padding = 'md', style, children }) {
  const { c } = useTema()
  const p = { sm: 16, md: 24, lg: 32 }[padding] ?? 24
  return <View style={[{ backgroundColor: c.surface, borderRadius: radius.lg, padding: p }, style]}>{children}</View>
}

const ALTO_BOTON = { sm: control.altoSm, md: control.alto, lg: 56 }
// `loading`: el contenido queda en su sitio, invisible (el ancho no cambia), con un spinner encima; ignora
// los toques y marca «ocupado», pero no se atenúa como `disabled`. Al presionar se encoge a 0,97.
export function Button({ variant = 'primary', size = 'md', icon, block, disabled, loading, onPress, paddingHorizontal, accessibilityLabel, children }) {
  const { c } = useTema()
  const { manejadores, estilo } = usePresion(0.97)
  const colores = {
    primary: [c.accent, c.accentContrast, 'transparent'],
    secondary: [c.controlFondo, c.textPrimary, c.controlBorde],
    ghost: ['transparent', c.textPrimary, 'transparent'],
    destructive: [c.danger, c.dangerContrast, 'transparent'],
    danger: [c.dangerSoft, c.danger, 'transparent'],
  }[variant]
  const [bg, fg, borde] = disabled ? [c.surfaceMuted, c.textMuted, 'transparent'] : colores
  const letra = size === 'lg' ? 16 : size === 'md' ? control.letra : control.letraSm
  return (
    <BotonAnimado
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled}
      onPress={loading ? undefined : onPress}
      {...manejadores}
      // El botón pequeño mide 36: el hitSlop vertical le da los 44 de toque sin agrandarlo.
      hitSlop={toqueVertical(ALTO_BOTON[size]) ? { top: toqueVertical(ALTO_BOTON[size]), bottom: toqueVertical(ALTO_BOTON[size]) } : undefined}
      style={[
        s.boton,
        { height: ALTO_BOTON[size], paddingHorizontal: paddingHorizontal ?? (size === 'lg' ? 32 : size === 'md' ? 20 : 16), backgroundColor: bg, borderColor: borde },
        block && { alignSelf: 'stretch' },
        estilo,
      ]}
    >
      <View style={[s.contenidoBoton, loading && { opacity: 0 }]}>
        {icon && <Icon name={icon} size={size === 'lg' ? 20 : 18} color={fg} />}
        <T peso={control.peso} size={letra} color={fg}>
          {children}
        </T>
      </View>
      {loading ? <ActivityIndicator size="small" color={fg} style={[s.spinner, { transform: [{ scale: size === 'sm' ? 0.7 : 0.8 }] }]} /> : null}
    </BotonAnimado>
  )
}

// IconButton: variante oscura `inverse` para la zona oscura de las pantallas.
export function IconButton({ icon, label, badge, size = 'md', variant = 'secondary', inverse, onPress }) {
  const { c } = useTema()
  const lado = size === 'lg' ? 48 : size === 'sm' ? control.altoSm : 44
  const bg = inverse ? 'rgba(243,245,242,0.08)' : variant === 'primary' ? c.accent : variant === 'ghost' ? 'transparent' : c.controlFondo
  const fg = inverse ? '#F3F5F2' : variant === 'primary' ? c.accentContrast : c.textPrimary
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        s.circulo,
        { width: lado, height: lado, backgroundColor: bg, borderWidth: inverse ? 0 : 1, borderColor: variant === 'secondary' ? c.controlBorde : 'transparent' },
        pressed && { opacity: 0.8, transform: [{ scale: 0.92 }] },
      ]}
    >
      <Icon name={icon} size={20} color={fg} />
      {badge ? (
        <View style={[s.insignia, { backgroundColor: c.danger, borderColor: inverse ? '#121413' : c.surface }]}>
          <T peso={700} size={11} lh={14} color={c.dangerContrast}>
            {badge}
          </T>
        </View>
      ) : null}
    </Pressable>
  )
}

// Campo de texto en cápsula con la altura (`size`: «md» 44, «sm» 36) y el borde de todos los controles;
// el realce (borde verde y aro) solo aparece con foco o error. Con secureTextEntry agrega al final el
// botón para mostrar u ocultar la contraseña (como la web).
export function Input({ label, icon, suffix, error, secureTextEntry, size = 'md', onFocus, onBlur, ...rest }) {
  const { c } = useTema()
  const [visible, setVisible] = useState(false)
  const [foco, setFoco] = useState(false)
  const textoVer = visible ? 'Ocultar contraseña' : 'Mostrar contraseña'
  const alto = size === 'sm' ? control.altoSm : control.alto
  const borde = error ? c.danger : foco ? c.focusRing : c.controlBorde
  return (
    <View style={{ gap: 6 }}>
      {label && (
        <T peso={600} size={13} lh={18} color={c.textSecondary}>
          {label}
        </T>
      )}
      <View
        style={[
          s.input,
          { height: alto, paddingLeft: size === 'sm' ? 14 : 16, backgroundColor: c.controlFondo, borderColor: borde },
          foco && !error && { boxShadow: `0 0 0 3px ${conAlfa(c.focusRing, 0.3)}` },
        ]}
      >
        {icon && <Icon name={icon} size={18} color={c.textMuted} />}
        <TextInput
          {...rest}
          secureTextEntry={secureTextEntry && !visible}
          placeholderTextColor={c.textMuted}
          onFocus={(e) => {
            setFoco(true)
            onFocus?.(e)
          }}
          onBlur={(e) => {
            setFoco(false)
            onBlur?.(e)
          }}
          style={[s.campo, { color: c.textPrimary, fontFamily: font[500] }, Platform.OS === 'web' && { outlineStyle: 'none' }]}
        />
        {suffix && (
          <T peso={600} size={13} color={c.textMuted}>
            {suffix}
          </T>
        )}
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={textoVer}
            accessibilityState={{ selected: visible }}
            onPress={() => setVisible(!visible)}
            // El ícono mide 20: el hitSlop da 44 de toque sin agrandar el campo.
            hitSlop={12}
            style={({ pressed }) => pressed && { opacity: 0.6 }}
          >
            <Icon name={visible ? 'eye-off' : 'eye'} size={20} color={c.textMuted} />
          </Pressable>
        )}
      </View>
      {error ? (
        <View style={s.fila6}>
          <Icon name="circle-x" size={14} color={c.danger} />
          <T size={12} lh={16} color={c.danger} style={{ flex: 1 }}>
            {error}
          </T>
        </View>
      ) : null}
    </View>
  )
}

// Burbuja del contador de Chip y Tabs: neutra; verde solo cuando `atencion` (el número pide actuar).
export function Cuenta({ n, seleccionado, atencion }) {
  const { c } = useTema()
  const [bg, fg] = atencion
    ? [c.accent, c.accentContrast]
    : seleccionado
      ? [conAlfa(c.seleccionTexto, 0.2), c.seleccionTexto]
      : [c.border, c.textSecondary]
  return (
    <View style={[s.cuenta, { backgroundColor: bg }]}>
      <T peso={600} size={11} lh={20} color={fg}>
        {n}
      </T>
    </View>
  )
}

// Chip de filtro en cápsula: «sm» 36 por defecto, «md» 44. Color y borde pasan de uno a otro en
// `MOV.rapido`, al presionar se encoge a 0,97. `count` lleva la burbuja neutra y `atencion` la pinta
// verde (p. ej. `atencion={pendientes > 0}`).
export function Chip({ selected, count, atencion, size = 'sm', onPress, children }) {
  const { c } = useTema()
  const { manejadores, estilo } = usePresion(0.97)
  const p = useSigue(selected ? 1 : 0, MOV.rapido)
  const fondo = p.interpolate({ inputRange: [0, 1], outputRange: [c.controlFondo, c.seleccion] })
  const borde = p.interpolate({ inputRange: [0, 1], outputRange: [c.controlBorde, c.seleccion] })
  const alto = size === 'md' ? control.alto : control.altoSm
  const slop = toqueVertical(alto)
  return (
    <BotonAnimado
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={typeof children === 'string' && count != null ? `${children} (${count})` : undefined}
      onPress={onPress}
      {...manejadores}
      hitSlop={slop ? { top: slop, bottom: slop } : undefined}
      style={estilo}
    >
      <Animated.View style={[s.chip, { height: alto, backgroundColor: fondo, borderColor: borde }]}>
        <T peso={control.peso} size={size === 'md' ? control.letra : control.letraSm} color={selected ? c.seleccionTexto : c.textSecondary}>
          {children}
        </T>
        {count != null && <Cuenta n={count} seleccionado={selected} atencion={atencion} />}
      </Animated.View>
    </BotonAnimado>
  )
}

// Pestañas en cápsula con una pastilla que se desliza hasta la elegida (posición y ancho medidos de
// cada una). `size`: «md» (44 por fuera) o «sm» (36); `compacto` es lo mismo que size="sm".
// `lleno`: las pestañas se reparten todo el ancho. Cada ítem: { id, label, icon?, count?, atencion? }.
// Dos formas, como en la web: de **sección** (`tipo="seccion"`, por defecto; llevan `icon` y van en su
// barra) y de **filtro** (`tipo="filtro"`; sin ícono, dentro del bloque de la lista que filtran).
// `count` pone la burbuja neutra y `atencion` la pinta verde; el nombre accesible la incluye.
export function Tabs({ items, value, onChange, compacto, size, tipo = 'seccion', lleno, accessibilityLabel }) {
  const { c } = useTema()
  const [medidas, setMedidas] = useState({})
  const animar = useAnimaciones()
  const chico = compacto || size === 'sm'
  const m = medidas[value]
  // Radio de la cápsula = alto / 2, medido: nunca un 999 en una vista con borde (en Android se dibuja mal).
  const [altoCapsula, setAltoCapsula] = useState(0)
  const radioCapsula = (altoCapsula || (chico ? control.altoSm : control.alto)) / 2
  // Bordes izquierdo y derecho de la pastilla, animados en el hilo nativo (no se traban mientras se
  // dibuja la pantalla). Son dos tapas redondas y un centro que se estira entre ellas, como la barra
  // de pestañas, porque el ancho no se puede animar en el hilo nativo.
  const [izq] = useState(() => new Animated.Value(0))
  const [der] = useState(() => new Animated.Value(0))
  const colocada = useRef(false)
  // La pastilla no se dibuja hasta que `izq`/`der` ya valen la posición medida: antes arrancan en 0 y las
  // tapas y el centro (escala mínima) se veían un cuadro como media cápsula y una raya junto al borde.
  const [lista, setLista] = useState(false)
  useEffect(() => {
    if (!m) return
    // Las medidas salen del borde exterior de la cápsula; la pastilla se coloca desde el interior (tras el borde).
    const x0 = m.x - control.borde
    if (!colocada.current || !animar) {
      izq.setValue(x0)
      der.setValue(x0 + m.w)
      colocada.current = true
      setLista(true)
      return
    }
    const ir = (v, a) => Animated.timing(v, { toValue: a, duration: MOV.base, easing: MOV.curva, useNativeDriver: true })
    Animated.parallel([ir(izq, x0), ir(der, x0 + m.w)]).start()
  }, [m, animar, izq, der])
  const pintar = lista && !!m
  const alto = m?.h ?? 0
  const BASE = 100
  const escala = Animated.add(der, Animated.multiply(izq, -1)).interpolate({
    inputRange: [alto, alto + BASE],
    outputRange: [0.001, 1],
    extrapolateLeft: 'clamp',
  })
  const centro = Animated.add(Animated.multiply(Animated.add(izq, der), 0.5), -BASE / 2)
  // Con la escala mínima el centro mediría una fracción de píxel y en Android se dibuja como una raya:
  // solo es visible cuando ya tiene ancho real.
  const opacidadCentro = escala.interpolate({ inputRange: [0.001, 0.02], outputRange: [0, 1], extrapolate: 'clamp' })
  const pieza = [s.tabPieza, { top: (m?.y ?? 0) - control.borde, height: alto, backgroundColor: c.seleccion }]
  // Alto de la opción = alto del control − 2 × (relleno + borde), así la cápsula mide lo mismo que un Input.
  const altoOpcion = (chico ? control.altoSm : control.alto) - 2 * (control.relleno + control.borde)
  const slop = toqueVertical(altoOpcion)
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e) => setAltoCapsula(Math.round(e.nativeEvent.layout.height))}
      style={[s.tabs, { backgroundColor: c.controlFondo, borderColor: c.controlBorde, borderRadius: radioCapsula }]}
    >
      {pintar ? (
        <>
          <Animated.View pointerEvents="none" style={[pieza, { width: alto, borderRadius: alto / 2, transform: [{ translateX: izq }] }]} />
          <Animated.View pointerEvents="none" style={[pieza, { width: alto, borderRadius: alto / 2, transform: [{ translateX: Animated.add(der, -alto) }] }]} />
          <Animated.View pointerEvents="none" style={[pieza, { width: BASE, opacity: opacidadCentro, transform: [{ translateX: centro }, { scaleX: escala }] }]} />
        </>
      ) : null}
      {items.map((it) => {
        const activo = it.id === value
        const color = activo ? c.seleccionTexto : c.textSecondary
        const conCuenta = it.count != null
        return (
          <Pressable
            key={it.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: activo }}
            accessibilityLabel={typeof it.label === 'string' && conCuenta ? `${it.label} (${it.count})` : undefined}
            onPress={() => onChange?.(it.id)}
            // La opción mide 36 (28 la pequeña): el hitSlop solo es vertical, para no invadir la vecina.
            hitSlop={slop ? { top: slop, bottom: slop } : undefined}
            onLayout={(e) => {
              const { x: px, y: py, width, height } = e.nativeEvent.layout
              const a = medidas[it.id]
              if (a?.x === px && a?.w === width && a?.h === height && a?.y === py) return
              setMedidas((ant) => ({ ...ant, [it.id]: { x: px, y: py, w: width, h: height } }))
            }}
            style={({ pressed }) => [
              s.tab,
              { height: altoOpcion, paddingHorizontal: chico ? 12 : 16 },
              lleno && { flex: 1, paddingHorizontal: 8 },
              !pintar && activo && { backgroundColor: c.seleccion },
              pressed && { transform: [{ scale: 0.96 }] },
            ]}
          >
            {tipo === 'seccion' && it.icon ? <Icon name={it.icon} size={chico ? 14 : 16} color={color} /> : null}
            <T peso={control.peso} size={chico ? control.letraSm : control.letra} color={color}>
              {it.label}
            </T>
            {conCuenta ? <Cuenta n={it.count} seleccionado={activo} atencion={it.atencion} /> : null}
          </Pressable>
        )
      })}
    </View>
  )
}

export function Toggle({ label, value, onChange }) {
  const { c } = useTema()
  const x = useSigue(value ? 20 : 0, MOV.rapido, true)
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: !!value }}
      onPress={() => onChange?.(!value)}
      hitSlop={{ top: 8, bottom: 8 }}
      style={s.toggleFila}
    >
      <T peso={500} size={14} style={{ flex: 1 }}>
        {label}
      </T>
      <View style={[s.toggle, { backgroundColor: value ? c.accent : c.borderStrong }]}>
        <Animated.View style={[s.pulgar, { backgroundColor: value ? c.accentThumb : c.surface, transform: [{ translateX: x }] }]} />
      </View>
    </Pressable>
  )
}

export function ActivityFeed({ items = [] }) {
  const { c } = useTema()
  return (
    <View>
      {items.map((it, i) => {
        const lv = LEVEL[it.level ?? 'info']
        const [bg, fg] = tono(c, lv.tone)
        return (
          <View key={i} style={[s.feed, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
            <View style={[s.circulo, { width: 32, height: 32, backgroundColor: bg }]}>
              <Icon name={it.icon ?? lv.icon} size={16} color={fg} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T peso={600} size={14} lh={20}>
                {it.title}
              </T>
              {it.meta ? (
                <T size={12} lh={16} color={c.textMuted}>
                  {it.meta}
                </T>
              ) : null}
            </View>
            <T peso={500} size={12} lh={20} num color={c.textMuted}>
              {it.time}
            </T>
          </View>
        )
      })}
    </View>
  )
}

const s = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, borderRadius: 999 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  circulo: { alignItems: 'center', justifyContent: 'center', borderRadius: 999, flexShrink: 0 },
  fila6: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bateria: { width: 24, height: 12, borderRadius: 4, borderWidth: 1.5, padding: 1.5 },
  borne: { position: 'absolute', right: -4.5, top: 2.5, width: 2, height: 4, borderTopRightRadius: 1, borderBottomRightRadius: 1 },
  boton: { alignItems: 'center', justifyContent: 'center', borderRadius: 999, borderWidth: 1 },
  contenidoBoton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  spinner: { position: 'absolute' },
  insignia: { position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  input: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 12, borderRadius: radius.full, borderWidth: control.borde },
  campo: { flex: 1, minWidth: 0, height: '100%', fontSize: control.letra, padding: 0 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, borderRadius: 999, borderWidth: control.borde },
  cuenta: { minWidth: 20, minHeight: 20, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  // Fondo y borde en el mismo contenedor (nunca una capa de borde aparte); relleno + borde = lo mismo de antes.
  tabs: { flexDirection: 'row', gap: 2, padding: control.relleno, borderWidth: control.borde },
  tabPieza: { position: 'absolute', left: 0 },
  tab: { flexDirection: 'row', gap: 6, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  toggleFila: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 28 },
  toggle: { width: 48, height: 28, borderRadius: 14 },
  pulgar: { position: 'absolute', top: 3, left: 3, width: 22, height: 22, borderRadius: 11 },
  feed: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12 },
})
