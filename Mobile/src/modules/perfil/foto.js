import { File } from 'expo-file-system'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { Platform } from 'react-native'

// Las mismas reglas que la web y la API: JPEG, PNG o WebP y hasta 5 MB.
export const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp']
// La cámara del teléfono puede entregar HEIC/HEIF; se convierte a JPEG antes de subir.
const TIPOS_ENTRADA = [...TIPOS_FOTO, 'image/heic', 'image/heif']
export const MAXIMO_FOTO = 5 * 1024 * 1024
// La API recorta a 256×256; 1024 basta para que se vea nítida y deja cualquier foto del
// teléfono muy por debajo del límite de 5 MB y de los 40 MP que acepta el servidor.
export const LADO_FOTO = 1024

const POR_EXTENSION = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
}

function tipoDe(asset) {
  const tipo = asset?.mimeType?.toLowerCase()
  if (tipo) return tipo === 'image/jpg' ? 'image/jpeg' : tipo
  const nombre = asset?.fileName ?? asset?.uri ?? ''
  const extension = nombre.split('?')[0].split('.').pop()?.toLowerCase()
  return POR_EXTENSION[extension] ?? ''
}

// Devuelve el mensaje para el usuario o null si la foto se puede preparar. El tamaño se revisa
// después de reducirla: una foto de teléfono puede pesar más de 5 MB y aun así quedar válida.
export function validarFoto(asset) {
  const tipo = tipoDe(asset)
  if (tipo && !TIPOS_ENTRADA.includes(tipo)) return 'Elige una imagen JPEG, PNG o WebP.'
  return null
}

async function tamanoDe(uri) {
  try {
    if (Platform.OS === 'web') return (await (await fetch(uri)).blob()).size
    return new File(uri).size
  } catch {
    return 0
  }
}

// Reduce y vuelve a codificar la foto antes de subirla. Así una cámara de 48 MP o un archivo
// grande no llega al servidor: la API solo necesita 256×256 y rechaza más de 5 MB o 40 MP.
export async function prepararFoto(asset) {
  const tipo = tipoDe(asset) || 'image/jpeg'
  const formato = tipo === 'image/png' ? SaveFormat.PNG : SaveFormat.JPEG
  const ancho = asset?.width > 0 ? Math.min(asset.width, LADO_FOTO) : LADO_FOTO
  const contexto = ImageManipulator.manipulate(asset.uri, { maxWidth: LADO_FOTO })
  const imagen = await contexto.resize({ width: ancho }).renderAsync()
  const salida = await imagen.saveAsync({
    compress: formato === SaveFormat.PNG ? 1 : 0.85,
    format: formato,
    // En el navegador el archivo de la manipulación es un blob temporal; la vista previa de la
    // app web necesita una URL que siga viva al cerrar la hoja.
    base64: Platform.OS === 'web',
  })
  const tipoSalida = formato === SaveFormat.PNG ? 'image/png' : 'image/jpeg'
  const uri = Platform.OS === 'web' && salida.base64 ? `data:${tipoSalida};base64,${salida.base64}` : salida.uri
  const tamano = await tamanoDe(uri)
  if (tamano > MAXIMO_FOTO) throw new Error('La foto no puede pasar de 5 MB.')
  const extension = formato === SaveFormat.PNG ? 'png' : 'jpg'
  return {
    uri,
    width: salida.width,
    height: salida.height,
    fileName: `foto.${extension}`,
    mimeType: tipoSalida,
    fileSize: tamano || undefined,
  }
}
