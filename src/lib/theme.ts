import { useEffect, useState } from 'react'

// The person's theme choice, shared by the player pages and the admin panel:
// "system" follows prefers-color-scheme (tokens.css), "light" or "dark" is
// kept in this browser and set on <html data-theme>.

export type ThemeChoice = 'system' | 'light' | 'dark'

export const THEME_KEY = 'ujr.theme'

export function readChoice(stored: string | null): ThemeChoice {
  return stored === 'light' || stored === 'dark' ? stored : 'system'
}

/** applyChoice sets or clears <html data-theme>. */
export function applyChoice(root: { dataset: DOMStringMap }, choice: ThemeChoice): void {
  if (choice === 'system') delete root.dataset.theme
  else root.dataset.theme = choice
}

/** storedChoice reads the choice kept in this browser ("system" when none or unreadable). */
export function storedChoice(): ThemeChoice {
  try {
    return readChoice(localStorage.getItem(THEME_KEY))
  } catch {
    return 'system'
  }
}

export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(storedChoice)
  useEffect(() => applyChoice(document.documentElement, choice), [choice])
  const pick = (c: ThemeChoice) => {
    setChoice(c)
    try {
      if (c === 'system') localStorage.removeItem(THEME_KEY)
      else localStorage.setItem(THEME_KEY, c)
    } catch {
      // Private mode: the choice lasts for this page only.
    }
  }
  return { choice, pick }
}

export const themeChoices: { key: ThemeChoice; label: string }[] = [
  { key: 'system', label: 'სისტემა' },
  { key: 'light', label: 'ღია' },
  { key: 'dark', label: 'მუქი' },
]
