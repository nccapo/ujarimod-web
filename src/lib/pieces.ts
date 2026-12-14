import { useSyncExternalStore } from 'react'

// The person's piece set, kept in this browser like the theme (OPEN-W01:
// a trial of free sets before the final style is chosen). Licenses and
// sources: src/assets/pieces/README.md. "cburnett" is the classic lichess
// drawing and the default look. The board draws them through CSS
// (lib/cg.ts pieceCss); other places use pieceUrl.

export type PieceSet = 'cburnett' | 'fantasy' | 'merida' | 'chessnut' | 'celtic' | 'spatial' | 'pixel'

export const PIECES_KEY = 'ujr.pieces'

/** pieceSets in menu order; credit names the set's author and license, shown with the choice. */
export const pieceSets: { key: PieceSet; label: string; credit: string }[] = [
  { key: 'cburnett', label: 'კლასიკური', credit: 'Colin M.L. Burnett (BSD)' },
  { key: 'fantasy', label: 'ფანტაზია', credit: 'Maurizio Monge (MIT)' },
  { key: 'merida', label: 'მერიდა', credit: 'Armando Hernandez Marroquin (GPLv2+)' },
  { key: 'chessnut', label: 'ჩესნატი', credit: 'Alexis Luengas (Apache 2.0)' },
  { key: 'celtic', label: 'კელტური', credit: 'Maurizio Monge (MIT)' },
  { key: 'spatial', label: 'სივრცითი', credit: 'Maurizio Monge (MIT)' },
  { key: 'pixel', label: 'პიქსელი', credit: 'therealqtpi (AGPLv3+)' },
]

/** pieceCredit names every set's author and license (Legal page). */
export const pieceCredit = `ფიგურები: ${[...new Set(pieceSets.map((s) => s.credit))].join(', ')}.`

export const pieceCodes = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'] as const

const files = import.meta.glob<string>('../assets/pieces/*/*.svg', { eager: true, query: '?url', import: 'default' })

/** pieceUrl is the served address of one piece's SVG. */
export function pieceUrl(set: PieceSet, code: string): string | undefined {
  return files[`../assets/pieces/${set}/${code}.svg`]
}

export function readPieceSet(stored: string | null): PieceSet {
  return pieceSets.find((s) => s.key === stored)?.key ?? 'cburnett'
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
