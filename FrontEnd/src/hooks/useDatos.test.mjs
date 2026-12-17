// Revisa que cada llamada a useDatos() lleve su `clave` de caché: válida y única en todo src/.
// Se corre con `npm test` (node --test); no depende de React ni va al build.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..')
const CLAVE_VALIDA = /^[a-z][a-z0-9-]{1,47}$/

function archivos(dir) {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return archivos(ruta)
    return /\.(jsx?|mjs)$/.test(nombre) && !/\.test\.mjs$/.test(nombre) ? [ruta] : []
  })
}

// Devuelve los argumentos de la llamada que abre en `abre` (el índice de «(»), con paréntesis balanceados.
function argumentos(texto, abre) {
  let nivel = 0
  let comilla = null
  for (let i = abre; i < texto.length; i++) {
    const c = texto[i]
    if (comilla) {
      if (c === '\\') i++
      else if (c === comilla) comilla = null
    } else if (c === "'" || c === '"' || c === '`') comilla = c
    else if ('([{'.includes(c)) nivel++
    else if (')]}'.includes(c) && --nivel === 0) return texto.slice(abre + 1, i)
  }
  return null
}

// Las llamadas a useDatos de todo el código (menos la definición del hook y las pruebas).
function llamadas() {
  const lista = []
  for (const ruta of archivos(SRC)) {
    const nombre = relative(SRC, ruta)
    if (nombre === join('hooks', 'useDatos.js')) continue
    const texto = readFileSync(ruta, 'utf8')
    for (const m of texto.matchAll(/(?<![\w.])useDatos\(/g)) {
      if (/import\s*\{[^}]*$/.test(texto.slice(Math.max(0, m.index - 200), m.index))) continue
      const args = argumentos(texto, m.index + m[0].length - 1)
      const linea = texto.slice(0, m.index).split('\n').length
      lista.push({ donde: `${nombre}:${linea}`, args, clave: args?.match(/\{[^{}]*?\bclave:\s*'([^']*)'/)?.[1] })
    }
  }
  return lista
}

test('hay llamadas a useDatos que revisar', () => {
  assert.ok(llamadas().length > 30)
})

test('cada useDatos() pasa una clave de caché válida', () => {
  for (const l of llamadas()) {
    assert.notEqual(l.args, null, `${l.donde}: paréntesis sin cerrar`)
    assert.ok(l.clave !== undefined, `${l.donde}: falta { clave: '...' }`)
    assert.match(l.clave, CLAVE_VALIDA, `${l.donde}: la clave «${l.clave}» no cumple ${CLAVE_VALIDA}`)
  }
})

test('no hay dos llamadas con la misma clave', () => {
  const vistas = new Map()
  for (const l of llamadas()) {
    assert.ok(!vistas.has(l.clave), `${l.donde}: la clave «${l.clave}» ya la usa ${vistas.get(l.clave)}`)
    vistas.set(l.clave, l.donde)
  }
})

// Pruebas de comportamiento de la caché (precargar e invalidar). El hook importa React y JSX,
// así que el módulo se carga con el transformador de Vite y un window mínimo para Node.
let servidor
let datos
let React
let renderToStaticMarkup
let SesionProvider
let usuarioSonda = null

before(async () => {
  globalThis.window = {
    location: { hostname: 'localhost', origin: 'http://localhost:5173', port: '5173', search: '' },
    history: { state: null },
    addEventListener() {},
    removeEventListener() {},
  }
  globalThis.localStorage = {
    getItem: (clave) => (clave === 'nucleo.usuario' && usuarioSonda ? JSON.stringify(usuarioSonda) : null),
    setItem() {},
    removeItem() {},
  }
  const { createServer } = await import('vite')
  servidor = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
  datos = await servidor.ssrLoadModule('/src/hooks/useDatos.js')
  ;({ SesionProvider } = await servidor.ssrLoadModule('/src/context/SesionContext.jsx'))
  React = await import('react')
  ;({ renderToStaticMarkup } = await import('react-dom/server'))
})

after(async () => {
  await servidor?.close()
  delete globalThis.window
  delete globalThis.localStorage
})

beforeEach(() => {
  usuarioSonda = null
  datos.limpiarCacheDatos()
})

// Pinta el estado inicial de useDatos en el servidor (sin efectos): así se comprueba que la
// clave que llenó precargar es exactamente la que lee useDatos.
function sonda(clave, usuario = null) {
  usuarioSonda = usuario
  const Sonda = () => {
    const r = datos.useDatos(() => { throw new Error('no debería pedir') }, [], { clave })
    return React.createElement('span', null, `${r.estado}|${JSON.stringify(r.datos)}`)
  }
  const contenido = React.createElement(Sonda)
  const html = renderToStaticMarkup(
    usuario ? React.createElement(SesionProvider, null, contenido) : contenido,
  )
  return html
    .replace(/^<span>|<\/span>$/g, '')
    .replaceAll('&quot;', '"')
    .replaceAll('&#x27;', "'")
    .replaceAll('&amp;', '&')
}

test('precargar guarda la misma clave que usa useDatos y no repite la petición', async () => {
  let llamadas = 0
  const cargar = async () => {
    llamadas++
    return { ok: 1 }
  }
  const usuario = { num: 9, rol: 'ADMIN' }
  await datos.precargar('prueba-misma', cargar, [], { usuario })
  assert.equal(llamadas, 1)
  assert.equal(sonda('prueba-misma', usuario), 'listo|{"ok":1}')
  await datos.precargar('prueba-misma', cargar, [], { usuario })
  assert.equal(llamadas, 1)
  // Otra cuenta u otros deps sí son otra clave.
  await datos.precargar('prueba-misma', cargar, [7], { usuario })
  await datos.precargar('prueba-misma', cargar, [], { usuario: { num: 10 } })
  assert.equal(llamadas, 3)
})

test('precargar comparte una petición en curso y traga los errores', async () => {
  let llamadas = 0
  let resolver
  const pendiente = new Promise((r) => {
    resolver = r
  })
  const cargar = () => {
    llamadas++
    return pendiente
  }
  const usuario = { num: 4 }
  const p1 = datos.precargar('prueba-en-curso', cargar, [], { usuario })
  const p2 = datos.precargar('prueba-en-curso', cargar, [], { usuario })
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(llamadas, 1)
  resolver({ juntos: true })
  const [r1, r2] = await Promise.all([p1, p2])
  assert.deepEqual(r1, { juntos: true })
  assert.deepEqual(r2, { juntos: true })

  const falla = datos.precargar('prueba-error', async () => {
    throw new Error('red caída')
  })
  await assert.doesNotReject(falla)
  let reintento = 0
  await datos.precargar('prueba-error', async () => {
    reintento++
    return { bien: true }
  })
  assert.equal(reintento, 1)
})

test('precargar no guarda si se cerró la sesión mientras llegaba', async () => {
  let resolver
  const pendiente = new Promise((r) => {
    resolver = r
  })
  let llamadas = 0
  const p = datos.precargar('prueba-generacion', () => {
    llamadas++
    return pendiente
  }, [], { usuario: { num: 6 } })
  await Promise.resolve()
  await Promise.resolve()
  datos.limpiarCacheDatos()
  resolver({ vieja: true })
  await p
  assert.equal(sonda('prueba-generacion', { num: 6 }), 'cargando|null')
  await datos.precargar('prueba-generacion', async () => {
    llamadas++
    return { nueva: true }
  }, [], { usuario: { num: 6 } })
  assert.equal(llamadas, 2)
  assert.equal(sonda('prueba-generacion', { num: 6 }), 'listo|{"nueva":true}')
})

test('invalidar borra por prefijo y descarta lo que estaba en camino', async () => {
  let a = 0
  let b = 0
  const usuario = { num: 3 }
  await datos.precargar('cat-uno', async () => {
    a++
    return { cual: 1 }
  }, [], { usuario })
  await datos.precargar('otra-cosa', async () => {
    b++
    return { otra: true }
  }, [], { usuario })
  datos.invalidar('cat-')
  assert.equal(sonda('cat-uno', usuario), 'cargando|null')
  assert.equal(sonda('otra-cosa', usuario), 'listo|{"otra":true}')
  await datos.precargar('cat-uno', async () => {
    a++
    return { cual: 2 }
  }, [], { usuario })
  await datos.precargar('otra-cosa', async () => {
    b++
    return { otra: false }
  }, [], { usuario })
  assert.equal(a, 2)
  assert.equal(b, 1)
  assert.equal(sonda('cat-uno', usuario), 'listo|{"cual":2}')

  let resolver
  const pendiente = new Promise((r) => {
    resolver = r
  })
  let viejas = 0
  const p = datos.precargar('cat-dos', () => {
    viejas++
    return pendiente
  }, [], { usuario })
  await Promise.resolve()
  await Promise.resolve()
  datos.invalidar('cat-dos')
  resolver({ vieja: true })
  await p
  assert.equal(viejas, 1)
  assert.equal(sonda('cat-dos', usuario), 'cargando|null')
  await datos.precargar('cat-dos', async () => ({ nueva: true }), [], { usuario })
  assert.equal(sonda('cat-dos', usuario), 'listo|{"nueva":true}')
})
