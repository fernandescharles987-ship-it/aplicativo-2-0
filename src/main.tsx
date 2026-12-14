import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { startVersionCheck } from './lib/version'
import './index.css'

// Se houver versão nova publicada, recarrega uma vez sozinho
// (o telemóvel não fica preso em código antigo em cache).
startVersionCheck()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
