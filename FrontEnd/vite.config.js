import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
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

export default defineConfig({
  plugins: [react()],
  define: {
    'import.meta.env.VITE_VERSION': JSON.stringify(version),
    'import.meta.env.VITE_BUILD': JSON.stringify(git('rev-list --count HEAD')),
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
