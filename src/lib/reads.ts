// Public reads for pages that work signed in (the Gateway socket) and
// signed out (the Gateway's /public/v1/ HTTP routes, launch-scope OPEN-I02 /
// V04). Both return the same protojson payloads; signed-out replies carry
// no display names.

import { errorCode, type Gateway } from './gateway'
import type { Freshness } from './freshness'
import { UUID_RE } from './deleted'

/** PlayerRef is a player on any Projections row; deleted: a closed account (empty handle, render "deleted player"). */
export type PlayerRef = { player_id: string; handle: string; display_name?: string; deleted?: boolean }
export type Rating = {
  pool: string
  status: string
  display_rating: number
  games?: number
  /** Glicko-2 rating deviation (RD). */
  deviation?: number
  last_played_at?: string
  /** Highest display rating after any game in the pool (0 while unrated). */
  peak_display_rating?: number
  /** When the peak was first reached (game time). */
  peak_at?: string
}
/** PoolRecord is one cell of the card's record: pool UNSPECIFIED = every game, color UNSPECIFIED = both colours. */
export type PoolRecord = { pool?: string; color?: string; games?: number; wins?: number; draws?: number; losses?: number }
/** PoolRank places an ESTABLISHED rating among the pool's established players. */
export type PoolRank = { pool: string; rank: number; ranked_players?: number; percentile?: number }
/** GameRating is a player's display rating after a rated game and the change it made. */
export type GameRating = { display_rating?: number; display_delta?: number }
export type RankingRow = {
  rank: number
  player: PlayerRef
  points?: number
  grand_slam_points?: number
  masters_points?: number
  open100_points?: number
  challenger_points?: number
  friendly_games?: number
}
export type Card = {
  player: PlayerRef
  ratings?: Rating[]
  record?: { games?: number; wins?: number; draws?: number; losses?: number }
  last_game_at?: string
  ranking?: RankingRow
  /** Only cells with games are listed. */
  records?: PoolRecord[]
  /** Only pools where the rating is ESTABLISHED. */
  pool_ranks?: PoolRank[]
}
export type GameRow = {
  game_id: string
  color: string
  opponent?: { player_id?: string; handle?: string; deleted?: boolean }
  outcome: string
  /** GAME_RESULT_WHITE_WIN, … */
  result?: string
  termination: string
  time_control?: { category?: string; initial_ms?: string; increment_ms?: string }
  /** ORIGIN_TYPE_FRIENDLY or ORIGIN_TYPE_TOURNAMENT. */
  origin_type?: string
  tournament_id?: string
  rated?: boolean
  /** Half-moves played. */
  ply?: number | string
  finished_at?: string
  /** The player's rating after the game; unset for casual games. */
  rating?: GameRating
  opponent_rating?: GameRating
  /** The final position; empty for games projected before it was kept. */
  final_fen?: string
}

export type CardPage = { card: Card; freshness?: Freshness }
/** total counts the games matching the filter, every page together (absent from Gateways older than 2026-12-13). */
export type GamesPage = { games: GameRow[]; next_cursor?: string; freshness?: Freshness; total?: number }

/**
 * GamesFilter narrows player.games (combined with AND). Pools and colours
 * use the Gateway's short names: rating_pool BULLET/BLITZ/RAPID, color
 * WHITE/BLACK, origin_type FRIENDLY/TOURNAMENT.
 */
export type GamesFilter = {
  rating_pool?: 'BULLET' | 'BLITZ' | 'RAPID'
  outcome?: 'WIN' | 'DRAW' | 'LOSS'
  color?: 'WHITE' | 'BLACK'
  origin_type?: 'FRIENDLY' | 'TOURNAMENT'
  rated?: boolean
  tournament_id?: string
  opponent_id?: string
}

/** HistoryPoint is the player's rating after a game (or a Tbilisi day's last game). */
export type HistoryPoint = { at: string; rating?: number; deviation?: number; display_rating: number; status?: string; game_id?: string; games?: number }
export type HistoryPage = { points: HistoryPoint[]; has_more?: boolean }
export type HistoryOptions = { since?: string; limit?: number; bucket?: 'DAY' }

