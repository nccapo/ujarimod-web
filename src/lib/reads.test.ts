import { afterEach, describe, expect, it, vi } from 'vitest'
import { publicReader, ReadError, validPrefix } from './reads'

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
