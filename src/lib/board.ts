import type { CSSProperties } from 'react'
import type { PieceRenderObject } from 'react-chessboard'
import { pieceRender } from './pieces'

// The board's look from CSS variables: tokens.css gives the black-and-white
// greys, the player shell (shell/shell.css) its own board colours. The same
// in both themes; coordinates take the other square's colour.

export const boardLook: {
  boardStyle: CSSProperties
  lightSquareStyle: CSSProperties
  darkSquareStyle: CSSProperties
  lightSquareNotationStyle: CSSProperties
  darkSquareNotationStyle: CSSProperties
  dropSquareStyle: CSSProperties
  pieces: PieceRenderObject
} = {
  boardStyle: { borderRadius: 'var(--board-radius, var(--radius-md))', overflow: 'hidden', boxShadow: 'var(--board-shadow, 0 0 0 1px var(--color-border))' },
  lightSquareStyle: { backgroundColor: 'var(--board-light)' },
  darkSquareStyle: { backgroundColor: 'var(--board-dark)' },
  lightSquareNotationStyle: { color: 'var(--board-note-on-light, #52525B)', fontWeight: 700 },
  darkSquareNotationStyle: { color: 'var(--board-note-on-dark, #FFFFFF)', fontWeight: 700 },
  dropSquareStyle: { boxShadow: 'inset 0 0 0 3px var(--board-drop, #0A0A0A)' },
  // The person's piece set (lib/pieces.ts).
  pieces: pieceRender,
}
