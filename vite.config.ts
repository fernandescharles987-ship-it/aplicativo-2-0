import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Versão desta compilação. Vai embutida no código (__APP_VERSION__) e
 * publicada em version.json ao lado do index.html. A app compara as
 * duas e, se houver versão nova publicada, recarrega uma vez sozinha
 * — para o telemóvel não ficar preso num bundle antigo em cache
 * (GitHub Pages/Safari guardam o index.html durante minutos).
 */
const APP_VERSION = new Date().toISOString()

function versionFile(): Plugin {
  return {
    name: 'app-version-file',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: APP_VERSION }),
      })
    },
  }
}

// Base configurável: por omissão '/' (localhost/Hostinger), ou VITE_BASE.
// Modo «pages» (npm run build:pages) usa a subpasta do GitHub Pages.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  return {
    plugins: [react(), versionFile()],
    define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
    base: mode === 'pages' ? '/aplicativo-2-0/' : env.VITE_BASE || '/',
    server: { host: '0.0.0.0', port: 5174 },
    preview: { host: '0.0.0.0', port: 4174 },
  }
})
