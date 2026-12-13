import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { SessionProvider } from './lib/session'
import { applyChoice, storedChoice } from './lib/theme'
import './tokens.css'
import './styles.css'

// The chosen theme is set before the first render, so the page never
// flashes the system theme first.
applyChoice(document.documentElement, storedChoice())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <App />
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
)
