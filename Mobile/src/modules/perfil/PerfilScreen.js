import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Pantalla } from '../../components/Pantalla'
import { Button, Icon, IconCircle, Skeleton, T, Tabs, Toggle } from '../../components/ui'
import { usePreferencias } from '../../context/PreferenciasContext'
import { useSesion } from '../../context/SesionContext'
import { useTema } from '../../context/TemaContext'
import { useDatos } from '../../hooks/useDatos'
import { useOperador } from '../../hooks/useOperador'
import { cargarPerfilExtra } from '../../services/consultas'
import { activarPush } from '../../services/notificaciones'
import { puedeVerReportes } from '../../services/reportes'
import { nombreCompleto, ROL } from '../../utils/convertir'
import { resumenDispositivosAsignados } from '../../utils/encargados.mjs'
import { CLAVES_DATOS } from '../../utils/claveDatos.mjs'
import { marca } from '../../theme'
import app from '../../../app.json'
import { FotoPerfil } from './FotoPerfil'

// Fila que abre otra pantalla (reportes, sesiones, contraseña).
function Enlace({ icono, titulo, texto, borde, onPress }) {
  const { c } = useTema()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [s.enlace, borde && { borderTopWidth: 1, borderTopColor: c.border }, pressed && { backgroundColor: c.surfaceMuted }]}
    >
      <IconCircle name={icono} size="sm" />
      <View style={{ flex: 1 }}>
        <T peso={600} size={14}>
          {titulo}
        </T>
        <T size={12} color={c.textMuted}>
          {texto}
        </T>
      </View>
      <Icon name="chevron-right" size={18} color={c.textMuted} />
    </Pressable>
  )
}

// Correo de la cuenta: se mide el texto real; si no cabe en el ancho disponible se parte
// antes de la @ (nunca en el guion) y se conserva completo para los lectores de pantalla.
function CorreoPerfil({ correo }) {
  const { c } = useTema()
  const [ancho, setAncho] = useState(0)
  const [texto, setTexto] = useState(0)
  const [local, dominio = ''] = correo.split('@')
  const enDos = ancho > 0 && texto > ancho + 1
  return (
    <View
      accessible
      accessibilityLabel={correo}
      onLayout={(e) => setAncho(e.nativeEvent.layout.width)}
      style={{ flex: 1, alignItems: 'flex-end' }}
    >
      {enDos ? (
        <>
          <T peso={600} size={13} lh={18} style={{ textAlign: 'right' }}>
            {local}
          </T>
          <T peso={600} size={13} lh={18} color={c.textMuted} style={{ textAlign: 'right' }}>
            {`@${dominio}`}
          </T>
        </>
      ) : (
        <T peso={600} size={13} lh={18} style={{ textAlign: 'right' }}>
          {correo}
        </T>
      )}
      <View
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        aria-hidden
        style={{ position: 'absolute', left: 0, top: 0, width: 2000, opacity: 0 }}
      >
        <T
          peso={600}
          size={13}
          lh={18}
          numberOfLines={1}
          style={{ alignSelf: 'flex-start' }}
          onLayout={(e) => setTexto(e.nativeEvent.layout.width)}
        >
          {correo}
        </T>
      </View>
    </View>
  )
}

