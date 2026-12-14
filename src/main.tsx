import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { startVersionCheck } from './lib/version'
import './index.css'

// Se houver versão nova publicada, recarrega uma vez sozinho
// (o telemóvel não fica preso em código antigo em cache).
startVersionCheck()

// PWA: instalável no ecrã principal; service worker conservador
// (rede primeiro na navegação — nunca prende código antigo).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      /* sem service worker a app funciona na mesma */
    })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
