import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Platform } from 'react-native'
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio'
import { File, Paths } from 'expo-file-system'
import * as Speech from 'expo-speech'
import { fetch as fetchExpo } from 'expo/fetch'
import { NICO_VOZ } from '../../api'
import { API_BASE_URL } from '../../services/api/client'
import { USAR_MOCKS, leerToken } from '../../services/config'
import { esMantenimiento, iniciarMantenimiento } from '../../utils/mantenimiento.mjs'

// Nico lee su respuesta en voz alta con su propia voz: masculina, amigable y la misma que en la web,
// generada en el servidor (Supertonic). El texto se divide en fragmentos y se reproduce uno mientras
// se descarga el siguiente, así la lectura sale continua. Cada fragmento se guarda en un archivo
// temporal (la petición es POST con el token de la sesión) y se borra al terminar. Si el servidor no
// responde, se usa la voz del teléfono (expo-speech), de preferencia masculina y en español.
//
// Para que no haya cortes entre fragmentos, cada uno se carga en su propio reproductor mientras suena
// el anterior y el siguiente arranca 80 ms antes de que termine (los márgenes del servidor son de
// 30 ms al inicio y 50 ms al final: el traslape cae justo en el silencio). El primero se pide solo,
// en cuanto llega la respuesta, y los demás se van pidiendo dos por delante.

// Quita markdown, enlaces y símbolos que no deben leerse, y deja pausas naturales. Las unidades y
// las cifras NO se convierten aquí: el servidor las normaliza con singular y plural («1 °C» → «un
// grado»); hacerlo antes producía «un grados».
export function limpiarParaVoz(texto = '') {
  return texto
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+•]\s+/gm, '')
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, ' ')
    .replace(/^\s*\|(.*)\|\s*$/gm, '$1')
    .replace(/\s*\|\s*/g, ', ')
    .replace(/(\*\*|__|~~)(.*?)\1/g, '$2')
    .replace(/[*_~#>]/g, '')
    .replace(/[\p{Extended_Pictographic}️]/gu, '')
    .replace(/(\d)\s*[–—]\s*(\d)/g, '$1 a $2')
    .replace(/\s*[·—–]\s*/g, ', ')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/,(\s*,)+/g, ',')
    .replace(/([.,;:!?])\s*[.,]/g, '$1')
    .trim()
}

const PRIMERO_MIN = 20
// El primer fragmento es corto para que Nico empiece a hablar pronto; si la primera frase pasa de
// este largo se corta en una coma (frase completa no: entonación de final).
const PRIMERO_MAX = 120
const TOPE = 300
const TRASLAPE_S = 0.08
const ESPERA_CARGA_MS = 8000

// Parte una frase demasiado larga en sus comas, en trozos de hasta `tope` caracteres.
function partirEnComas(frase, tope) {
  const salida = []
  for (const p of frase.split(/(?<=,)\s+/)) {
    const ultimo = salida.at(-1)
    if (ultimo !== undefined && ultimo.length + p.length < tope) salida[salida.length - 1] = `${ultimo} ${p}`
    else salida.push(p.length > 580 ? p.slice(0, 580) : p)
  }
  return salida
}

// Fragmentos para leer, siempre de frases completas: cada fragmento se genera aparte y, si se
// cortara a media frase, la voz lo leería como si terminara ahí (entonación de final). El primero
// es la primera frase, para que Nico empiece a hablar pronto (solo si pasa de PRIMERO_MAX se corta
// en una coma). Los demás juntan frases enteras hasta ~3 veces el anterior y 300 caracteres: se
// generan mientras suena el anterior, así no hay esperas entre ellos.
function fragmentos(texto) {
  const frases = texto
    .split(/(?<=[.!?;:])\s+/)
    .map((f) => f.trim())
    .filter(Boolean)
  const salida = []
  for (const f of frases) {
    const ultimo = salida.at(-1)
    if (ultimo === undefined) {
      salida.push(...(f.length > PRIMERO_MAX ? partirEnComas(f, PRIMERO_MAX) : [f]))
      continue
    }
    const tope = salida.length === 1 ? PRIMERO_MAX : Math.min(TOPE, Math.max(120, 3 * (salida.at(-2)?.length ?? 0)))
    const juntar = salida.length > 1 || ultimo.length < PRIMERO_MIN
    if (juntar && ultimo.length + f.length < tope) salida[salida.length - 1] = `${ultimo} ${f}`
    else salida.push(...(f.length > TOPE ? partirEnComas(f, TOPE) : [f]))
  }
  return salida
}

