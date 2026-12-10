import type { CSSProperties } from 'react'

// The board's black-and-white look (tokens.css --board-light/--board-dark),
// the same in both themes. Coordinates keep 4.5:1 on their squares.

export const boardLook: {
  boardStyle: CSSProperties
  lightSquareStyle: CSSProperties
  darkSquareStyle: CSSProperties
  lightSquareNotationStyle: CSSProperties
  darkSquareNotationStyle: CSSProperties
  dropSquareStyle: CSSProperties
} = {
  boardStyle: { borderRadius: 'var(--radius-md)', overflow: 'hidden', boxShadow: '0 0 0 1px var(--color-border)' },
  lightSquareStyle: { backgroundColor: 'var(--board-light)' },
  darkSquareStyle: { backgroundColor: 'var(--board-dark)' },
  lightSquareNotationStyle: { color: '#52525B', fontWeight: 600 },
  darkSquareNotationStyle: { color: '#FFFFFF', fontWeight: 600 },
  dropSquareStyle: { boxShadow: 'inset 0 0 0 3px #0A0A0A' },
}
