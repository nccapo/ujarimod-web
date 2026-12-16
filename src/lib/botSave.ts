import { levels, outcome, play, type Played, type Side } from './bot'

// A bot game in progress, kept in this browser so that a reload, a closed
// tab or a click on another page does not lose it. Only the moves are kept
// (as UCI); the positions and SAN are rebuilt by replaying them with
// chess.js, so a value that does not replay to a legal, unfinished game is
// thrown away rather than trusted.

export const GAME_KEY = 'ujr.bot.game'

/** The stored format. Bump v when it changes: an older value is ignored. */
type Stored = { v: 1; level: number; me: Side; moves: string[]; started: string }

/** SavedGame is a game in progress as the page needs it to carry on. */
export type SavedGame = { level: number; me: Side; moves: Played[]; started: Date }

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** The most plies a stored game may have; a longer value is not a real game. */
const MAX_PLIES = 1200

/** encodeGame is the stored form of a game in progress. */
export function encodeGame(g: SavedGame): string {
  const s: Stored = { v: 1, level: g.level, me: g.me, moves: g.moves.map((m) => m.uci), started: g.started.toISOString() }
  return JSON.stringify(s)
}

/**
 * readSavedGame rebuilds a stored game, or returns null when there is none
 * or the value is unreadable, of another format, illegal, or already over.
 */
export function readSavedGame(raw: string | null): SavedGame | null {
  if (!raw) return null
  let s: unknown
  try {
    s = JSON.parse(raw)
  } catch {
    return null
  }
  if (!s || typeof s !== 'object') return null
  const o = s as Record<string, unknown>
  if (o.v !== 1) return null
  if (typeof o.level !== 'number' || !levels.some((l) => l.level === o.level)) return null
  if (o.me !== 'white' && o.me !== 'black') return null
  if (typeof o.started !== 'string') return null
  const started = new Date(o.started)
  if (Number.isNaN(started.getTime())) return null
  if (!Array.isArray(o.moves) || o.moves.length === 0 || o.moves.length > MAX_PLIES) return null
  let moves: Played[] = []
  for (const uci of o.moves) {
    if (typeof uci !== 'string') return null
    const next = play(moves, uci)
    if (!next) return null
    moves = next
  }
  if (outcome(moves)) return null
  return { level: o.level, me: o.me, moves, started }
}

const browser = (): Store | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage)

/** storedGame is the game kept in this browser, if any; an unusable value is removed. */
export function storedGame(store: Store | undefined = browser()): SavedGame | null {
  try {
    const raw = store?.getItem(GAME_KEY) ?? null
    const g = readSavedGame(raw)
    if (raw !== null && !g) store?.removeItem(GAME_KEY)
    return g
  } catch {
    return null
  }
}

/** saveGame keeps a game in progress; a game with no moves is nothing to keep. */
export function saveGame(g: SavedGame, store: Store | undefined = browser()): void {
  try {
    if (g.moves.length === 0) store?.removeItem(GAME_KEY)
    else store?.setItem(GAME_KEY, encodeGame(g))
  } catch {
    // Private mode or a full store: the game lasts for this page only.
  }
}

/** clearGame forgets the kept game (it ended, or the player started another). */
export function clearGame(store: Store | undefined = browser()): void {
  try {
    store?.removeItem(GAME_KEY)
  } catch {
    // Nothing kept, nothing to clear.
  }
}
