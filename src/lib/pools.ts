import { pools } from './chess'

// The time-control picker's helpers: names, groups and the player's recent
// choices (kept in this browser only; a display preference, nothing else).

export type Pool = { initial_ms: number; increment_ms: number; category: string }

export const categoryOrder = ['Bullet', 'Blitz', 'Rapid'] as const

export const poolKey = (p: Pick<Pool, 'initial_ms' | 'increment_ms'>) => `${p.initial_ms}+${p.increment_ms}`

/** timeName is "3 წთ" without increment, "3 + 2" with one. */
export function timeName(p: Pick<Pool, 'initial_ms' | 'increment_ms'>): string {
  const m = p.initial_ms / 60_000
  const s = p.increment_ms / 1000
  return s ? `${m} + ${s}` : `${m} წთ`
}

export function byKey(key: string | null | undefined): Pool | undefined {
  return pools.find((p) => poolKey(p) === key)
}

export const groups = categoryOrder.map((c) => ({ category: c, pools: pools.filter((p) => p.category === c) as Pool[] }))

export const DEFAULT_POOL = byKey('180000+2000')!
const RECENT_KEY = 'ujr.recentPools'
const RATED_KEY = 'ujr.rated'

/** remember puts a pool first in a recent list of at most three. */
export function remember(list: string[], key: string): string[] {
  return [key, ...list.filter((k) => k !== key)].slice(0, 3)
}

/** recent is the stored list, filled with defaults up to three known pools. */
export function recent(stored: string | null): Pool[] {
  let keys: string[] = []
  try {
    const v = JSON.parse(stored ?? '[]')
    if (Array.isArray(v)) keys = v.filter((k): k is string => typeof k === 'string' && !!byKey(k))
  } catch {
    keys = []
  }
  for (const d of ['180000+2000', '300000+0', '600000+0']) if (keys.length < 3 && !keys.includes(d)) keys.push(d)
  return keys.map(byKey).filter((p): p is Pool => !!p).slice(0, 3)
}

/**
 * shortestFirst puts pools in the approved list's order, shortest to longest,
 * so the time buttons stay where the player's finger expects them; the last
 * choice is shown by the selected highlight, never by moving to the front.
 */
export function shortestFirst(list: Pool[]): Pool[] {
  const at = (p: Pool) => pools.findIndex((q) => poolKey(q) === poolKey(p))
  return [...list].sort((a, b) => at(a) - at(b))
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, v: string) {
  try {
    localStorage.setItem(key, v)
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}

/** storedRecent is the recent list, newest first: [0] is the last choice. */
export const storedRecent = () => recent(read(RECENT_KEY))
/** storedShelf is the recent list for the time buttons, shortest first. */
export const storedShelf = () => shortestFirst(storedRecent())
export function storeRecent(p: Pool) {
  write(RECENT_KEY, JSON.stringify(remember(storedRecent().map(poolKey), poolKey(p))))
}
export const storedRated = () => read(RATED_KEY) !== 'false'
export const storeRated = (rated: boolean) => write(RATED_KEY, String(rated))
