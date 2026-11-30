import { useState } from 'react'
import { ActivityIndicator, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Avatar, Badge, Button, Icon, IconButton, T } from '../../components/ui'
import { useAnimaciones } from '../../context/PreferenciasContext'
import { useSesion } from '../../context/SesionContext'
import { TemaFijo, useTema } from '../../context/TemaContext'
import * as authApi from '../../services/auth'
import { colors, marca, radius } from '../../theme'
import { prepararFoto, validarFoto } from './foto'

// Mensaje de la API al subir o quitar la foto (400 con {foto: [...]} o {detail}).
function mensajeFoto(e, porDefecto) {
  const d = e?.datos
  const primero = (v) => (Array.isArray(v) ? v[0] : v)
  return primero(d?.foto) || primero(d?.detail) || (e?.message?.startsWith('La foto') ? e.message : porDefecto)
}

const PERMISO = {
  galeria: {
    texto: 'Núcleo necesita permiso para acceder a tus fotos.',
    pide: () => ImagePicker.requestMediaLibraryPermissionsAsync(),
    error: 'No se pudo abrir la galería. Inténtalo de nuevo.',
  },
  camara: {
    texto: 'Núcleo necesita permiso para usar la cámara.',
    pide: () => ImagePicker.requestCameraPermissionsAsync(),
    error: 'No se pudo abrir la cámara. Inténtalo de nuevo.',
  },
}

