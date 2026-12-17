import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { SessionProvider } from './lib/session'
import { applyBackdrop, storedBackdrop } from './lib/backdrops'
import { applyBoard, storedBoardStyle } from './lib/boards'
import { applyChoice, storedChoice } from './lib/theme'
import { unlockAudio } from './lib/sound'
import './tokens.css'
import './styles.css'
import './lib/boards.css'

// The chosen theme, board and background are set before the first render, so
// the page never flashes the system theme or a default first.
applyChoice(document.documentElement, storedChoice())
applyBoard(document.documentElement, storedBoardStyle())
applyBackdrop(document.documentElement, storedBackdrop())
// Browsers allow sound only after the first click or key press.
unlockAudio()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <App />
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
)
