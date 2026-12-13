import { byKey } from './pools'
import type { Card, GameRow, Rating } from './reads'

// Pure helpers for the player profile (/player/:handle and its tabs). The
// backend gives one overall W/D/L record and a paged game list; per-pool and
// per-colour numbers are counted here from the games the page has loaded,
// so the page always says how many games a number is based on.
// Missing server-side reads are listed in docs/profile-backend-backlog.md.

export const POOLS = ['RATING_POOL_BULLET', 'RATING_POOL_BLITZ', 'RATING_POOL_RAPID'] as const
export type PoolId = (typeof POOLS)[number]

export const poolName: Record<PoolId, string> = {
  RATING_POOL_BULLET: 'Bullet',
  RATING_POOL_BLITZ: 'Blitz',
  RATING_POOL_RAPID: 'Rapid',
}

/** poolSlug is the pool's part of a stats URL (/player/x/stats/blitz). */
export const poolSlug = (p: PoolId) => poolName[p].toLowerCase()
export const poolFromSlug = (s: string | undefined): PoolId | undefined => POOLS.find((p) => poolSlug(p) === s)

/** poolOfGame is a finished game's rating pool: its category, or the time control's. */
export function poolOfGame(g: Pick<GameRow, 'time_control'>): PoolId | undefined {
  const tc = g.time_control
  const named = tc?.category?.replace('TIME_CONTROL_CATEGORY_', '')
  const category = (named && named !== 'UNSPECIFIED' ? named : '') || byKey(`${Number(tc?.initial_ms ?? 0)}+${Number(tc?.increment_ms ?? 0)}`)?.category
  if (!category) return undefined
  const id = `RATING_POOL_${category.toUpperCase()}`
  return (POOLS as readonly string[]).includes(id) ? (id as PoolId) : undefined
}

/** moveCount is full moves from half-moves (ply): 1. e4 e5 is one move, 1. e4 too. */
export const moveCount = (ply: number | string | undefined) => Math.ceil(Number(ply ?? 0) / 2)

export type Tally = { games: number; wins: number; draws: number; losses: number }
export const emptyTally = (): Tally => ({ games: 0, wins: 0, draws: 0, losses: 0 })

export type Side = 'all' | 'white' | 'black'

/** tally counts results of the given games, optionally for one pool and one colour. */
export function tally(games: GameRow[], pool?: PoolId, side: Side = 'all'): Tally {
  const t = emptyTally()
  for (const g of games) {
    if (pool && poolOfGame(g) !== pool) continue
    if (side === 'white' && g.color !== 'COLOR_WHITE') continue
    if (side === 'black' && g.color !== 'COLOR_BLACK') continue
    t.games++
    if (g.outcome === 'WIN') t.wins++
    else if (g.outcome === 'DRAW') t.draws++
    else if (g.outcome === 'LOSS') t.losses++
  }
  return t
}

/** fromRecord turns the card's overall record into a tally. */
export const fromRecord = (r: Card['record']): Tally => ({
  games: Number(r?.games ?? 0),
  wins: Number(r?.wins ?? 0),
  draws: Number(r?.draws ?? 0),
  losses: Number(r?.losses ?? 0),
})

/** percent is a share with one decimal, "" when there is nothing to divide. */
export function percent(part: number, whole: number): string {
  if (!whole) return ''
  const v = Math.round((part / whole) * 1000) / 10
  return `${Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1)}%`
}

/** form is the latest results, newest first, as W / D / L letters. */
export const form = (games: GameRow[], n = 20) =>
  games.slice(0, n).map((g) => (g.outcome === 'WIN' ? 'W' : g.outcome === 'DRAW' ? 'D' : 'L'))

/** streak is the current run of the same result from the newest game. */
export function streak(games: GameRow[]): { outcome: string; length: number } | null {
  const first = games[0]?.outcome
  if (!first) return null
  let n = 0
  for (const g of games) {
    if (g.outcome !== first) break
    n++
  }
  return { outcome: first, length: n }
}

export type Opponent = { handle: string; player_id?: string; games: number; last: string }

