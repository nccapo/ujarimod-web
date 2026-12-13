import { createElement, useSyncExternalStore, type CSSProperties } from 'react'
import type { PieceRenderObject } from 'react-chessboard'

// The person's piece set, kept in this browser like the theme (OPEN-W01:
// a trial of free sets before the final style is chosen). Licenses and
// sources: src/assets/pieces/README.md. "cburnett" is the drawing
// react-chessboard ships, so it stays the default look.

export type PieceSet = 'cburnett' | 'fantasy'

export const PIECES_KEY = 'ujr.pieces'

export const pieceSets: { key: PieceSet; label: string }[] = [
  { key: 'cburnett', label: 'კლასიკური' },
  { key: 'fantasy', label: 'ფანტაზია' },
]

/** pieceCredit names each set's author and license, shown with the choice. */
export const pieceCredit = 'ფიგურები: Colin M.L. Burnett (BSD), Maurizio Monge (MIT).'

export const pieceCodes = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'] as const

const files = import.meta.glob<string>('../assets/pieces/*/*.svg', { eager: true, query: '?url', import: 'default' })

/** pieceUrl is the served address of one piece's SVG. */
export function pieceUrl(set: PieceSet, code: string): string | undefined {
  return files[`../assets/pieces/${set}/${code}.svg`]
}

export function readPieceSet(stored: string | null): PieceSet {
  return stored === 'fantasy' ? 'fantasy' : 'cburnett'
}

function storedPieceSet(): PieceSet {
  try {
    return readPieceSet(localStorage.getItem(PIECES_KEY))
  } catch {
    return 'cburnett'
  }
}

let current: PieceSet | undefined
const listeners = new Set<() => void>()

function snapshot(): PieceSet {
  current ??= storedPieceSet()
  return current
}

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  // Another tab changed the choice.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== PIECES_KEY) return
    current = readPieceSet(e.newValue)
    onChange()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onStorage)
  }
}

export function pickPieceSet(set: PieceSet) {
  current = set
  try {
    if (set === 'cburnett') localStorage.removeItem(PIECES_KEY)
    else localStorage.setItem(PIECES_KEY, set)
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  listeners.forEach((l) => l())
}

export function usePieceSet() {
  const set = useSyncExternalStore(subscribe, snapshot, () => 'cburnett' as PieceSet)
  return { set, pick: pickPieceSet }
}

const imgStyle: CSSProperties = { display: 'block', width: '100%', height: '100%', pointerEvents: 'none', userSelect: 'none' }

function PieceImage({ code, svgStyle }: { code: string; svgStyle?: CSSProperties }) {
  const { set } = usePieceSet()
  return createElement('img', { src: pieceUrl(set, code), alt: '', draggable: false, style: { ...imgStyle, ...svgStyle } })
}

/** pieceRender draws every piece from the chosen set; it follows a change at once. */
export const pieceRender: PieceRenderObject = Object.fromEntries(
  pieceCodes.map((code) => [code, (props?: { svgStyle?: CSSProperties }) => createElement(PieceImage, { code, svgStyle: props?.svgStyle })]),
)
