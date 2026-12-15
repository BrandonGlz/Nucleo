import { useCallback, useEffect, useRef, useState } from 'react'
import {
  FILTROS,
  abrirRepl,
  archivosDeApi,
  chipPorCargador,
  copiarArchivos,
  esNativo,
  esperarPuerto,
  grabarMicropython,
  leerPlaca,
  reiniciar,
  soportado,
  textoABytes,
} from '../../admin/esp/placa'

const pausa = (ms) => new Promise((r) => setTimeout(r, ms))

// Mensaje de un error de la API ({detail}, {campo: [texto]}) o de la propia placa.
export function textoDeError(e, defecto = 'No se pudo completar. Intenta de nuevo.') {
  const d = e?.datos
  if (d && typeof d === 'object') {
    const v = d.detail ?? Object.values(d)[0]
    if (v) return Array.isArray(v) ? String(v[0]) : String(v)
  }
  if (e?.status === 403) return 'Tu sesión no tiene permiso para esto.'
  if (e?.status === 404) return 'Ese dispositivo ya no existe; recarga la página.'
  if (e?.message && !e?.status) return e.message
  return defecto
}

// Toda la lógica de «Cargar firmware»: detectar la placa por Web Serial, grabar MicroPython con
// esptool-js y copiar Núcleo por el REPL. Es la de la consola de administración
// (admin/paginas/FirmwareAdmin.jsx) con el servicio y la lista de dispositivos como parámetros.
// `servicio`: services/flasheo (consola u organización) · `equipos`: los dispositivos que se pueden elegir.
export function useCargaFirmware({ servicio, equipos, inventario }) {
  const [puerto, setPuerto] = useState(null)
  const [placa, setPlaca] = useState(null)
  const [fase, setFase] = useState('esperando') // esperando · detectando · listo · trabajando · hecho
  const [error, setError] = useState(null)
  const [registro, setRegistro] = useState([])
  const [avance, setAvance] = useState(null)
  const [pide, setPide] = useState(null) // {mensaje} cuando hay que volver a elegir el puerto
  const [resultado, setResultado] = useState(null)
  const [f, setF] = useState({ modo: 'completa', dispositivo: '', ssid: '', password: '', ssid2: '', password2: '', puente: false, regenerar: false })

  const repl = useRef(null)
  const ocupado = useRef(false)
  const resolverPuerto = useRef(null)

  const log = useCallback((t) => setRegistro((r) => [...r.slice(-300), t]), [])

  const soltarRepl = useCallback(async (reiniciarPlaca = true) => {
    const r = repl.current
    repl.current = null
    if (!r) return
    if (reiniciarPlaca) await reiniciar(r)
    else await r.cerrar()
  }, [])

  const detectar = useCallback(
    async (port) => {
      if (ocupado.current) return
      ocupado.current = true
      await soltarRepl()
      setPuerto(port)
      setPlaca(null)
      setError(null)
      setResultado(null)
      setRegistro([])
      setFase('detectando')
      try {
        log('Buscando MicroPython…')
        const r = await abrirRepl(port)
        let datos
        if (r) {
          repl.current = r
          datos = await leerPlaca(r)
          log(`MicroPython ${datos.version_mp} en ${datos.maquina}`)
        } else {
          log('No respondió MicroPython; preguntando al cargador de arranque…')
          datos = await chipPorCargador(port, log)
        }
        setPlaca(datos)
        setF((x) => ({
          ...x,
          modo: datos.micropython && datos.nucleo ? 'actualizar' : 'completa',
          regenerar: !datos.configurada,
          puente: datos.puente ?? x.puente,
        }))
        setFase('listo')
      } catch (e) {
        await soltarRepl(false)
        setError(`No se pudo leer la placa: ${textoDeError(e).replace(/\.$/, '')}. Desconéctala, vuelve a conectarla y prueba de nuevo.`)
        setFase('esperando')
      }
      ocupado.current = false
    },
    [log, soltarRepl],
  )

  // Detección automática: al abrir la página (puertos ya autorizados) y al conectar uno.
  useEffect(() => {
    if (!soportado()) return undefined
    let vivo = true
    navigator.serial.getPorts().then((ps) => {
      if (vivo && ps.length && !ocupado.current) detectar(ps[0])
    })
    const conectar = (e) => {
      if (resolverPuerto.current || ocupado.current) return
      detectar(e.target)
    }
    const desconectar = (e) => {
      if (ocupado.current) return
      setPuerto((p) => {
        if (p === e.target) {
          repl.current = null
          setPlaca(null)
          setFase('esperando')
          return null
        }
        return p
      })
    }
    navigator.serial.addEventListener('connect', conectar)
    navigator.serial.addEventListener('disconnect', desconectar)
    return () => {
      vivo = false
      navigator.serial.removeEventListener('connect', conectar)
      navigator.serial.removeEventListener('disconnect', desconectar)
      // Al salir la placa vuelve a su programa.
      const r = repl.current
      repl.current = null
      if (r) reiniciar(r)
    }
  }, [detectar])

  const elegirPuerto = async () => {
    try {
      const port = await navigator.serial.requestPort({ filters: FILTROS })
      if (resolverPuerto.current) {
        resolverPuerto.current(port)
        resolverPuerto.current = null
        setPide(null)
      } else {
        detectar(port)
      }
    } catch {
      // El usuario cerró el diálogo.
    }
  }

  const pedirPuerto = (mensaje) =>
    new Promise((resolve) => {
      resolverPuerto.current = resolve
      setPide({ mensaje })
    })

  const volverAlPuerto = async (previo, mensaje) => {
    await pausa(2000)
    return (await esperarPuerto(previo, 15000)) ?? (await pedirPuerto(mensaje))
  }

  const conectarRepl = async (port) => {
    const limite = Date.now() + 25000
    while (Date.now() < limite) {
      const r = await abrirRepl(port, { reiniciar: false }).catch(() => null)
      if (r) return r
      await pausa(1500)
    }
    throw new Error('MicroPython no respondió después de grabarlo.')
  }

  // Si la placa ya tiene un código registrado, ese dispositivo queda elegido de inicio.
  const sugerido = placa?.codigo ? equipos.find((d) => d.codigo_mqtt === placa.codigo) : null
  const dispositivo = f.dispositivo || (sugerido ? String(sugerido.num) : '')
  const elegido = equipos.find((d) => String(d.num) === dispositivo)
  const necesitaConfig = f.modo === 'completa' || f.regenerar
  const valido = Boolean(!necesitaConfig || (elegido && f.ssid.trim()))
  const imagen = inventario?.micropython?.find((c) => c.chip === placa?.chip)

  const cargar = async () => {
    ocupado.current = true
    setFase('trabajando')
    setError(null)
    setResultado(null)
    setAvance({ etapa: 'preparar' })
    let port = puerto
    try {
      log('Descargando el firmware de Núcleo…')
      const { version, archivos } = await servicio.archivos()
      const paquete = archivosDeApi(archivos)
      let cfg = null
      if (necesitaConfig) {
        log(`Generando la configuración de ${elegido.nombre} (${elegido.codigo_mqtt}) y su contraseña MQTT…`)
        const redes = [{ ssid: f.ssid.trim(), password: f.password }]
        if (f.ssid2.trim()) redes.push({ ssid: f.ssid2.trim(), password: f.password2 })
        cfg = await servicio.configuracion({ dispositivo: elegido.num, redes, puente: f.puente })
        if (cfg.aviso) log(cfg.aviso)
        paquete.push({ ruta: 'secrets.py', bytes: textoABytes(cfg.secrets) })
      }

      if (f.modo === 'completa') {
        if (!imagen) throw new Error(`No hay MicroPython para ${placa.chip}.`)
        log(`Descargando ${imagen.archivo}…`)
        const datos = await servicio.micropython(imagen.chip)
        if (repl.current) {
          if (esNativo(port)) {
            log('Pasando la placa a modo de grabación…')
            await repl.current.soltar('import machine\nmachine.bootloader()\n')
            await repl.current.cerrar()
            repl.current = null
            port = await volverAlPuerto(port, 'La placa entró en modo de grabación y cambió de puerto: elígela otra vez.')
          } else {
            await soltarRepl(false)
          }
        }
        await grabarMicropython(port, { datos, direccion: imagen.direccion }, { chipEsperado: placa.chip, log, avance: setAvance })
        setAvance({ etapa: 'Arrancando MicroPython' })
        port = esNativo(port) ? await volverAlPuerto(port, 'MicroPython ya está grabado: elige otra vez el puerto del ESP32.') : port
        log('Esperando a MicroPython (el primer arranque prepara la memoria)…')
        repl.current = await conectarRepl(port)
        setPuerto(port)
      }

      if (!repl.current) throw new Error('La placa no tiene MicroPython; usa la instalación completa.')
      await repl.current.ejecutar('import machine\ntry:\n    machine.WDT(timeout=3600000)\nexcept Exception:\n    pass')
      await copiarArchivos(repl.current, paquete, { log, avance: setAvance })
      log('Reiniciando la placa con Núcleo…')
      await soltarRepl(true)
      setResultado({ version, dispositivo: cfg ? elegido : null, codigo: cfg?.codigo_mqtt ?? placa.codigo })
      setPlaca(null)
      setFase('hecho')
    } catch (e) {
      log(`Error: ${textoDeError(e)}`)
      setError(textoDeError(e))
      setPide(null)
      resolverPuerto.current = null
      await soltarRepl(false)
      setFase('esperando')
    }
    setAvance(null)
    ocupado.current = false
  }

  const cambiar = (campo) => (e) => setF((x) => ({ ...x, [campo]: e?.target ? e.target.value : e }))

  return {
    puerto, placa, fase, error, registro, avance, pide, resultado, f, setF, cambiar,
    dispositivo, elegido, necesitaConfig, valido, imagen,
    elegirPuerto, cargar,
  }
}