// Precalienta la voz: el servidor carga el modelo en segundo plano (GET, sin audio) para que la
// primera lectura no espere esa carga. Se pide como mucho cada 4 minutos: el servidor libera el
// modelo tras 10 sin uso y cada lectura reinicia esa cuenta.
let ultimoUso = 0
export function precalentarVoz() {
  if (USAR_MOCKS || Date.now() - ultimoUso < 240000) return
  ultimoUso = Date.now()
  const token = leerToken()
  fetchExpo(`${API_BASE_URL}${NICO_VOZ}`, { headers: token ? { Authorization: `Token ${token}` } : {} }).catch(() => {
    ultimoUso = 0
  })
}

// Pide al servidor el audio de un fragmento y lo deja en un archivo temporal.
let consecutivo = 0
async function pedirAudio(texto, senal) {
  ultimoUso = Date.now()
  const token = leerToken()
  const r = await fetchExpo(`${API_BASE_URL}${NICO_VOZ}`, {
    method: 'POST',
    headers: { ...(token ? { Authorization: `Token ${token}` } : {}), 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ texto }),
    signal: senal,
  })
  if (esMantenimiento(r)) iniciarMantenimiento()
  if (!r.ok) throw new Error(`voz ${r.status}`)
  const datos = await r.arrayBuffer()
  if (!datos.byteLength) throw new Error('voz vacía')
  // En Expo web no hay sistema de archivos: un Blob sirve igual y se libera al borrarlo.
  if (Platform.OS === 'web') {
    const uri = URL.createObjectURL(new Blob([datos], { type: 'audio/mpeg' }))
    return { uri, web: true, exists: true, delete: () => URL.revokeObjectURL(uri) }
  }
  const archivo = new File(Paths.cache, `nico-voz-${Date.now()}-${++consecutivo}.mp3`)
  archivo.write(new Uint8Array(datos))
  return archivo
}

function borrar(archivo) {
  try {
    if (archivo?.web) URL.revokeObjectURL(archivo.uri)
    else if (archivo?.exists) archivo.delete()
  } catch {
    // Es temporal: si no se puede borrar, el sistema limpia la caché.
  }
}

// Carga el archivo en su reproductor sin reproducirlo; así el cambio de fragmento no espera la carga.
function cargar(reproductor, archivo) {
  return new Promise((resolver) => {
    let listo = false
    let revision = null
    const terminar = (ok) => {
      if (listo) return
      listo = true
      clearTimeout(espera)
      clearInterval(revision)
      sub.remove()
      resolver(ok)
    }
    const sub = reproductor.addListener('playbackStatusUpdate', (st) => {
      if (st.isLoaded) terminar(true)
      else if (st.error) terminar(false)
    })
    const espera = setTimeout(() => terminar(false), ESPERA_CARGA_MS)
    try {
      reproductor.replace({ uri: archivo.uri })
    } catch {
      terminar(false)
      return
    }
    // En algunos equipos el aviso de «cargado» tarda; se revisa también la propiedad.
    revision = setInterval(() => {
      if (reproductor.isLoaded) terminar(true)
    }, 50)
  })
}

// --- Respaldo: voz del teléfono ------------------------------------------------------------------
const MASCULINAS = /jorge|juan|diego|carlos|pablo|raul|raúl|gerardo|alvaro|álvaro|tomas|tomás|enrique|andres|andrés|male|hombre|esd/i
const FEMENINAS = /paulina|sabina|dalia|monica|mónica|paloma|marisol|helena|laura|elena|lucia|lucía|female|mujer|esc|esf/i
const PREFERIDAS = ['es-mx', 'es-us', 'es-419']

// La voz del teléfono no pasa por el normalizador del servidor: aquí sí se cambian las unidades.
function paraTelefono(texto) {
  return texto
    .replace(/°\s?C\b/gi, ' grados')
    .replace(/%\s?HR\b/gi, ' por ciento de humedad')
    .replace(/(\d)\s?%/g, '$1 por ciento')
    .replace(/\bppm\b/gi, 'partes por millón')
}

