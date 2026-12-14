import { useSyncExternalStore } from 'react'

// The person's board style, kept in this browser like the theme and the
// piece set (OPEN-W01). It is set on <html data-board> before the first
// render (main.tsx); lib/boards.css turns it into the --board-* colours and,
// for the photo boards, a background image. "sand" is the Chessing look and
// the default, so it sets no attribute. Licenses: src/assets/boards/README.md.

export type BoardStyle = 'sand' | 'green' | 'blue' | 'wood' | 'marble' | 'maple' | 'leather'

export const BOARD_KEY = 'ujr.board'

/** boardStyles in menu order; light and dark draw the swatch in the menu. */
export const boardStyles: { key: BoardStyle; label: string; light: string; dark: string; photo?: boolean }[] = [
  { key: 'sand', label: 'ქვიშა', light: '#E4D6BB', dark: '#957950' },
  { key: 'green', label: 'მწვანე', light: '#EEEED2', dark: '#769656' },
  { key: 'blue', label: 'ცისფერი', light: '#DEE3E6', dark: '#8CA2AD' },
  { key: 'wood', label: 'ხე', light: '#AA8759', dark: '#967148', photo: true },
  { key: 'marble', label: 'მარმარილო', light: '#778D76', dark: '#6E846E', photo: true },
  { key: 'maple', label: 'ნეკერჩხალი', light: '#D1A475', dark: '#C68F5E', photo: true },
  { key: 'leather', label: 'ტყავი', light: '#C9B686', dark: '#C4A252', photo: true },
]

/** boardCredit names the authors and license of the photo boards (Legal page). */
export const boardCredit = 'დაფების ფოტოები: lichess.org-ის ავტორები (AGPLv3+).'

export function readBoardStyle(stored: string | null): BoardStyle {
  return boardStyles.find((b) => b.key === stored)?.key ?? 'sand'
}

/** applyBoard sets or clears <html data-board>. */
export function applyBoard(root: { dataset: DOMStringMap }, style: BoardStyle): void {
  if (style === 'sand') delete root.dataset.board
  else root.dataset.board = style
}

/** storedBoardStyle reads the style kept in this browser ("sand" when none or unreadable). */
export function storedBoardStyle(): BoardStyle {
  try {
    return readBoardStyle(localStorage.getItem(BOARD_KEY))
  } catch {
    return 'sand'
  }
}

let current: BoardStyle | undefined
const listeners = new Set<() => void>()

function snapshot(): BoardStyle {
  current ??= storedBoardStyle()
  return current
}

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  // Another tab changed the choice.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== BOARD_KEY) return
    current = readBoardStyle(e.newValue)
    applyBoard(document.documentElement, current)
    onChange()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onStorage)
  }
}

export function pickBoardStyle(style: BoardStyle) {
  current = style
  applyBoard(document.documentElement, style)
  try {
    if (style === 'sand') localStorage.removeItem(BOARD_KEY)
    else localStorage.setItem(BOARD_KEY, style)
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  listeners.forEach((l) => l())
}

export function useBoardStyle() {
  const style = useSyncExternalStore(subscribe, snapshot, () => 'sand' as BoardStyle)
  return { style, pick: pickBoardStyle }
}
