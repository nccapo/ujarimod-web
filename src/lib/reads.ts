// Public reads for pages that work signed in (the Gateway socket) and
// signed out (the Gateway's /public/v1/ HTTP routes, launch-scope OPEN-I02 /
// V04). Both return the same protojson payloads; signed-out replies carry
// no display names.

import { errorCode, type Gateway } from './gateway'
import type { Freshness } from './freshness'

export type PlayerRef = { player_id: string; handle: string; display_name?: string }
export type Rating = {
  pool: string
  status: string
  display_rating: number
  games?: number
  /** Glicko-2 rating deviation (RD). */
  deviation?: number
  last_played_at?: string
}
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
}
export type GameRow = {
  game_id: string
  color: string
  opponent?: { player_id?: string; handle?: string }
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
}

export type CardPage = { card: Card; freshness?: Freshness }
export type GamesPage = { games: GameRow[]; next_cursor?: string; freshness?: Freshness }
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
  games(card: Card, cursor?: string, limit?: number): Promise<GamesPage>
  search(prefix: string): Promise<PlayerRef[]>
  ranking(cursor?: string, limit?: number): Promise<RankingPage>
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
    card: (handle) => ask<CardPage>({ type: 'player.get', handle }),
    games: (card, cursor, limit = 20) =>
      ask<GamesPage>({ type: 'player.games', player_id: card.player.player_id, limit, ...(cursor ? { cursor } : {}) }).then((p) => ({ ...p, games: p.games ?? [] })),
    search: (prefix) => ask<{ players?: PlayerRef[] }>({ type: 'player.search', prefix }).then((p) => p.players ?? []),
    ranking: (cursor, limit = 50) =>
      ask<RankingPage>({ type: 'ranking.get', limit, ...(cursor ? { cursor } : {}) }).then((p) => ({ ...p, rows: p.rows ?? [] })),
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
  games: (card, cursor, limit) =>
    get<GamesPage>(`players/${encodeURIComponent(card.player.handle)}/games`, { cursor, limit: limit ? String(limit) : undefined }).then((p) => ({ ...p, games: p.games ?? [] })),
  search: (prefix) => get<{ players?: PlayerRef[] }>('players', { prefix }).then((p) => p.players ?? []),
  ranking: (cursor, limit = 50) => get<RankingPage>('ranking', { cursor, limit: String(limit) }).then((p) => ({ ...p, rows: p.rows ?? [] })),
}

/** notFound says the reply means "no such player or game". */
export const notFound = (e: unknown) => e instanceof ReadError && e.code.endsWith('NOT_FOUND')

/** validPrefix mirrors the Gateway's search bound: 2–20 of [A-Za-z0-9_]. */
export const validPrefix = (s: string) => /^[A-Za-z0-9_]{2,20}$/.test(s.trim())
