// Hoja del aviso de actualización: se abre sola al haber una APK nueva publicada. «Actualizar»
// descarga con progreso, comprueba el sha256 y abre el instalador; «Más tarde» espera al día
// siguiente. Si la versión instalada es menor que la mínima, la hoja no se puede posponer y
// se muestra también sin sesión (`soloObligatoria`: en el acceso la opcional no aparece).
import { useEffect, useRef, useState } from 'react'
import { AppState, Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Alerta } from '../../components/Alerta'
import { Button, IconCircle, T } from '../../components/ui'
import { useAnimaciones } from '../../context/PreferenciasContext'
import { useTema } from '../../context/TemaContext'
import { useMantenimiento } from '../../hooks/useMantenimiento'
import {
  abrirAjustesInstalacion,
  actualizacionConocida,
  instalarActualizacion,
  limpiarApksViejas,
  posponerActualizacion,
  revisarActualizacion,
  tamanoLegible,
} from '../../services/actualizacion'
import { radius } from '../../theme'
import { marcarVersionObligatoria } from '../../utils/mantenimiento.mjs'

export function AvisoActualizacion({ soloObligatoria = false }) {
  const { c } = useTema()
  const inset = useSafeAreaInsets()
  const animar = useAnimaciones()
  const { width } = useWindowDimensions()
  const [aviso, setAviso] = useState(null)
  const [descargando, setDescargando] = useState(false)
  const [progreso, setProgreso] = useState(0)
  const [error, setError] = useState(null)
  const ultimo = useRef(-1)
  // Cada apertura de la hoja invalida una consulta que ya iba en camino: si la persona pospone
  // mientras se revisa, la respuesta no vuelve a abrirla.
  const revision = useRef(0)

  // Al abrir y al volver al frente; el servicio limita a una consulta cada 15 min. Primero se mira lo
  // que ya se sabía (una actualización obligatoria no espera a la consulta), luego la red.
  useEffect(() => {
    let vivo = true
    // Sin sesión solo cuenta la obligatoria; al iniciar sesión se revisa de nuevo y sale la opcional.
    const sirve = (a) => a && (!soloObligatoria || a.obligatoria)
    const revisar = async () => {
      const esta = ++revision.current
      const conocida = await actualizacionConocida()
      if (!vivo || esta !== revision.current) return
      if (sirve(conocida)) {
        setError(null)
        setProgreso(0)
        ultimo.current = -1
        setAviso(conocida)
      }
      const nueva = await revisarActualizacion()
      if (vivo && esta === revision.current && sirve(nueva)) {
        setError(null)
        setProgreso(0)
        ultimo.current = -1
        setAviso(nueva)
      }
    }
    limpiarApksViejas()
    revisar()
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') revisar()
    })
    return () => {
      vivo = false
      sub.remove()
    }
  }, [soloObligatoria])

  // La obligatoria va antes que el aviso de mantenimiento; la opcional espera a que termine.
  const { activo: enMantenimiento } = useMantenimiento()
  const obligatoria = Boolean(aviso?.obligatoria)
  useEffect(() => {
    marcarVersionObligatoria(obligatoria)
    return () => marcarVersionObligatoria(false)
  }, [obligatoria])
  // Al cerrar sesión, una opcional que estaba abierta se oculta; la obligatoria se queda.
  if (!aviso || ((soloObligatoria || enMantenimiento) && !aviso.obligatoria)) return null
  const forzada = aviso.obligatoria
  const web = Platform.OS === 'web'
  // En 390 y menos (o con «Abrir ajustes», tres botones) se apilan: nunca una etiqueta en dos renglones.
  const apilar = width <= 390 || Boolean(error?.ajustes)

  const cerrar = () => {
    if (forzada || descargando) return
    revision.current++
    posponerActualizacion(aviso).catch(() => {})
    setError(null)
    setProgreso(0)
    setAviso(null)
  }

  const actualizar = async () => {
    if (descargando) return
    setError(null)
    setProgreso(0)
    ultimo.current = -1
    setDescargando(true)
    try {
      const r = await instalarActualizacion(aviso, {
        alProgreso: (p) => {
          // Solo se vuelve a dibujar cuando cambia el porcentaje entero.
          const n = Math.min(100, Math.max(0, Math.round(p * 100)))
          if (n !== ultimo.current) {
            ultimo.current = n
            setProgreso(n)
          }
        },
      })
      // En web se abrió la página de descarga: la hoja ya cumplió su función.
      if (r.web) {
        revision.current++
        setError(null)
        setProgreso(0)
        setAviso(null)
      }
    } catch (e) {
      setError(e?.ajustes ? { mensaje: e.message, ajustes: true } : { mensaje: e?.message || 'No se pudo descargar la actualización. Revisa tu conexión e inténtalo de nuevo.' })
    } finally {
      setDescargando(false)
    }
  }

  return (
    <Modal
      visible
      transparent
      animationType={animar ? 'slide' : 'none'}
      statusBarTranslucent
      onRequestClose={cerrar}
      accessibilityViewIsModal
    >
      <Pressable style={s.fondo} onPress={cerrar} accessibilityLabel={forzada ? undefined : 'Más tarde'} />
      <View style={[s.abajo]} pointerEvents="box-none">
        <View style={[s.hoja, { backgroundColor: c.background, paddingBottom: 16 + inset.bottom }]}>
          <View style={[s.asa, { backgroundColor: c.border }]} />
          <View style={s.encabezado}>
            <IconCircle name="download" size="md" tone="accent" />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T peso={700} size={18} lh={24}>
                {`Hay una nueva versión de Núcleo (${aviso.version})`}
              </T>
              <T size={13} lh={19} color={c.textSecondary}>
                {web
                  ? 'Se abre la página de descarga para que instales la APK en tu teléfono.'
                  : `Se descarga aquí mismo${aviso.tamano ? ` (${tamanoLegible(aviso.tamano)})` : ''} y se abre el instalador de Android. Tus datos y tu sesión no se pierden.`}
              </T>
            </View>
          </View>
          {forzada ? (
            <Alerta
              tono="warning"
              titulo="Actualización obligatoria"
              texto="Tu versión ya no es compatible. Actualiza para seguir usando Núcleo."
            />
          ) : null}
          {descargando ? (
            <View style={{ gap: 6 }}>
              <View
                accessibilityRole="progressbar"
                accessibilityLabel="Descarga de la actualización"
                accessibilityValue={{ min: 0, max: 100, now: progreso }}
                style={[s.barra, { backgroundColor: c.surfaceMuted }]}
              >
                <View style={[s.avance, { backgroundColor: c.accent, width: `${progreso}%` }]} />
              </View>
              <T size={12} num color={c.textMuted} style={{ textAlign: 'center' }}>
                {`Descargando… ${progreso} %`}
              </T>
            </View>
          ) : null}
          {error ? (
            <Alerta tono="danger" titulo="No se pudo actualizar" texto={error.mensaje} />
          ) : null}
          <View style={[s.botones, apilar && s.botonesApilados]}>
            {!forzada && (
              <View style={apilar ? s.botonAncho : { flex: 1 }}>
                <Button variant="secondary" size="lg" block disabled={descargando} onPress={cerrar}>
                  Más tarde
                </Button>
              </View>
            )}
            {error?.ajustes ? (
              <View style={apilar ? s.botonAncho : { flex: 1 }}>
                <Button variant="secondary" size="lg" icon="settings" block onPress={() => abrirAjustesInstalacion()}>
                  Abrir ajustes
                </Button>
              </View>
            ) : null}
            <View style={apilar ? s.botonAncho : { flex: 1 }}>
              <Button
                variant="primary"
                size="lg"
                icon="download"
                block
                disabled={descargando}
                onPress={actualizar}
                accessibilityLabel={error ? 'Reintentar la descarga' : 'Actualizar Núcleo'}
              >
                {descargando ? `${progreso} %` : error ? 'Reintentar' : 'Actualizar'}
              </Button>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  fondo: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  abajo: { flex: 1, justifyContent: 'flex-end' },
  hoja: { gap: 16, paddingTop: 10, paddingHorizontal: 20, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  asa: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2 },
  encabezado: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  barra: { height: 8, borderRadius: 999, overflow: 'hidden' },
  avance: { height: '100%', borderRadius: 999 },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  botonesApilados: { flexDirection: 'column' },
  botonAncho: { width: '100%' },
})