// La mejor voz en español instalada en el teléfono, de preferencia masculina.
async function elegirVoz() {
  try {
    const voces = await Speech.getAvailableVoicesAsync()
    const nombre = (v) => `${v.identifier ?? ''} ${v.name ?? ''}`
    const puntos = (v) => {
      const lang = v.language.replace('_', '-').toLowerCase()
      const i = PREFERIDAS.indexOf(lang)
      return (
        (i >= 0 ? 30 - i * 5 : 10) +
        (MASCULINAS.test(nombre(v)) ? 20 : 0) -
        (FEMENINAS.test(nombre(v)) ? 15 : 0) +
        (v.quality === 'Enhanced' ? 6 : 0) +
        (/network|red/i.test(v.identifier) ? 0 : 1)
      )
    }
    const voz = voces.filter((v) => v.language?.toLowerCase().startsWith('es')).sort((a, b) => puntos(b) - puntos(a))[0] ?? null
    return { voz, masculina: Boolean(voz && MASCULINAS.test(nombre(voz)) && !FEMENINAS.test(nombre(voz))) }
  } catch {
    return { voz: null, masculina: false }
  }
}

export function useVozNico() {
  const [hablando, setHablando] = useState(false)
  const [pausado, setPausado] = useState(false)
  const voz = useRef(undefined)
  // Cada lectura tiene su turno: los avisos de una lectura cancelada no tocan a la nueva.
  const turno = useRef(0)
  const pausadoRef = useRef(false)
  // Tres reproductores: el que suena, el que ya está cargado y el que se carga mientras suena el
  // anterior. Así el siguiente nunca espera a que se libere el reproductor del actual.
  const actual = useRef({
    reproductores: [],
    control: null,
    archivos: [],
    fin: null,
    temporizador: null,
    activo: null,
    programar: null,
  })

  const reproductor = useCallback((i) => {
    const a = actual.current
    const k = i % 3
    if (!a.reproductores[k]) a.reproductores[k] = createAudioPlayer(null, { updateInterval: 100 })
    return a.reproductores[k]
  }, [])

  const limpiar = useCallback(() => {
    const a = actual.current
    clearTimeout(a.temporizador)
    a.temporizador = null
    a.programar = null
    a.control?.abort()
    a.control = null
    a.fin?.(false)
    a.fin = null
    a.reproductores.forEach((p) => {
      try {
        p.pause()
      } catch {
        // Ya estaba detenido.
      }
    })
    a.activo = null
    a.archivos.forEach(borrar)
    a.archivos = []
    pausadoRef.current = false
    setPausado(false)
    Speech.stop().catch(() => {})
  }, [])

  useEffect(() => {
    const a = actual.current
    elegirVoz().then((v) => (voz.current = v))
    // Que se escuche aunque el iPhone esté en silencio, y que baje el volumen de otras apps.
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false, interruptionMode: 'duckOthers' }).catch(() => {})
    return () => {
      turno.current += 1
      limpiar()
      a.reproductores.forEach((p) => p.remove())
      a.reproductores = []
    }
  }, [limpiar])

  const callar = useCallback(() => {
    turno.current += 1
    limpiar()
    setHablando(false)
  }, [limpiar])

  // Al pasar a segundo plano se corta la lectura (la app no reproduce fuera de pantalla).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado !== 'active') callar()
    })
    return () => sub.remove()
  }, [callar])

  const alternarPausa = useCallback(() => {
    if (!hablando) return
    const a = actual.current
    const nuevo = !pausadoRef.current
    pausadoRef.current = nuevo
    setPausado(nuevo)
    if (nuevo) {
      clearTimeout(a.temporizador)
      a.temporizador = null
      a.reproductores.forEach((p) => {
        try {
          p.pause()
        } catch {
          // Ya estaba detenido.
        }
      })
      try {
        Speech.pause()
      } catch {
        // La voz del teléfono no admite pausa en este equipo.
      }
    } else {
      try {
        a.activo?.play()
      } catch {
        // Si el reproductor ya terminó, el ciclo sigue solo.
      }
      a.programar?.()
      try {
        Speech.resume()
      } catch {
        // Sin pausa previa.
      }
    }
  }, [hablando])

  // Respaldo: lee lo que falta con la voz del teléfono.
  const conTelefono = useCallback(async (partes, mio) => {
    if (voz.current === undefined) voz.current = await elegirVoz()
    if (mio !== turno.current) return
    const { voz: v, masculina } = voz.current
    const fin = () => mio === turno.current && setHablando(false)
    partes.forEach((f, i) => {
      const ultimo = i === partes.length - 1
      Speech.speak(paraTelefono(f), {
        language: v?.language ?? 'es-MX',
        voice: v?.identifier,
        // Sin voz masculina disponible, se baja un poco el tono para acercarse a la de Nico.
        pitch: masculina ? 1 : 0.85,
        rate: 1.02,
        onDone: ultimo ? fin : undefined,
        onStopped: fin,
        onError: fin,
      })
    })
  }, [])

  // Reproduce el fragmento que ya está cargado. Deja de esperar 80 ms antes de que termine para
  // que el siguiente arranque sin silencio (el anterior acaba su propio margen en segundo plano).
  const reproducir = useCallback(
    (i, ultimo, mio) => {
      const a = actual.current
      const p = reproductor(i)
      return new Promise((resolver) => {
        let listo = false
        let revision = null
        const terminar = (ok) => {
          if (listo) return
          listo = true
          clearTimeout(revision)
          sub.remove()
          if (a.programar === programar) {
            clearTimeout(a.temporizador)
            a.temporizador = null
            a.programar = null
          }
          if (a.fin === terminar) a.fin = null
          if (a.activo === p) a.activo = null
          resolver(turno.current === mio && ok)
        }
        // Único temporizador de la lectura (`a.temporizador`): en pausa no se arma y al reanudar
        // se vuelve a calcular desde el `currentTime` donde quedó el fragmento.
        const programar = () => {
          clearTimeout(a.temporizador)
          a.temporizador = null
          if (listo || pausadoRef.current || ultimo) return
          if (p.duration > 0) {
            const falta = Math.max(0, p.duration - p.currentTime - TRASLAPE_S)
            a.temporizador = setTimeout(() => terminar(true), falta * 1000)
          }
        }
        // La duración puede tardar un instante en aparecer; se reintenta hasta conocerla.
        const revisarDuracion = () => {
          if (listo) return
          if (p.duration > 0) programar()
          else revision = setTimeout(revisarDuracion, 50)
        }
        const sub = p.addListener('playbackStatusUpdate', (st) => {
          if (st.didJustFinish) terminar(true)
          else if (st.error) terminar(false)
        })
        a.fin = terminar
        a.programar = programar
        a.activo = p
        // En pausa no se llama a play(): al reanudar, `alternarPausa` lo arranca desde el inicio.
        if (pausadoRef.current) return
        try {
          p.play()
        } catch {
          terminar(false)
          return
        }
        revisarDuracion()
      })
    },
    [reproductor],
  )

  const hablar = useCallback(
    async (texto) => {
      const limpio = limpiarParaVoz(texto)
      const mio = ++turno.current
      limpiar()
      if (!limpio) return setHablando(false)
      const partes = fragmentos(limpio)
      setHablando(true)
      if (USAR_MOCKS) return conTelefono(partes, mio)
      const control = new AbortController()
      actual.current.control = control
      // Pide los fragmentos en orden; cada uno empieza a pedirse mientras suena el anterior.
      const pedidos = []
      const pedir = (i) => {
        if (i < partes.length && !pedidos[i]) {
          pedidos[i] = pedirAudio(partes[i], control.signal).then((archivo) => {
            if (turno.current === mio) actual.current.archivos.push(archivo)
            else borrar(archivo)
            return archivo
          })
          pedidos[i].catch(() => {})
        }
        return pedidos[i]
      }
      const cargas = []
      const cargarParte = (i) => {
        if (i >= partes.length) return Promise.resolve(null)
        if (!cargas[i]) {
          cargas[i] = pedir(i)
            .then((archivo) => cargar(reproductor(i), archivo).then((ok) => {
              if (!ok) borrar(archivo)
              return ok ? archivo : null
            }))
            .catch(() => null)
        }
        return cargas[i]
      }
      // Los dos primeros salen en paralelo: si el primero es corto, el segundo ya está cargado
      // cuando termina. Después se pide el que sigue dos lugares adelante.
      cargarParte(0)
      cargarParte(1)
      const alTelefono = (i) => {
        control.abort()
        return conTelefono(partes.slice(i), mio)
      }
      for (let i = 0; i < partes.length; i++) {
        const archivo = await cargarParte(i)
        if (turno.current !== mio) return
        if (!archivo) return alTelefono(i)
        const ultimo = i === partes.length - 1
        if (!ultimo) cargarParte(i + 2)
        const termino = await reproducir(i, ultimo, mio)
        if (turno.current !== mio) return
        // El archivo se borra un poco después: el reproductor aún puede estar terminando su margen.
        setTimeout(() => {
          borrar(archivo)
          actual.current.archivos = actual.current.archivos.filter((x) => x !== archivo)
        }, 2000)
        if (!termino) return alTelefono(i)
      }
      if (turno.current === mio) {
        setHablando(false)
        setPausado(false)
      }
    },
    [limpiar, conTelefono, reproducir, reproductor],
  )

  return { hablando, pausado, hablar, callar, alternarPausa, preparar: precalentarVoz }
}
