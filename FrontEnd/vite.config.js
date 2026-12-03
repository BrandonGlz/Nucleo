import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Versión de la web por deploy: la de package.json, el número de build (commits de la rama),
// el commit y la fecha de compilación. Cada deploy recompila, así que cambia sola.
const git = (comando) => {
  try {
    return execSync(`git ${comando}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return ''
  }
}
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)))
const build = git('rev-list --count HEAD')

// El service worker se escribe al final del build con su versión y la lista del armazón.
// En public/sw.js queda la plantilla; en desarrollo no se registra (ver src/main.jsx).
function pwa() {
  let raiz = process.cwd()
  let salida = 'dist'
  return {
    name: 'nucleo-pwa',
    apply: 'build',
    configResolved(config) {
      raiz = config.root
      salida = config.build.outDir
    },
    closeBundle() {
      const carpeta = path.resolve(raiz, salida)
      // Todo lo que el build dejó en /assets (js, css y fuentes) es parte del armazón: así la
      // web abre sin red en cualquier ruta, sin depender de los trozos que se visitaron antes.
      let assets = []
      try {
        assets = readdirSync(path.join(carpeta, 'assets'))
          .filter((nombre) => /\.(js|css|woff2)$/.test(nombre))
          .map((nombre) => `/assets/${nombre}`)
      } catch {
        // Sin carpeta de assets no hay nada que precargar.
      }
      const plantilla = readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8')
      // La huella de los assets entra en la versión: un build con archivos nuevos estrena caché
      // aunque el número de commits no cambie, y la anterior se borra al activarse.
      const huella = createHash('sha256').update(assets.join('|')).digest('hex').slice(0, 8)
      const contenido = plantilla
        .replace('__NUCLEO_VERSION__', `${version}-${build || 'local'}-${huella}`)
        .replace('__NUCLEO_TS__', String(Date.now()))
        .replace('__NUCLEO_ASSETS__', JSON.stringify(assets))
      writeFileSync(path.join(carpeta, 'sw.js'), contenido)
    },
  }
}

export default defineConfig({
  plugins: [react(), pwa()],
  define: {
    'import.meta.env.VITE_VERSION': JSON.stringify(version),
    'import.meta.env.VITE_BUILD': JSON.stringify(build),
  },
  build: {
    rolldownOptions: {
      // Módulos sin efectos al importarse, para que el build los pode o los saque del arranque:
      // - services/mock (datos simulados): sin VITE_USE_MOCKS=true nadie lo usa y no se descarga.
      // - design-system/componentes: el barril index.js reexporta todo; sin esto las gráficas
      //   (solo de páginas perezosas) iban en el trozo que /acceso descarga al abrir.
      // El resto devuelve undefined, así sigue valiendo el `sideEffects` de cada paquete.
      treeshake: {
        moduleSideEffects: (id) =>
          id.includes('/src/services/mock/') || (id.includes('/src/design-system/componentes/') && id.endsWith('.js'))
            ? false
            : undefined,
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
})
