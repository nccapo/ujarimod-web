import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './identity'
import { inviteError, invites, noteOK, revocable, tabOf, usesOK, usesText } from './invites'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => vi.unstubAllGlobals())

describe('invite form', () => {
  it('needs a one-line note of at most 500 characters', () => {
    expect(noteOK('  ')).toBe(false)
    expect(noteOK('ნინო, ქუთაისის კლუბი')).toBe(true)
    expect(noteOK('ა'.repeat(500))).toBe(true)
    expect(noteOK('ა'.repeat(501))).toBe(false)
    expect(noteOK('two\nlines')).toBe(false)
    expect(noteOK('a\ttab')).toBe(false)
  })
  it('takes 1..10000 whole uses', () => {
    expect(usesOK('1')).toBe(true)
    expect(usesOK(10000)).toBe(true)
    for (const v of ['0', '10001', '1.5', '-3', '', 'ten']) expect(usesOK(v)).toBe(false)
  })
})

describe('invite list', () => {
  it('reads the tab from the address bar', () => {
    expect(tabOf(null)).toBe('ACTIVE')
    expect(tabOf('REVOKED')).toBe('REVOKED')
    expect(tabOf('all')).toBe('')
    expect(tabOf('nonsense')).toBe('ACTIVE')
  })
  it('revokes only an active code', () => {
    expect(revocable({ status: 'ACTIVE' })).toBe(true)
    for (const status of ['USED_UP', 'EXPIRED', 'REVOKED']) expect(revocable({ status })).toBe(false)
    expect(usesText({ uses: 2, max_uses: 5 })).toBe('2 / 5')
  })
})

describe('invite calls', () => {
  it('lists with the status, cursor and limit', async () => {
    const fetch = vi.fn(async () => json(200, { invites: [], next_cursor: null }))
    vi.stubGlobal('fetch', fetch)
    await expect(invites.list('tok', 'EXPIRED', 'c1')).resolves.toEqual({ invites: [], next_cursor: null })
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/v1/admin/invites?limit=50&status=EXPIRED&cursor=c1')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    await invites.list('tok', '')
    expect((fetch.mock.calls[1] as unknown as [string])[0]).toBe('/v1/admin/invites?limit=50')
  })
  it('creates without caching and sends trimmed text', async () => {
    const fetch = vi.fn(async () => json(201, { code: 'ABCD-EFGH-JKMN-PQRS', invite: { invite_id: 'i1' } }))
    vi.stubGlobal('fetch', fetch)
    const r = await invites.create('tok', { note: ' Nino ', reason: ' beta ', max_uses: 3, expires_in_hours: 0 })
    expect(r.code).toBe('ABCD-EFGH-JKMN-PQRS')
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/v1/admin/invites')
    expect(init.cache).toBe('no-store')
    expect(JSON.parse(init.body as string)).toEqual({ note: 'Nino', reason: 'beta', max_uses: 3, expires_in_hours: 0 })
  })
  it('revokes by id', async () => {
    const fetch = vi.fn(async () => json(200, { changed: true, invite: { invite_id: 'a/b' } }))
    vi.stubGlobal('fetch', fetch)
    await invites.revoke('tok', 'a/b', ' done ')
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/v1/admin/invites/a%2Fb/revoke')
    expect(JSON.parse(init.body as string)).toEqual({ reason: 'done' })
  })
})

describe('invite errors', () => {
  it('names the refused fields', () => {
    const e = new ApiError(400, 'invalid_request', { note: 'required', max_uses: '1..10000' })
    expect(inviteError(e)).toContain('ვისთვისაა')
    expect(inviteError(e)).toContain('10000')
  })
  it('says an unknown invite, not an unknown account', () => {
    expect(inviteError(new ApiError(404, 'not_found'))).toBe('მოწვევა ვერ მოიძებნა.')
  })
  it('falls back to the admin messages', () => {
    expect(inviteError(new ApiError(403, 'forbidden'))).toBe('ამის უფლება არ გაქვს.')
    expect(inviteError(new TypeError('fetch'))).toContain('კავშირი')
  })
})
