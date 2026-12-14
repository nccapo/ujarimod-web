import { useSyncExternalStore } from 'react'

// The person's page background, kept in this browser like the theme, the
// piece set and the board (OPEN-W01). Players pick only from this list: there
// is no upload and no image address, and an unknown stored value falls back
// to marble. It is set on <html data-backdrop> before the first render
// (main.tsx); shell.css draws it behind the player pages. "marble" is the
// Chessing look and the default, so it sets no attribute.
// Licenses: src/assets/backdrop/README.md.

export type Backdrop = 'marble' | 'walnut' | 'leather' | 'cloth' | 'linen' | 'kazbegi' | 'ushguli' | 'tbilisi' | 'plain'

export const BACKDROP_KEY = 'ujr.backdrop'

/** backdrops in menu order; a photo shows its credit under the menu. */
export const backdrops: { key: Backdrop; label: string; photo?: boolean }[] = [
  { key: 'marble', label: 'მარმარილო' },
  { key: 'walnut', label: 'კაკალი' },
  { key: 'leather', label: 'ტყავი' },
  { key: 'cloth', label: 'მაუდი' },
  { key: 'linen', label: 'ტილო' },
  { key: 'kazbegi', label: 'ყაზბეგი', photo: true },
  { key: 'ushguli', label: 'უშგული', photo: true },
  { key: 'tbilisi', label: 'თბილისი', photo: true },
  { key: 'plain', label: 'უბრალო' },
]

/** backdropCredit names where the backgrounds come from (menu and footer). */
export const backdropCredit =
  'ფონები: ambientCG (CC0); ფოტოები Wikimedia Commons-იდან — Kober (საჯარო დომენი), Maesi64 და Thyrome (CC0).'

export function readBackdrop(stored: string | null): Backdrop {
  return backdrops.find((b) => b.key === stored)?.key ?? 'marble'
}

/** applyBackdrop sets or clears <html data-backdrop>. */
export function applyBackdrop(root: { dataset: DOMStringMap }, backdrop: Backdrop): void {
  if (backdrop === 'marble') delete root.dataset.backdrop
  else root.dataset.backdrop = backdrop
}

/** storedBackdrop reads the background kept in this browser ("marble" when none or unreadable). */
export function storedBackdrop(): Backdrop {
  try {
    return readBackdrop(localStorage.getItem(BACKDROP_KEY))
  } catch {
    return 'marble'
  }
}

let current: Backdrop | undefined
const listeners = new Set<() => void>()

function snapshot(): Backdrop {
  current ??= storedBackdrop()
  return current
}

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  // Another tab changed the choice.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== BACKDROP_KEY) return
    current = readBackdrop(e.newValue)
    applyBackdrop(document.documentElement, current)
    onChange()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onStorage)
  }
}

export function pickBackdrop(backdrop: Backdrop) {
  current = backdrop
  applyBackdrop(document.documentElement, backdrop)
  try {
    if (backdrop === 'marble') localStorage.removeItem(BACKDROP_KEY)
    else localStorage.setItem(BACKDROP_KEY, backdrop)
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  listeners.forEach((l) => l())
}

export function useBackdrop() {
  const backdrop = useSyncExternalStore(subscribe, snapshot, () => 'marble' as Backdrop)
  return { backdrop, pick: pickBackdrop }
}
