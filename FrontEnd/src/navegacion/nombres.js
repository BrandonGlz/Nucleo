import { DISPOSITIVOS } from '../api'
import { tableros } from '../services/analitica'
import { pedir } from '../services/config'
import * as mock from '../services/mock/handlers'
import { pagina } from '../utils/convertir'

// Constante local (no importada de config): así el build la resuelve al podar y no incluye
// services/mock cuando VITE_USE_MOCKS no es true.
const USAR_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

// Nombres legibles para las direcciones: «Núcleo A-01» → /dispositivos/nucleo-a-01. Nunca se usa el
// número interno. Si dos objetos se llaman igual, el más nuevo lleva -2, -3…

export const aNombreUrl = (texto = '') => {
  const base = String(texto)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (!base) return 'sin-nombre'
  // Un nombre solo con dígitos se confundiría con un número interno.
  return /^\d+$/.test(base) ? `n-${base}` : base
}

const CARGADORES = {
  dispositivos: async () => (USAR_MOCKS ? mock.dispositivos() : pedir(DISPOSITIVOS, { params: { page_size: 1000 } })),
  tableros: () => tableros(),
}
const VIGENCIA_MS = 5 * 60 * 1000

const cache = {}
const pendientes = {}
const fallos = {}
const oyentes = new Set()

function indexar(lista) {
  const porNum = new Map()
  const porNombre = new Map()
  ;[...lista]
    .filter((o) => o && o.num != null)
    .sort((a, b) => a.num - b.num)
    .forEach((o) => {
      const base = aNombreUrl(o.nombre)
      let nombre = base
      for (let i = 2; porNombre.has(nombre); i += 1) nombre = `${base}-${i}`
      porNum.set(String(o.num), nombre)
      porNombre.set(nombre, o.num)
    })
  return { porNum, porNombre, cuando: Date.now() }
}

export function cargarNombres(tipo, { forzar = false } = {}) {
  const actual = cache[tipo]
  if (!forzar && actual && Date.now() - actual.cuando < VIGENCIA_MS) return Promise.resolve(actual)
  if (pendientes[tipo]) return pendientes[tipo]
  pendientes[tipo] = CARGADORES[tipo]()
    .then((r) => {
      cache[tipo] = indexar(pagina(r))
      delete fallos[tipo]
      oyentes.forEach((fn) => fn(tipo))
      return cache[tipo]
    })
    .catch((error) => {
      // Si ya había nombres en caché se usan; si no, se recuerda el fallo para que el resolvedor
      // pueda distinguir «no existe» de «la API no respondió».
      fallos[tipo] = error
      return cache[tipo] || null
    })
    .finally(() => {
      delete pendientes[tipo]
    })
  return pendientes[tipo]
}

// Nombre ya conocido de un número (o null, y lo pide en segundo plano).
export function nombreDe(tipo, num) {
  const actual = cache[tipo]
  if (!actual || Date.now() - actual.cuando >= VIGENCIA_MS) cargarNombres(tipo)
  // Uno que falta (recién creado o renombrado): se vuelve a pedir, a lo más cada 10 s.
  else if (!actual.porNum.has(String(num)) && Date.now() - actual.cuando > 10000) cargarNombres(tipo, { forzar: true })
  return actual?.porNum.get(String(num)) ?? null
}

// Número de un nombre de la dirección; si no está, vuelve a pedir la lista una vez (pudo renombrarse).
export async function numDe(tipo, nombre) {
  let indice = await cargarNombres(tipo)
  if (!indice?.porNombre.has(nombre)) indice = await cargarNombres(tipo, { forzar: true })
  if (!indice && fallos[tipo]) throw fallos[tipo]
  return indice?.porNombre.get(nombre) ?? null
}

export function alCambiarNombres(fn) {
  oyentes.add(fn)
  return () => oyentes.delete(fn)
}

export function olvidarNombres() {
  Object.keys(cache).forEach((k) => delete cache[k])
  Object.keys(fallos).forEach((k) => delete fallos[k])
}
