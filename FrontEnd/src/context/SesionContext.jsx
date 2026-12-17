import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import * as auth from '../services/auth'
import * as organizacionesApi from '../services/organizaciones'
import { pagina } from '../utils/convertir'
import { EVENTO_SEGUNDO_FACTOR, EVENTO_SESION_CADUCADA } from '../services/api/client'
import { limpiarCacheDatos } from '../hooks/useDatos'
import { USAR_MOCKS } from '../services/config'

const SesionContext = createContext(null)
const CLAVE_USUARIO = 'nucleo.usuario'
const CLAVE_TEMA = 'nucleo.tema'
// El rol exige la verificación en dos pasos y la cuenta aún no la tiene: solo se puede ir al perfil.
const CLAVE_2FA = 'nucleo.segundo_factor_pendiente'

const leer = (clave) => {
  try {
    return JSON.parse(localStorage.getItem(clave))
  } catch {
    return null
  }
}
const escribir = (clave, valor) => {
  try {
    if (valor == null) localStorage.removeItem(clave)
    else localStorage.setItem(clave, JSON.stringify(valor))
  } catch {
    // Sin almacenamiento se pierde al recargar.
  }
}

// Sesión (token y usuario) y tema: light, dark o system (sigue al sistema).
export function SesionProvider({ children }) {
  // El usuario guardado solo sirve para pintar al instante; la sesión real es la cookie HttpOnly
  // y se confirma con /auth/yo/ al abrir la web.
  const [usuario, setUsuario] = useState(() => leer(CLAVE_USUARIO))
  const [tema, setTemaEstado] = useState(() => leer(CLAVE_TEMA) || 'system')
  const [segundoFactorPendiente, setPendiente] = useState(() => Boolean(leer(CLAVE_USUARIO) && leer(CLAVE_2FA)))
  const marcarSegundoFactor = useCallback((pendiente) => {
    setPendiente(pendiente)
    escribir(CLAVE_2FA, pendiente || null)
  }, [])
  useEffect(() => {
    const alAviso = () => marcarSegundoFactor(true)
    window.addEventListener(EVENTO_SEGUNDO_FACTOR, alAviso)
    return () => window.removeEventListener(EVENTO_SEGUNDO_FACTOR, alAviso)
  }, [marcarSegundoFactor])
  const [oscuroSistema, setOscuroSistema] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  )

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return undefined
    const cambio = (e) => setOscuroSistema(e.matches)
    mq.addEventListener('change', cambio)
    return () => mq.removeEventListener('change', cambio)
  }, [])

  // Nombre de la organización del usuario, para los encabezados.
  // Se recuerda en esta pestaña (sessionStorage) para que, al recargar, el encabezado no espere a la
  // consulta y no salte cuando llega.
  const claveOrg = (num) => `nucleo.organizacion.${num}`
  const leerOrg = (num) => {
    try {
      return (num && sessionStorage.getItem(claveOrg(num))) || ''
    } catch {
      return ''
    }
  }
  const [organizacionLeida, setOrganizacion] = useState('')
  const organizacion = organizacionLeida || leerOrg(usuario?.organizacion)
  useEffect(() => {
    if (!usuario?.organizacion) return undefined
    let vivo = true
    organizacionesApi
      .propia()
      .then((r) => {
        const nombre = pagina(r).find((o) => o.num === usuario.organizacion)?.nombre ?? ''
        if (!vivo) return
        setOrganizacion(nombre)
        try {
          sessionStorage.setItem(claveOrg(usuario.organizacion), nombre)
        } catch {
          // sin almacenamiento: solo se pierde el atajo
        }
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [usuario?.organizacion])

  const temaAplicado = tema === 'system' ? (oscuroSistema ? 'dark' : 'light') : tema
  useEffect(() => {
    document.documentElement.dataset.theme = temaAplicado
  }, [temaAplicado])

  const setTema = useCallback((t) => {
    setTemaEstado(t)
    escribir(CLAVE_TEMA, t)
  }, [])

  // `codigo`: segundo paso. Si falta, la API responde 401 con datos.requiere_codigo.
  const login = useCallback(
    async (correo, password, codigo) => {
      const { usuario: u, configurar_segundo_factor } = await auth.login(correo, password, codigo)
      // Otra cuenta (o la misma después de mucho tiempo) no debe ver lo que quedó guardado.
      limpiarCacheDatos()
      escribir(CLAVE_USUARIO, u)
      marcarSegundoFactor(Boolean(configurar_segundo_factor))
      setUsuario(u)
      return u
    },
    [marcarSegundoFactor],
  )

  const logout = useCallback(async () => {
    try {
      await auth.logout()
    } catch {
      // Aunque la API falle, la sesión local se cierra.
    }
    limpiarCacheDatos()
    escribir(CLAVE_USUARIO, null)
    marcarSegundoFactor(false)
    setUsuario(null)
  }, [marcarSegundoFactor])

  // Sesión caducada o cerrada en otro lado (401 de la API o cierre 4401 del canal en vivo):
  // se olvida el usuario local y lo que tenía cargado.
  const olvidar = useCallback(() => {
    limpiarCacheDatos()
    escribir(CLAVE_USUARIO, null)
    marcarSegundoFactor(false)
    setUsuario(null)
  }, [marcarSegundoFactor])
  useEffect(() => {
    window.addEventListener(EVENTO_SESION_CADUCADA, olvidar)
    return () => window.removeEventListener(EVENTO_SESION_CADUCADA, olvidar)
  }, [olvidar])
  // Al abrir la web se confirma que la cookie sigue vigente (y se refrescan los datos del usuario).
  useEffect(() => {
    if (USAR_MOCKS || !leer(CLAVE_USUARIO)) return
    auth
      .yo()
      .then((u) => {
        if (u?.num !== leer(CLAVE_USUARIO)?.num) limpiarCacheDatos()
        escribir(CLAVE_USUARIO, u)
        setUsuario(u)
      })
      .catch(() => {}) // un 401 ya lanza EVENTO_SESION_CADUCADA
  }, [])

  // Datos nuevos del propio usuario (p. ej. tras cambiar la foto de perfil): se ven al instante.
  const actualizarUsuario = useCallback((u) => {
    if (!u) return
    escribir(CLAVE_USUARIO, u)
    setUsuario(u)
  }, [])

  const valor = useMemo(
    () => ({
      usuario,
      actualizarUsuario,
      rol: usuario?.rol,
      organizacion,
      login,
      logout,
      cerrarLocal: olvidar,
      tema,
      temaAplicado,
      setTema,
      segundoFactorPendiente,
      marcarSegundoFactor,
    }),
    [usuario, actualizarUsuario, organizacion, login, logout, olvidar, tema, temaAplicado, setTema, segundoFactorPendiente, marcarSegundoFactor],
  )
  return <SesionContext.Provider value={valor}>{children}</SesionContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useSesion = () => useContext(SesionContext)
