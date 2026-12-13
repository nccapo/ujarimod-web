import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Gateway } from './gateway'
import { publicReader, ReadError, socketReader, unsupported, validPrefix } from './reads'

afterEach(() => vi.unstubAllGlobals())

const reply = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

describe('publicReader', () => {
  it('reads a card by handle without credentials', async () => {
    const f = reply(200, { card: { player: { player_id: 'p', handle: 'nino' } } })
    vi.stubGlobal('fetch', f)
    const p = await publicReader.card('nino')
    expect(p.card.player.handle).toBe('nino')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/public/v1/players/nino')
    expect(init.credentials).toBe('omit')
  })
  it('pages games by handle and cursor', async () => {
    const f = reply(200, { next_cursor: 'c2' })
    vi.stubGlobal('fetch', f)
    const p = await publicReader.games({ player: { player_id: 'p', handle: 'nino' } }, 'c1')
    expect(p.games).toEqual([])
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('/public/v1/players/nino/games?cursor=c1')
  })
  it('turns an error reply into a ReadError', async () => {
    vi.stubGlobal('fetch', reply(404, { type: 'error', code: 'ERROR_CODE_NOT_FOUND' }))
    await expect(publicReader.card('ghost')).rejects.toEqual(new ReadError('ERROR_CODE_NOT_FOUND'))
  })
  it('asks the ranking with a limit', async () => {
    const f = reply(200, { rows: [{ rank: 1, player: { player_id: 'p', handle: 'nino' }, points: 10 }] })
    vi.stubGlobal('fetch', f)
    const p = await publicReader.ranking(undefined, 50)
    expect(p.rows).toHaveLength(1)
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('/public/v1/ranking?limit=50')
  })
})

it('validPrefix', () => {
  expect(validPrefix('ni')).toBe(true)
  expect(validPrefix('n')).toBe(false)
  expect(validPrefix('ni%')).toBe(false)
})

describe('profile reads (2026-12-13 Gateway)', () => {
  const card = { player: { player_id: 'p1', handle: 'nino' } }

  it('sends game filters as the public route parameters', async () => {
    const f = reply(200, { games: [], total: 0 })
    vi.stubGlobal('fetch', f)
    await publicReader.games(card, undefined, 50, { rating_pool: 'BLITZ', outcome: 'WIN', color: 'BLACK', rated: false, opponent_id: 'p2' })
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe(
      '/public/v1/players/nino/games?limit=50&rating_pool=BLITZ&outcome=WIN&color=BLACK&rated=false&opponent_id=p2',
    )
  })
  it('reads the rating history by handle and lower-case pool', async () => {
    const f = reply(200, { points: [{ at: '2026-12-01T10:00:00Z', display_rating: 1500 }], has_more: true })
    vi.stubGlobal('fetch', f)
    const h = await publicReader.ratingHistory(card, 'RAPID', { bucket: 'DAY', limit: 500, since: '2026-11-01T00:00:00Z' })
    expect(h.points).toHaveLength(1)
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('/public/v1/players/nino/ratings/rapid/history?since=2026-11-01T00%3A00%3A00Z&limit=500&bucket=day')
  })
  it('reads Ranking awards and tournaments signed out', async () => {
    const f = reply(200, {})
    vi.stubGlobal('fetch', f)
    await publicReader.playerRanking(card, true)
    const t = await publicReader.tournaments(card, 'c1', 3)
    expect(t.tournaments).toEqual([])
    const urls = f.mock.calls.map((c) => (c as unknown as [string])[0])
    expect(urls).toEqual(['/public/v1/players/nino/ranking?include_history=true', '/public/v1/players/nino/tournaments?cursor=c1&limit=3'])
  })
  it('has no head-to-head signed out', () => {
    expect(publicReader.headToHead).toBeUndefined()
  })
  it('calls a missing route unsupported, not a missing player', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('404 page not found', { status: 404 })))
    const e = await publicReader.tournaments(card).catch((x) => x)
    expect(unsupported(e)).toBe(true)
    vi.stubGlobal('fetch', reply(404, { type: 'error', code: 'ERROR_CODE_NOT_FOUND' }))
    const e2 = await publicReader.tournaments(card).catch((x) => x)
    expect(unsupported(e2)).toBe(false)
  })
})

describe('socketReader', () => {
  const card = { player: { player_id: 'p1', handle: 'nino' } }
  const fake = (payload: unknown = {}) => {
    const sent: Record<string, unknown>[] = []
    const gw = { request: vi.fn(async (m: Record<string, unknown>) => (sent.push(m), { type: String(m.type), payload })) } as unknown as Gateway
    return { gw, sent }
  }

  it('sends the Gateway message types and field names', async () => {
    const { gw, sent } = fake()
    const r = socketReader(gw)
    await r.games(card, 'c', 50, { rating_pool: 'BULLET', rated: true })
    await r.ratingHistory(card, 'BLITZ', { bucket: 'DAY' })
    await r.playerRanking(card, true)
    await r.tournaments(card, undefined, 3)
    await r.headToHead!('me', 'p1')
    expect(sent).toEqual([
      { type: 'player.games', player_id: 'p1', limit: 50, cursor: 'c', rating_pool: 'BULLET', rated: true },
      { type: 'rating.history', player_id: 'p1', rating_pool: 'BLITZ', bucket: 'DAY' },
      { type: 'ranking.player', player_id: 'p1', include_history: true },
      { type: 'tournament.player-history', player_id: 'p1', limit: 3 },
      { type: 'player.head-to-head', player_id: 'me', opponent_id: 'p1' },
    ])
  })
  it('turns an unknown type into an unsupported read', async () => {
    const gw = { request: vi.fn(async () => ({ type: 'error', code: 'UNKNOWN_TYPE' })) } as unknown as Gateway
    const e = await socketReader(gw).ratingHistory(card, 'BLITZ').catch((x) => x)
    expect(unsupported(e)).toBe(true)
  })
})
