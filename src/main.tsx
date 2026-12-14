import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { SessionProvider } from './lib/session'
import { applyBoard, storedBoardStyle } from './lib/boards'
import { applyChoice, storedChoice } from './lib/theme'
import './tokens.css'
import './styles.css'
import './lib/boards.css'

// The chosen theme and board are set before the first render, so the page
// never flashes the system theme or the default board first.
applyChoice(document.documentElement, storedChoice())
applyBoard(document.documentElement, storedBoardStyle())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <App />
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
)