/** RankingAward is one tournament award behind a player's Ranking points. */
export type RankingAward = {
  tournament_id: string
  tournament_name?: string
  category?: string
  place?: number
  place_to?: number
  points?: number
  status?: string
  reason?: string
  earned_at?: string
  expires_at?: string
}
export type RankingStanding = {
  points?: number
  grand_slam_points?: number
  masters_points?: number
  open100_points?: number
  challenger_points?: number
  next_expiry_at?: string
}
export type RankingPlayer = { standing?: RankingStanding; awards?: RankingAward[] }

/** PlayerTournament is one tournament the player entered, with their newest standing. */
export type PlayerTournament = {
  tournament_id: string
  name?: string
  category?: string
  status?: string
  time_control?: GameRow['time_control']
  rounds?: number
  starts_at?: string
  completed_at?: string
  entry_status?: string
  /** 0 until a round closes; place, points and games are 0 then too. */
  after_round?: number
  final?: boolean
  place?: number
  place_to?: number
  /** Half points: 1 point = 2. */
  points_half?: number
  games_played?: number
  players?: number
}
export type TournamentsPage = { tournaments: PlayerTournament[]; next_cursor?: string }

export type HeadToHead = { record?: Card['record']; by_pool?: PoolRecord[]; last_game_at?: string; player?: PlayerRef; opponent?: PlayerRef }
export type RankingPage = { rows: RankingRow[]; next_cursor?: string; freshness?: Freshness }

/** ReadError carries the owner's code (ERROR_CODE_NOT_FOUND, …). */
export class ReadError extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

export type Reader = {
  card(handle: string): Promise<CardPage>
  /** games pages the player's finished games, newest first (limit 1–50, default 20). */
  games(card: Card, cursor?: string, limit?: number, filter?: GamesFilter): Promise<GamesPage>
  search(prefix: string): Promise<PlayerRef[]>
  ranking(cursor?: string, limit?: number): Promise<RankingPage>
  /** ratingHistory is the rating after each rated game in one pool, oldest first. */
  ratingHistory(card: Card, pool: NonNullable<GamesFilter['rating_pool']>, opts?: HistoryOptions): Promise<HistoryPage>
  /** playerRanking is Rating's ranking.player: points and, with history, the awards. */
  playerRanking(card: Card, includeHistory: boolean): Promise<RankingPlayer>
  /** tournaments pages the tournaments the player entered, newest start first (limit ≤ 50). */
  tournaments(card: Card, cursor?: string, limit?: number): Promise<TournamentsPage>
  /** headToHead is the record of player against opponent; the socket only (it is about the viewer). */
  headToHead?(playerId: string, opponentId: string): Promise<HeadToHead>
}

/** unsupported says the Gateway does not know the read yet (a build older than the request). */
export const unsupported = (e: unknown) => e instanceof ReadError && (e.code === 'UNKNOWN_TYPE' || e.code === 'HTTP_404' || e.code === 'HTTP_405')

/** filterParams is a filter as the Gateway's parameters; rated is "true"/"false" on the public routes. */
export function filterParams(f: GamesFilter = {}): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '') out[k] = String(v)
  return out
}

