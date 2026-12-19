// Para `npm test`: Vite acepta imports sin extensión y Node no. Esto la completa solo al correr pruebas.
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

registerHooks({
  resolve(especificador, contexto, siguiente) {
    if (/^\.{1,2}\//.test(especificador) && contexto.parentURL?.startsWith('file:') && !contexto.parentURL.includes('/node_modules/')) {
      const url = new URL(especificador, contexto.parentURL)
      if (!existsSync(fileURLToPath(url)) && existsSync(`${fileURLToPath(url)}.js`)) return siguiente(`${especificador}.js`, contexto)
    }
    return siguiente(especificador, contexto)
  },
})
