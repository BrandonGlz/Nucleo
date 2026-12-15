import { useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSesion } from '../../context/SesionContext'
import { useTema } from '../../context/TemaContext'
import { Alerta } from '../../components/Alerta'
import { Aparece, Avatar, Button, Input, T } from '../../components/ui'
import * as auth from '../../services/auth'
import { cuentasDemo, PASSWORD_DEMO } from '../../services/auth'
import { USAR_MOCKS } from '../../services/config'
import { nombreCompleto, ROL } from '../../utils/convertir'
import { MarcoAcceso } from './MarcoAcceso'

const ORDEN_ROL = ['ADMINPLAT', 'ADMIN', 'SUPER', 'ANALISTA', 'OPER']

// En modo simulado: una fila por cuenta para entrar con un toque y revisar cada rol.
function CuentasDemo({ entrar, enviando }) {
  const { c } = useTema()
  const cuentas = cuentasDemo().sort((a, b) => ORDEN_ROL.indexOf(a.rol) - ORDEN_ROL.indexOf(b.rol))
  if (!cuentas.length) return null
  return (
    <View style={{ gap: 8, paddingTop: 16, borderTopWidth: 1, borderTopColor: c.border }}>
      <T mayus color={c.textMuted}>
        Cuentas de prueba · {USAR_MOCKS ? 'cualquier contraseña' : `contraseña ${PASSWORD_DEMO}`}
      </T>
      {cuentas.map((u) => (
        <Pressable
          key={u.num}
          disabled={enviando}
          onPress={() => entrar(u.correo)}
          style={({ pressed }) => [s.cuenta, { borderColor: c.border, backgroundColor: pressed ? c.surfaceMuted : c.surface }]}
        >
          <Avatar name={nombreCompleto(u)} size={32} />
          <View style={{ flex: 1 }}>
            <T peso={700} size={14}>
              {nombreCompleto(u)}
            </T>
            <T size={12} color={c.textMuted}>
              {`${ROL[u.rol]}${u.rol === 'OPER' ? (u.acceso_agente ? ' · con Nico AI' : ' · sin Nico AI') : ''}${u.estado_usuario !== 'ACT' ? ' · inactiva' : ''}`}
            </T>
          </View>
        </Pressable>
      ))}
    </View>
  )
}

const MENSAJES = {
  400: 'Correo o contraseña incorrectos.',
  401: 'Correo o contraseña incorrectos.',
  403: 'Tu cuenta está inactiva. Pide al administrador que la active.',
}