/** socketReader reads through a signed-in Gateway socket. */
export function socketReader(gw: Gateway): Reader {
  const ask = async <T,>(m: Record<string, unknown> & { type: string }): Promise<T> => {
    const r = await gw.request(m)
    const c = errorCode(r)
    if (c) throw new ReadError(c)
    return (r.payload ?? {}) as T
  }
  return {
    // An account id (a deleted player's profile is reachable only by id) asks by player_id.
    card: (handle) => ask<CardPage>(UUID_RE.test(handle) ? { type: 'player.get', player_id: handle.toLowerCase() } : { type: 'player.get', handle }),
    games: (card, cursor, limit = 20, filter = {}) =>
      ask<GamesPage>({ type: 'player.games', player_id: card.player.player_id, limit, ...(cursor ? { cursor } : {}), ...filter }).then((p) => ({ ...p, games: p.games ?? [] })),
    search: (prefix) => ask<{ players?: PlayerRef[] }>({ type: 'player.search', prefix }).then((p) => p.players ?? []),
    ranking: (cursor, limit = 50) =>
      ask<RankingPage>({ type: 'ranking.get', limit, ...(cursor ? { cursor } : {}) }).then((p) => ({ ...p, rows: p.rows ?? [] })),
    ratingHistory: (card, pool, opts = {}) =>
      ask<HistoryPage>({ type: 'rating.history', player_id: card.player.player_id, rating_pool: pool, ...opts }).then((p) => ({ ...p, points: p.points ?? [] })),
    playerRanking: (card, includeHistory) => ask<RankingPlayer>({ type: 'ranking.player', player_id: card.player.player_id, include_history: includeHistory }),
    tournaments: (card, cursor, limit = 20) =>
      ask<TournamentsPage>({ type: 'tournament.player-history', player_id: card.player.player_id, limit, ...(cursor ? { cursor } : {}) }).then((p) => ({
        ...p,
        tournaments: p.tournaments ?? [],
      })),
    headToHead: (playerId, opponentId) => ask<HeadToHead>({ type: 'player.head-to-head', player_id: playerId, opponent_id: opponentId }),
  }
}

async function get<T>(path: string, params: Record<string, string | undefined> = {}): Promise<T> {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v)
  const url = `/public/v1/${path}${q.size ? `?${q}` : ''}`
  let res: Response
  try {
    res = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'omit' })
  } catch {
    throw new ReadError('DEPENDENCY_UNAVAILABLE')
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) throw new ReadError(String(body.code ?? `HTTP_${res.status}`))
  return body as T
}

/** publicReader reads without signing in. */
export const publicReader: Reader = {
  card: (handle) => get<CardPage>(`players/${encodeURIComponent(handle)}`),
  games: (card, cursor, limit, filter) =>
    get<GamesPage>(`players/${encodeURIComponent(card.player.handle)}/games`, { cursor, limit: limit ? String(limit) : undefined, ...filterParams(filter) }).then((p) => ({
      ...p,
      games: p.games ?? [],
    })),
  search: (prefix) => get<{ players?: PlayerRef[] }>('players', { prefix }).then((p) => p.players ?? []),
  ranking: (cursor, limit = 50) => get<RankingPage>('ranking', { cursor, limit: String(limit) }).then((p) => ({ ...p, rows: p.rows ?? [] })),
  ratingHistory: (card, pool, opts = {}) =>
    get<HistoryPage>(`players/${encodeURIComponent(card.player.handle)}/ratings/${pool.toLowerCase()}/history`, {
      since: opts.since,
      limit: opts.limit ? String(opts.limit) : undefined,
      bucket: opts.bucket?.toLowerCase(),
    }).then((p) => ({ ...p, points: p.points ?? [] })),
  playerRanking: (card, includeHistory) =>
    get<RankingPlayer>(`players/${encodeURIComponent(card.player.handle)}/ranking`, { include_history: includeHistory ? 'true' : undefined }),
  tournaments: (card, cursor, limit = 20) =>
    get<TournamentsPage>(`players/${encodeURIComponent(card.player.handle)}/tournaments`, { cursor, limit: String(limit) }).then((p) => ({
      ...p,
      tournaments: p.tournaments ?? [],
    })),
}

/** notFound says the reply means "no such player or game". */
export const notFound = (e: unknown) => e instanceof ReadError && e.code.endsWith('NOT_FOUND')

/** validPrefix mirrors the Gateway's search bound: 2–20 of [A-Za-z0-9_]. */
export const validPrefix = (s: string) => /^[A-Za-z0-9_]{2,20}$/.test(s.trim())
