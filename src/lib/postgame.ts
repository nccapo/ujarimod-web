import { poolLabel, type Color } from './chess'
import { byKey, poolKey, type Pool } from './pools'
import type { GameRow } from './reads'
import { pgnResult, type GameRecord } from './pgn'

/** Use the authoritative record as soon as it is available; projections can lag. */
export function resultDetails(record: GameRecord | null, color: Color | '', row: Pick<GameRow, 'outcome' | 'termination'> | null, playerId?: string) {
  const side = color || (playerId && record?.white_player_id === playerId ? 'COLOR_WHITE' : playerId && record?.black_player_id === playerId ? 'COLOR_BLACK' : '')
  const result = record?.result ?? ''
  const outcome = result === 'GAME_RESULT_DRAW' ? 'DRAW'
    : side && (result === 'GAME_RESULT_WHITE_WIN' || result === 'GAME_RESULT_BLACK_WIN')
      ? ((result === 'GAME_RESULT_WHITE_WIN') === (side === 'COLOR_WHITE') ? 'WIN' : 'LOSS')
      : row?.outcome ?? ''
  const inferred = outcome === 'DRAW' ? 'GAME_RESULT_DRAW' : side && (outcome === 'WIN' || outcome === 'LOSS')
    ? ((outcome === 'WIN') === (side === 'COLOR_WHITE') ? 'GAME_RESULT_WHITE_WIN' : 'GAME_RESULT_BLACK_WIN') : ''
  return { outcome, score: pgnResult[result] ?? pgnResult[inferred] ?? '', termination: record?.termination || row?.termination || '' }
}

// Pure helpers for the finished-game parts of /game/:id: the rating line
// under the result, how long to wait for it, the one-tap "play again" and
// where the analysis and review pages go back to.

/** Row is what the result needs from the player's player.games row. */
export type Row = Pick<GameRow, 'rated' | 'rating' | 'time_control'>

/**
 * RatingLine is what the result shows about the rating:
 * none (casual or aborted game, or nothing known), pending (the rated
 * change has not reached Projections yet), late (it still had not when the
 * page stopped asking) or the change itself.
 */
export type RatingLine =
  | { kind: 'none' }
  | { kind: 'pending' }
  | { kind: 'late' }
  | { kind: 'change'; delta: number; deltaText: string; tone: 'win' | 'loss' | 'neutral'; after: number; afterText: string; provisional: boolean }

export type RatingLineOptions = {
  /** The game was aborted: no rating change, ever. */
  aborted?: boolean
  /** The page is still re-reading player.games. */
  waiting?: boolean
  /** The player's rating in the game's pool is provisional (shown as 1503?). */
  provisional?: boolean
  /** Rated or casual as the lobby remembered it, for before the row arrives. */
  ratedHint?: boolean
}

/** deltaText is "+165", "−12" (a real minus sign) or "±0". */
export const deltaText = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0')

/**
 * ratingLine decides the rating line from the player's row. protojson leaves
 * out false, so a casual game's row has no `rated`; a rated game's row has
 * no `rating` until Rating's update reaches Projections.
 */
export function ratingLine(row: Row | null | undefined, o: RatingLineOptions = {}): RatingLine {
  if (o.aborted) return { kind: 'none' }
  if (!row) return o.ratedHint === false || !o.waiting ? { kind: 'none' } : { kind: 'pending' }
  if (!row.rated) return { kind: 'none' }
  const after = Number(row.rating?.display_rating ?? 0)
  if (!after) return o.waiting ? { kind: 'pending' } : { kind: 'late' }
  const delta = Number(row.rating?.display_delta ?? 0)
  return {
    kind: 'change',
    delta,
    deltaText: deltaText(delta),
    tone: delta > 0 ? 'win' : delta < 0 ? 'loss' : 'neutral',
    after,
    afterText: `${after}${o.provisional ? '?' : ''}`,
    provisional: !!o.provisional,
  }
}

/** settled: the row is there and, for a rated game, so is its rating; no need to read again. */
export const settled = (row: Row | null | undefined) => !!row && (!row.rated || !!row.rating?.display_rating)

/** RESULT_WAIT_MS bounds how long the page re-reads player.games for the result and rating. */
export const RESULT_WAIT_MS = 20_000

/** retryDelay is the pause before re-read n (0-based): quick at first, then every 2 s. */
export const retryDelay = (n: number) => (n < 5 ? 700 : 2000)

/** StoredPool is the pool the lobby remembers for a game (matchmaking's Pool, int64 as strings). */
export type StoredPool = { initial_ms?: string | number; increment_ms?: string | number; rated?: boolean }

/** Again is what "play again" queues for: the same pool, rated or casual as before. */
export type Again = { pool: Pool; rated: boolean; label: string }

/**
 * againOf is the game's pool and rated choice: from the player.games row
 * once it is there, else from what the lobby stored when the game was
 * found. Undefined for a time control the lobby does not offer.
 */
export function againOf(row: Row | null | undefined, stored?: StoredPool): Again | undefined {
  const src = row?.time_control?.initial_ms ? { ...row.time_control, rated: !!row.rated } : stored
  if (!src?.initial_ms) return undefined
  const pool = byKey(poolKey({ initial_ms: Number(src.initial_ms), increment_ms: Number(src.increment_ms ?? 0) }))
  if (!pool) return undefined
  return { pool, rated: !!src.rated, label: poolLabel(pool.initial_ms, pool.increment_ms) }
}

/** BackState is the router state the game page sends with its analysis and review links. */
export type BackState = { fromGame?: string }

/** GameState is the router state of a /game/:id entry: resultClosed keeps the result card shut on the way back. */
export type GameState = { resultClosed?: boolean }

/**
 * backTarget is where the analysis and review pages go back to: one step
 * back in history when the game page opened them (so Back and ← agree),
 * else the game page for one of its players, else the public record (the
 * Gateway shows a game's board only to its players).
 */
export function backTarget(id: string, state: unknown, me: string | undefined, players: string[]): -1 | string {
  if ((state as BackState | null)?.fromGame === id) return -1
  return me && players.includes(me) ? `/game/${id}` : `/game/${id}/moves`
}