// Hoja para cambiar la foto: elegir de la galería o tomar una, verla recortada en círculo y
// guardarla o quitarla. La app reduce la imagen antes de subirla (ver foto.js).
export function FotoPerfil({ usuario, nombre, tema = 'light' }) {
  const { actualizarUsuario } = useSesion()
  // La zona del perfil está forzada en oscuro; la hoja debe seguir el tema de la app.
  const { c: cZona } = useTema()
  const c = colors[tema] ?? cZona
  const { width, height, fontScale } = useWindowDimensions()
  const inset = useSafeAreaInsets()
  const animar = useAnimaciones()
  const [abierto, setAbierto] = useState(false)
  const [previa, setPrevia] = useState(null)
  const [estado, setEstado] = useState(null) // 'eligiendo' | 'guardando' | 'quitando'
  const [error, setError] = useState(null) // {texto, ajustes?}
  const [confirmar, setConfirmar] = useState(false)
  const ocupado = estado !== null
  // Con letra del sistema grande, los botones se apilan para que la etiqueta no se corte.
  const apilar = width < 360 || (fontScale || 1) >= 1.3
  const lado = Math.min(168, Math.round(width * 0.42))

  const abrirHoja = () => {
    setPrevia(null)
    setError(null)
    setConfirmar(false)
    setAbierto(true)
  }
  const cerrar = () => {
    if (estado === 'guardando' || estado === 'quitando') return
    setAbierto(false)
    setPrevia(null)
    setError(null)
    setConfirmar(false)
  }

  const elegir = async (origen) => {
    if (ocupado) return
    const permiso = PERMISO[origen]
    setError(null)
    setEstado('eligiendo')
    try {
      if (Platform.OS !== 'web') {
        const r = await permiso.pide()
        if (!r.granted) {
          setError({ texto: permiso.texto, ajustes: !r.canAskAgain })
          return
        }
      }
      const opciones = {
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
        exif: false,
      }
      const r =
        origen === 'camara'
          ? await ImagePicker.launchCameraAsync({ ...opciones, cameraType: ImagePicker.CameraType.front })
          : await ImagePicker.launchImageLibraryAsync(opciones)
      if (r.canceled || !r.assets?.[0]) return
      const fallo = validarFoto(r.assets[0])
      if (fallo) {
        setError({ texto: fallo })
        return
      }
      setPrevia(r.assets[0])
    } catch {
      setError({ texto: permiso.error })
    } finally {
      setEstado(null)
    }
  }

  const guardar = async () => {
    if (!previa || ocupado) return
    setEstado('guardando')
    setError(null)
    try {
      const lista = await prepararFoto(previa)
      const u = await authApi.subirFoto(lista)
      actualizarUsuario({ foto_url: u?.foto_url ?? null })
      setAbierto(false)
      setPrevia(null)
    } catch (e) {
      setError({ texto: mensajeFoto(e, 'No se pudo guardar la foto. Inténtalo de nuevo.') })
    } finally {
      setEstado(null)
    }
  }

  const quitar = async () => {
    if (ocupado) return
    setEstado('quitando')
    setError(null)
    try {
      const u = await authApi.quitarFoto()
      actualizarUsuario({ foto_url: u?.foto_url ?? null })
      setAbierto(false)
      setPrevia(null)
      setConfirmar(false)
    } catch (e) {
      setError({ texto: mensajeFoto(e, 'No se pudo quitar la foto. Inténtalo de nuevo.') })
    } finally {
      setEstado(null)
    }
  }

  // La foto actual o la vista previa, siempre recortada en círculo.
  const foto = previa ? { uri: previa.uri } : authApi.fuenteFoto(usuario.foto_url)

  return (
    <>
      <Pressable
        onPress={abrirHoja}
        accessibilityRole="button"
        accessibilityLabel={usuario.foto_url ? 'Cambiar foto de perfil' : 'Agregar foto de perfil'}
        style={({ pressed }) => [s.aro, { borderColor: cZona.accent }, pressed && { opacity: 0.8 }]}
      >
        <Avatar name={nombre} size={84} foto={authApi.fuenteFoto(usuario.foto_url)} />
        <View style={[s.camara, { backgroundColor: cZona.accent, borderColor: marca.tinta }]}>
          <Icon name="camera" size={14} color={cZona.accentContrast} />
        </View>
      </Pressable>

      <TemaFijo tema={tema}>
        <Modal visible={abierto} transparent animationType={animar ? 'slide' : 'none'} statusBarTranslucent onRequestClose={cerrar}>
          <Pressable style={s.fondo} onPress={cerrar} accessibilityLabel="Cerrar foto de perfil" />
          <View style={s.abajo} pointerEvents="box-none">
            <View style={[s.hoja, { backgroundColor: c.background, paddingBottom: 16 + inset.bottom }]}>
              <View style={[s.asa, { backgroundColor: c.border }]} />
              <ScrollView
                bounces={false}
                showsVerticalScrollIndicator={false}
                style={{ maxHeight: height * 0.9 }}
                contentContainerStyle={{ gap: 16 }}
              >
                <View style={s.cabecera}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T peso={700} size={18}>
                      Foto de perfil
                    </T>
                    <T size={13} color={c.textSecondary}>
                      JPEG, PNG o WebP · hasta 5 MB
                    </T>
                  </View>
                  <IconButton icon="x" label="Cerrar" variant="ghost" onPress={cerrar} />
                </View>

                <View style={s.fotoZona}>
                  <View style={[s.marco, { borderColor: c.accent, backgroundColor: c.surface }]}>
                    <Avatar name={nombre} size={lado} foto={foto} />
                    {ocupado && estado !== 'eligiendo' && (
                      <View style={s.velo}>
                        <ActivityIndicator color={marca.claro} />
                      </View>
                    )}
                  </View>
                  <View style={{ alignSelf: 'center' }}>
                    <Badge tone={previa ? 'accent' : 'neutral'} icon={previa ? 'check' : usuario.foto_url ? 'camera' : 'user'}>
                      {previa ? 'Vista previa' : usuario.foto_url ? 'Foto actual' : 'Sin foto'}
                    </Badge>
                  </View>
                </View>

                {error && (
                  <View style={[s.error, { backgroundColor: c.dangerSoft }]}>
                    <Icon name="circle-x" size={16} color={c.danger} />
                    <View style={{ flex: 1, gap: 6 }}>
                      <T size={12} lh={17} color={c.danger}>
                        {error.texto}
                      </T>
                      {error.ajustes && (
                        <Button variant="secondary" size="sm" onPress={() => Linking.openSettings().catch(() => {})}>
                          Abrir ajustes
                        </Button>
                      )}
                    </View>
                  </View>
                )}

                {confirmar ? (
                  <View style={{ gap: 12 }}>
                    <View style={{ gap: 4 }}>
                      <T peso={600} size={14}>
                        ¿Quitar tu foto de perfil?
                      </T>
                      <T size={13} color={c.textSecondary}>
                        Quedará solo tu inicial hasta que subas otra.
                      </T>
                    </View>
                    <View style={[s.botones, apilar && s.botonesApilados]}>
                      <View style={apilar ? s.botonAncho : s.botonMitad}>
                        <Button variant="secondary" size="lg" block disabled={ocupado} onPress={() => setConfirmar(false)}>
                          Cancelar
                        </Button>
                      </View>
                      <View style={apilar ? s.botonAncho : s.botonMitad}>
                        <Button variant="danger" size="lg" icon="trash-2" block disabled={ocupado} onPress={quitar}>
                          {estado === 'quitando' ? 'Quitando…' : 'Quitar foto'}
                        </Button>
                      </View>
                    </View>
                  </View>
                ) : (
                  <View style={{ gap: 12 }}>
                    <View style={[s.botones, apilar && s.botonesApilados]}>
                      <View style={apilar ? s.botonAncho : s.botonMitad}>
                        <Button variant="secondary" size="lg" icon="image" block disabled={ocupado} onPress={() => elegir('galeria')}>
                          Galería
                        </Button>
                      </View>
                      <View style={apilar ? s.botonAncho : s.botonMitad}>
                        <Button variant="secondary" size="lg" icon="camera" block disabled={ocupado} onPress={() => elegir('camara')}>
                          Cámara
                        </Button>
                      </View>
                    </View>
                    {previa ? (
                      <Button variant="primary" size="lg" icon="check" block disabled={ocupado} onPress={guardar}>
                        {estado === 'guardando' ? 'Guardando…' : 'Guardar foto'}
                      </Button>
                    ) : usuario.foto_url ? (
                      <Button variant="secondary" size="lg" icon="trash-2" block disabled={ocupado} onPress={() => setConfirmar(true)}>
                        Quitar foto
                      </Button>
                    ) : (
                      <T size={13} color={c.textSecondary} style={{ textAlign: 'center' }}>
                        Elige una foto para empezar.
                      </T>
                    )}
                  </View>
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </TemaFijo>
    </>
  )
}

const s = StyleSheet.create({
  aro: { padding: 5, borderRadius: 999, borderWidth: 3 },
  camara: { position: 'absolute', right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  fondo: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  abajo: { flex: 1, justifyContent: 'flex-end' },
  hoja: { gap: 10, paddingTop: 10, paddingHorizontal: 20, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  asa: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2 },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fotoZona: { alignItems: 'center', gap: 10, paddingVertical: 4 },
  marco: { padding: 6, borderRadius: 999, borderWidth: 3 },
  velo: { position: 'absolute', top: 6, left: 6, right: 6, bottom: 6, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: radius.sm },
  botones: { flexDirection: 'row', gap: 10 },
  botonesApilados: { flexDirection: 'column' },
  botonMitad: { flex: 1 },
  botonAncho: { width: '100%' },
})