// Mi perfil: datos de la cuenta, preferencias del teléfono (tema incluido), seguridad (sesiones
// abiertas y contraseña) y cierre de sesión.
export function PerfilScreen({ navigation }) {
  const { c, setTema, tema } = useTema()
  const { usuario, logout } = useSesion()
  const { estado: estadoOp, datos: op } = useOperador()
  const { prefs, cambiar } = usePreferencias()
  const [saliendo, setSaliendo] = useState(false)
  // Datos de la cuenta según el rol. `usuario.area` es el área de la cuenta (la del supervisor es
  // la que tiene a cargo); el dispositivo a la vista puede ser de otra área.
  // /usuarios/ no filtra por ?rol ni ?area: al supervisor le devuelve los operadores de su área y al
  // administrador toda la organización; a operador y analista les responde 403, así que solo se
  // pide para el supervisor (y se filtra aquí por rol y área).
  const extra = useDatos(() => cargarPerfilExtra(usuario), [usuario.num], { clave: CLAVES_DATOS.perfilExtra })
  const [org, areaPropia, gente = []] = extra.datos ?? []
  const cargandoExtra = !extra.datos && extra.estado === 'cargando'
  const cargandoOp = estadoOp === 'cargando' && !op
  const delArea = (rol) => gente.filter((x) => x.rol === rol && x.area === usuario.area && x.num !== usuario.num && (x.estado_usuario ?? 'ACT') === 'ACT')
  const area = areaPropia?.nombre ?? (usuario.area && op?.area?.num === usuario.area ? op.area.nombre : null) ?? (usuario.rol === 'ADMIN' ? 'Toda la organización' : '—')
  const d = op?.dispositivo
  const misDispositivos = usuario.rol === 'OPER' ? op?.dispositivos ?? [] : []
  const resumenMios =
    misDispositivos.length === 1
      ? `${misDispositivos[0].nombre} · ${misDispositivos[0].codigo_mqtt}`
      : resumenDispositivosAsignados(misDispositivos)
  const operadores = usuario.rol === 'SUPER' ? delArea('OPER') : []
  const filas = [
    { k: 'Correo', v: usuario.correo },
    { k: usuario.rol === 'SUPER' ? 'Área a cargo' : 'Área', v: area },
    // El operador puede tener varios dispositivos a cargo: «primero +N»; las demás cuentas, el que tienen a la vista.
    usuario.rol === 'OPER'
      ? { k: misDispositivos.length > 1 ? 'Dispositivos' : 'Dispositivo', v: resumenMios || '—' }
      : { k: 'A la vista', v: d ? `${d.nombre} · ${d.codigo_mqtt}` : '—' },
    usuario.rol === 'SUPER' && extra.datos && {
      k: 'Operadores',
      v: operadores.length ? `${operadores.length} en tu área` : 'Sin operadores en tu área',
    },
  ].filter(Boolean)
  const nombre = nombreCompleto(usuario)

  const zona = (
    <View style={s.centro}>
      <FotoPerfil usuario={usuario} nombre={nombre} tema={tema} />
      <T peso={700} size={28} lh={34} style={{ marginTop: 8, letterSpacing: -0.8 }}>
        {nombre}
      </T>
      {usuario.organizacion ? (
        cargandoExtra && !org ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <T size={13} color="#B4BAB6">{`${ROL[usuario.rol]} ·`}</T>
            <Skeleton width={104} height={18} />
          </View>
        ) : (
          <T size={13} color="#B4BAB6">
            {`${ROL[usuario.rol]} · ${org?.nombre ?? '…'}`}
          </T>
        )
      ) : (
        <T size={13} color="#B4BAB6">{ROL[usuario.rol]}</T>
      )}
      {area !== '—' && (
        <View style={s.area}>
          <T peso={700} size={12} color={marca.tinta}>
            {area}
          </T>
        </View>
      )}
    </View>
  )

  const enlaces = [
    { icono: 'smartphone', titulo: 'Sesiones abiertas', texto: 'Dónde está abierta tu cuenta', ir: 'Sesiones' },
    { icono: 'key-round', titulo: 'Cambiar contraseña', texto: 'Cierra tus otras sesiones', ir: 'Contrasena' },
  ]

  return (
    <Pantalla zona={zona} deco="perfil">
      <View style={s.seccion}>
        <T mayus color={c.textMuted}>
          Cuenta
        </T>
        <View style={[s.tarjeta, { backgroundColor: c.surface }]}>
          {filas.map((f, i) => (
            <View key={f.k} style={[s.dato, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
              <T size={13} color={c.textMuted} style={{ width: 96 }}>
                {f.k}
              </T>
              {f.k === 'Correo' ? (
                <CorreoPerfil correo={usuario.correo} />
              ) : (cargandoExtra || (cargandoOp && (f.k === 'Dispositivo' || f.k === 'Dispositivos' || f.k === 'A la vista'))) && f.v === '—' ? (
                // Mientras llegan el área y el dispositivo: línea con la forma del dato, no un guion.
                <View style={{ flex: 1, alignItems: 'flex-end' }}>
                  <Skeleton width={110} height={18} />
                </View>
              ) : (
                <T peso={600} size={13} lh={18} style={{ flex: 1, textAlign: 'right' }} color={f.verde ? c.success : undefined}>
                  {f.v}
                </T>
              )}
            </View>
          ))}
        </View>
      </View>
      <View style={s.seccion}>
        <T mayus color={c.textMuted}>
          Preferencias
        </T>
        <View style={[s.tarjeta, s.relleno, { backgroundColor: c.surface }]}>
          {/* Quita los movimientos de pantallas, pestañas y menús. Las preferencias se guardan en el teléfono. */}
          <Toggle label="Reducir animaciones" value={prefs.reducirAnimaciones} onChange={(v) => cambiar({ reducirAnimaciones: v })} />
          <Toggle
            label="Notificaciones push"
            value={prefs.push}
            onChange={(v) => {
              cambiar({ push: v })
              activarPush(v)
            }}
          />
          <Toggle label="Sonido en alertas críticas" value={prefs.sonido} onChange={(v) => cambiar({ sonido: v })} />
          <View style={s.entre}>
            <T peso={600} size={14}>
              Tema
            </T>
            <Tabs
              items={[
                { id: 'light', label: 'Claro' },
                { id: 'dark', label: 'Oscuro' },
                { id: 'sistema', label: 'Sistema' },
              ]}
              value={prefs.tema ?? 'sistema'}
              onChange={(id) => (id === 'sistema' ? cambiar({ tema: null }) : setTema(id))}
              compacto
              tipo="filtro"
              accessibilityLabel="Tema"
            />
          </View>
        </View>
      </View>
      {puedeVerReportes(usuario) && (
        <View style={s.seccion}>
          <T mayus color={c.textMuted}>
            Análisis
          </T>
          <View style={[s.tarjeta, { backgroundColor: c.surface }]}>
            <Enlace icono="file-text" titulo="Reportes" texto="Consulta y descarga los reportes en PDF" onPress={() => navigation.navigate('Reportes')} />
          </View>
        </View>
      )}
      <View style={s.seccion}>
        <T mayus color={c.textMuted}>
          Seguridad
        </T>
        <View style={[s.tarjeta, { backgroundColor: c.surface }]}>
          {enlaces.map((x, i) => (
            <Enlace key={x.ir} {...x} borde={i > 0} onPress={() => navigation.navigate(x.ir)} />
          ))}
        </View>
      </View>
      <Button
        variant="danger"
        size="lg"
        icon="log-out"
        block
        disabled={saliendo}
        onPress={() => {
          setSaliendo(true)
          logout().catch(() => {})
        }}
      >
        Cerrar sesión
      </Button>
      <T size={12} color={c.textMuted} style={{ textAlign: 'center' }}>
        {`Versión ${app.expo.version} (build ${app.expo.android?.versionCode ?? '—'})`}
      </T>
    </Pantalla>
  )
}

const s = StyleSheet.create({
  centro: { alignItems: 'center', gap: 8, paddingTop: 8, paddingBottom: 6 },
  area: { marginTop: 4, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: marca.verde },
  seccion: { gap: 8 },
  dato: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 16 },
  tarjeta: { borderRadius: 22, overflow: 'hidden' },
  relleno: { gap: 16, padding: 16 },
  enlace: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  entre: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
})