/** opponents is the distinct recent opponents, most recent first. */
export function opponents(games: GameRow[], n = 5): Opponent[] {
  const seen = new Map<string, Opponent>()
  for (const g of games) {
    const h = g.opponent?.handle
    if (!h) continue
    const o = seen.get(h)
    if (o) o.games++
    else seen.set(h, { handle: h, player_id: g.opponent?.player_id, games: 1, last: g.finished_at ?? '' })
  }
  return [...seen.values()].slice(0, n)
}

/** headToHead is "my" score against one player from my game list. */
export function headToHead(myGames: GameRow[], theirId: string, theirHandle?: string): Tally {
  return tally(myGames.filter((g) => (g.opponent?.player_id ? g.opponent.player_id === theirId : !!theirHandle && g.opponent?.handle === theirHandle)))
}

/** ratingOf is the card's rating in a pool. */
export const ratingOf = (card: Card | null | undefined, pool: PoolId): Rating | undefined => card?.ratings?.find((r) => r.pool === pool)

export const statusLabel: Record<string, string> = {
  RATING_STATUS_ESTABLISHED: 'დამკვიდრებული',
  RATING_STATUS_PROVISIONAL: 'წინასწარი',
  RATING_STATUS_UNRATED: 'ურეიტინგო',
}

/** since is a short Georgian "N minutes/hours/days ago" (or a date for older). */
export function since(iso: string | undefined, now = Date.now()): string {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  const m = Math.max(0, Math.round((now - t) / 60_000))
  if (m < 1) return 'ახლახან'
  if (m < 60) return `${m} წუთის წინ`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} საათის წინ`
  const d = Math.round(h / 24)
  if (d < 30) return `${d} დღის წინ`
  return shortDate(iso)
}

/** shortDate is "13 დეკ. 2026" in Tbilisi time. */
export const shortDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('ka-GE', { timeZone: 'Asia/Tbilisi', day: 'numeric', month: 'short', year: 'numeric' }) : ''

/** board is a FEN's placement as 64 cells, a8 first: piece code ("wK") or "". */
export function board(fen: string | undefined): string[] {
  const cells: string[] = []
  const placement = (fen ?? '').split(' ')[0]
  for (const row of placement.split('/').slice(0, 8)) {
    for (const ch of row) {
      if (/[1-8]/.test(ch)) for (let i = 0; i < Number(ch); i++) cells.push('')
      else if (/[prnbqkPRNBQK]/.test(ch)) cells.push((ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase())
    }
  }
  if (cells.length !== 64) return Array(64).fill('')
  return cells
}

/**
 * trend is the running score of the given games, oldest first: +1 for a
 * win, 0 for a draw, −1 for a loss, starting at 0. It stands in for a
 * rating graph until Rating exposes the player's rating history.
 */
export function trend(games: GameRow[]): number[] {
  const out = [0]
  for (const g of [...games].reverse()) out.push(out[out.length - 1] + (g.outcome === 'WIN' ? 1 : g.outcome === 'LOSS' ? -1 : 0))
  return out
}

export type Details = {
  /** Average full moves per game ("" with no games). */
  avgMoves: string
  longestWinStreak: number
  rated: number
  tournament: number
  checkmateWins: number
  timeoutWins: number
  resignationWins: number
}

/** details are the counts behind the stats tab's detail list. */
export function details(games: GameRow[]): Details {
  let moves = 0
  let run = 0
  const d: Details = { avgMoves: '', longestWinStreak: 0, rated: 0, tournament: 0, checkmateWins: 0, timeoutWins: 0, resignationWins: 0 }
  for (const g of games) {
    moves += moveCount(g.ply)
    run = g.outcome === 'WIN' ? run + 1 : 0
    d.longestWinStreak = Math.max(d.longestWinStreak, run)
    if (g.rated) d.rated++
    if (g.origin_type === 'ORIGIN_TYPE_TOURNAMENT' || g.tournament_id) d.tournament++
    if (g.outcome !== 'WIN') continue
    if (g.termination === 'TERMINATION_CHECKMATE') d.checkmateWins++
    else if (g.termination === 'TERMINATION_TIMEOUT') d.timeoutWins++
    else if (g.termination === 'TERMINATION_RESIGNATION') d.resignationWins++
  }
  if (games.length) d.avgMoves = String(Math.round(moves / games.length))
  return d
}
