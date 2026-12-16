import { categories } from './labels'
import { byKey } from './pools'
import type { Card, GameRating, GameRow, GamesFilter, PlayerTournament, PoolRank, Rating } from './reads'

// Pure helpers for the player profile (/player/:handle and its tabs).
// Projections serves the record per pool and colour (card.records), each
// game's rating change and the pool ranks; Rating serves the rating history.
// A Gateway older than 2026-12-13 serves none of these, so every helper that
// reads them says when the data is missing and the page falls back to
// counting the games it has loaded (and says how many).
// Server-side reads still missing are listed in docs/profile-backend-backlog.md.

export const POOLS = ['RATING_POOL_BULLET', 'RATING_POOL_BLITZ', 'RATING_POOL_RAPID'] as const
export type PoolId = (typeof POOLS)[number]

export const poolName: Record<PoolId, string> = {
  RATING_POOL_BULLET: 'Bullet',
  RATING_POOL_BLITZ: 'Blitz',
  RATING_POOL_RAPID: 'Rapid',
}

/** poolShort is the pool as the Gateway's filters name it ("BLITZ"). */
export const poolShort = (p: PoolId) => p.replace('RATING_POOL_', '') as NonNullable<GamesFilter['rating_pool']>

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

const colorOf: Record<Side, string | undefined> = { all: undefined, white: 'COLOR_WHITE', black: 'COLOR_BLACK' }
const unset = (v: string | undefined) => !v || v.endsWith('_UNSPECIFIED')

/**
 * recordOf is the exact record for a pool (or every game) and a colour (or
 * both) from card.records. Only cells with games are listed, so a missing
 * cell is a zero record. undefined means the Gateway serves no records
 * (older build): count from loaded games then.
 */
export function recordOf(card: Card, pool?: PoolId, side: Side = 'all'): Tally | undefined {
  const all = fromRecord(card.record)
  if (!card.records) {
    if (all.games === 0) return emptyTally()
    return !pool && side === 'all' ? all : undefined
  }
  const row = card.records.find((r) => (pool ? r.pool === pool : unset(r.pool)) && (side === 'all' ? unset(r.color) : r.color === colorOf[side]))
  return row ? fromRecord(row) : !pool && side === 'all' ? all : emptyTally()
}

/** rankOf is the pool rank; only ESTABLISHED ratings have one. */
export const rankOf = (card: Card, pool: PoolId): PoolRank | undefined => card.pool_ranks?.find((r) => r.pool === pool)

/** ratingBefore is the rating a player took into a rated game (after minus change). */
export const ratingBefore = (r: GameRating | undefined): number | undefined =>
  r?.display_rating ? r.display_rating - Number(r.display_delta ?? 0) : undefined

/** lastChange is the rating change of the newest rated game in the pool among the given games. */
export function lastChange(games: GameRow[], pool: PoolId): number | undefined {
  const g = games.find((x) => poolOfGame(x) === pool && x.rating?.display_rating)
  return g ? Number(g.rating?.display_delta ?? 0) : undefined
}

/** signed is "+8", "−12" or "0". */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')

export const RANGES = ['1m', '3m', '1y', 'all'] as const
export type Range = (typeof RANGES)[number]
export const rangeName: Record<Range, string> = { '1m': '30 დღე', '3m': '90 დღე', '1y': '1 წელი', all: 'ყველა' }

/** rangeSince is the first instant of a chart range, RFC 3339 ("" for all). */
export function rangeSince(r: Range, now = Date.now()): string {
  const days = r === '1m' ? 30 : r === '3m' ? 90 : r === '1y' ? 365 : 0
  return days ? new Date(now - days * 86_400_000).toISOString() : ''
}

/** halfPoints is a score kept in half points as text: 7 → "3½", 2 → "1", 1 → "½". */
export function halfPoints(h: number | undefined): string {
  const n = Number(h ?? 0)
  const whole = Math.floor(n / 2)
  return n % 2 ? (whole ? `${whole}½` : '½') : String(whole)
}

/** placeText is a place, shared places as "3–5". */
export const placeText = (place?: number, to?: number) => (place ? `${place}${to && to !== place ? `–${to}` : ''}` : '')

const entryNote: Record<string, string> = { ENTRY_STATUS_WITHDRAWN: 'გამოეთიშა', ENTRY_STATUS_DISQUALIFIED: 'დისკვალიფიცირებული' }
const statusNote: Record<string, string> = {
  TOURNAMENT_STATUS_REGISTRATION_OPEN: 'რეგისტრაცია ღიაა',
  TOURNAMENT_STATUS_REGISTRATION_CLOSED: 'მალე დაიწყება',
  TOURNAMENT_STATUS_RUNNING: 'მიმდინარე',
  TOURNAMENT_STATUS_ON_HOLD: 'შეჩერებული',
  TOURNAMENT_STATUS_COMPLETED: 'დასრულდა',
  TOURNAMENT_STATUS_CANCELLED: 'გაუქმდა',
}

/**
 * tourLine is one tournament the player entered, as a short line:
 * "Masters · 3–4 / 32 ადგილი · 4½ ქულა" once a round has closed, the
 * tournament's state before that, and a note for a withdrawal or a
 * disqualification. The narrow Overview column leaves the category out.
 */
export function tourLine(t: PlayerTournament, withCategory = true): string {
  const parts = [withCategory ? (categories[t.category ?? ''] ?? '') : '']
  if (t.status === 'TOURNAMENT_STATUS_CANCELLED') parts.push(statusNote[t.status])
  else if (t.after_round && t.place) {
    parts.push(`${placeText(t.place, t.place_to)}${t.players ? ` / ${t.players}` : ''} ადგილი`)
    parts.push(`${halfPoints(t.points_half)} ქულა`)
    if (!t.final) parts.push(`${t.after_round} ტურის შემდეგ`)
  } else if (statusNote[t.status ?? '']) parts.push(statusNote[t.status ?? ''])
  if (entryNote[t.entry_status ?? '']) parts.push(entryNote[t.entry_status ?? ''])
  return parts.filter(Boolean).join(' · ')
}

/**
 * matches says a game passes a filter the way Projections applies it: the
 * pool is the game's time-control category, the outcome and colour are the
 * player's, rated and origin as stored. The Games tab runs it over every
 * page too, which changes nothing for a Gateway that filtered already and
 * filters the loaded games for one that does not.
 */
export function matches(g: GameRow, f: GamesFilter): boolean {
  if (f.rating_pool && poolOfGame(g) !== `RATING_POOL_${f.rating_pool}`) return false
  if (f.outcome && g.outcome !== f.outcome) return false
  if (f.color && g.color !== `COLOR_${f.color}`) return false
  if (f.origin_type && (g.origin_type ?? 'ORIGIN_TYPE_FRIENDLY') !== `ORIGIN_TYPE_${f.origin_type}`) return false
  if (f.rated !== undefined && !!g.rated !== f.rated) return false
  if (f.tournament_id && g.tournament_id !== f.tournament_id) return false
  if (f.opponent_id && g.opponent?.player_id !== f.opponent_id) return false
  return true
}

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

/** A compact day-month-year date in Tbilisi time, independent of browser locale data. */
export function shortDate(iso?: string): string {
  if (!iso) return ''
  const value = new Date(iso)
  if (Number.isNaN(value.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tbilisi', day: '2-digit', month: '2-digit', year: 'numeric',
  }).formatToParts(value)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? ''
  return `${part('day')}.${part('month')}.${part('year')}`
}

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
 * win, 0 for a draw, −1 for a loss, starting at 0. The stats chart falls
 * back to it when the Gateway serves no rating history.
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
