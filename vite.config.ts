import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Base configurável: por omissão '/' (localhost/Hostinger), ou VITE_BASE.
// Modo «pages» (npm run build:pages) usa a subpasta do GitHub Pages.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  return {
    plugins: [react()],
    base: mode === 'pages' ? '/aplicativo-2-0/' : env.VITE_BASE || '/',
    server: { host: '0.0.0.0', port: 5174 },
    preview: { host: '0.0.0.0', port: 4174 },
  }
})