// Inicio de sesión a pantalla completa: zona superior con el logo y Nico, y hoja con el formulario.
export function AccesoScreen({ navigation }) {
  const { c } = useTema()
  const { login } = useSesion()
  const [correo, setCorreo] = useState('')
  const [password, setPassword] = useState('')
  const [errores, setErrores] = useState({})
  const [enviando, setEnviando] = useState(false)
  const [errorApi, setErrorApi] = useState(null)
  // Segundo paso (verificación en dos pasos) y recuperación de contraseña.
  const [pideCodigo, setPideCodigo] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [recuperando, setRecuperando] = useState(false)
  const [aviso, setAviso] = useState(null)
  // Con el teclado abierto el marco recorre la hoja hasta los campos.
  const camposY = useRef(0)

  const entrar = async (demo) => {
    const co = demo ?? correo.trim()
    const pw = demo ? PASSWORD_DEMO : password
    const e = {}
    if (!/^\S+@\S+\.\S+$/.test(co)) e.correo = 'Escribe un correo válido.'
    if (!pw) e.password = 'Escribe tu contraseña.'
    setErrores(e)
    setErrorApi(null)
    if (Object.keys(e).length) return
    if (demo) {
      setCorreo(demo)
      setPassword(pw)
    }
    if (pideCodigo && !codigo.trim()) {
      setErrores({ codigo: 'Escribe el código de 6 dígitos de tu app.' })
      return
    }
    setEnviando(true)
    try {
      await login(co, pw, pideCodigo ? codigo.trim() : undefined)
    } catch (err) {
      if (err.segundoFactorPendiente) {
        setErrorApi('Tu rol exige la verificación en dos pasos. Configúrala en la web, en Mi perfil, y vuelve a entrar.')
      } else if (err.status === 401 && err.datos?.requiere_codigo) {
        if (pideCodigo) setErrores({ codigo: 'El código no es válido. Usa el más reciente de tu app.' })
        setPideCodigo(true)
      } else if (err.status === 429) {
        setErrorApi('Demasiados intentos. Espera un minuto e inténtalo de nuevo.')
      } else {
        // La API explica el caso (credenciales o cuenta no activa); no se recorta.
        setErrorApi(
          err.datos?.detail ||
            MENSAJES[err.status] ||
            'No se pudo conectar con Núcleo. Revisa tu conexión e inténtalo de nuevo.',
        )
      }
      setEnviando(false)
    }
  }
  const pedirEnlace = async () => {
    const co = correo.trim()
    if (!/^\S+@\S+\.\S+$/.test(co)) {
      setErrores({ correo: 'Escribe el correo de tu cuenta.' })
      return
    }
    setErrores({})
    setErrorApi(null)
    setEnviando(true)
    try {
      await auth.recuperar(co)
      setRecuperando(false)
      setAviso(`Si ${co} tiene una cuenta activa, te llegará un enlace para elegir una contraseña nueva. Vale una sola vez y caduca en una hora.`)
    } catch (err) {
      setErrorApi(err.status === 429 ? 'Ya pediste varios enlaces. Espera una hora.' : 'No se pudo conectar con Núcleo.')
    }
    setEnviando(false)
  }

  return (
    <MarcoAcceso camposY={camposY}>
      {/* Cada paso (entrar, código, recuperar) estrena su encabezado con la entrada suave de siempre. */}
      <Aparece key={pideCodigo ? 'codigo' : recuperando ? 'recuperar' : 'entrar'} style={{ gap: 8 }}>
        <T peso={700} size={30} lh={36} style={{ letterSpacing: -0.75 }}>
          {pideCodigo ? 'Verificación en dos pasos' : recuperando ? 'Recupera tu contraseña' : 'Inicia sesión'}
        </T>
        <T size={15} lh={24} color={c.textSecondary}>
          {pideCodigo
            ? 'Escribe el código de 6 dígitos de tu app de autenticación, o uno de recuperación.'
            : recuperando
              ? 'Te mandaremos un enlace al correo para elegir una contraseña nueva.'
              : 'Entra con la cuenta que te dio el administrador de tu organización.'}
        </T>
      </Aparece>
      {errorApi && (
        <Aparece key={errorApi}>
          <Alerta tono="danger" titulo={errorApi} />
        </Aparece>
      )}
      {aviso && (
        <Aparece>
          <Alerta tono="success" titulo="Revisa tu correo" texto={aviso} />
        </Aparece>
      )}
      {pideCodigo && (
        <Aparece style={{ gap: 12 }}>
          <Input
            label="Código"
            icon="lock"
            value={codigo}
            onChangeText={setCodigo}
            placeholder="123456"
            keyboardType="number-pad"
            autoComplete="one-time-code"
            autoFocus
            onSubmitEditing={() => entrar()}
            error={errores.codigo}
          />
          <Pressable
            style={({ pressed }) => pressed && { opacity: 0.6 }}
            onPress={() => {
              setPideCodigo(false)
              setCodigo('')
              setErrores({})
            }}
          >
            <T peso={600} size={14}>
              Usar otra cuenta
            </T>
          </Pressable>
        </Aparece>
      )}
      {recuperando && (
        <Aparece style={{ gap: 16 }}>
          <Input
            label="Correo"
            icon="mail"
            value={correo}
            onChangeText={setCorreo}
            placeholder="nombre@empresa.mx"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            error={errores.correo}
          />
          <Button size="lg" icon="send" block loading={enviando} onPress={pedirEnlace}>
            Enviar enlace
          </Button>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }} onPress={() => setRecuperando(false)}>
            <T peso={600} size={14}>
              Volver a iniciar sesión
            </T>
          </Pressable>
        </Aparece>
      )}
      <View
        style={{ gap: 16, display: pideCodigo || recuperando ? 'none' : 'flex' }}
        onLayout={(e) => (camposY.current = e.nativeEvent.layout.y)}
      >
        <Input
          label="Correo"
          icon="mail"
          value={correo}
          onChangeText={setCorreo}
          placeholder="nombre@empresa.mx"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          error={errores.correo}
        />
        <Input
          label="Contraseña"
          icon="lock"
          value={password}
          onChangeText={setPassword}
          placeholder="Tu contraseña"
          secureTextEntry
          autoComplete="password"
          onSubmitEditing={() => entrar()}
          error={errores.password}
        />
        <Pressable
          style={({ pressed }) => [{ alignSelf: 'flex-end', paddingVertical: 12 }, pressed && { opacity: 0.6 }]}
          onPress={() => {
            setErrorApi(null)
            setAviso(null)
            setRecuperando(true)
          }}
        >
          <T peso={600} size={14}>
            ¿Olvidaste tu contraseña?
          </T>
        </Pressable>
      </View>
      {!recuperando && (
        <Button size="lg" icon="log-in" block loading={enviando} onPress={() => entrar()}>
          {pideCodigo ? 'Verificar y entrar' : 'Iniciar sesión'}
        </Button>
      )}
      {!pideCodigo && (
        <Pressable accessibilityRole="link" hitSlop={8} style={({ pressed }) => [{ paddingVertical: 11 }, pressed && { opacity: 0.6 }]} onPress={() => navigation.navigate('SolicitarAcceso')}>
          <T size={14} lh={22} color={c.textMuted}>
            ¿Necesitas acceso?{' '}
            <T peso={600} size={14} lh={22}>
              Solicita una cuenta
            </T>
          </T>
        </Pressable>
      )}
      <CuentasDemo entrar={entrar} enviando={enviando} />
    </MarcoAcceso>
  )
}

const s = StyleSheet.create({
  cuenta: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1 },
})
