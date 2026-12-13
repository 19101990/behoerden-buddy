import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import '@fontsource-variable/figtree'
import './styles.css'
import { registerServiceWorker } from './updates'

// The service worker exists only in the build: during development it would
// keep serving old files.
if (import.meta.env.PROD) registerServiceWorker().catch(() => {})

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
