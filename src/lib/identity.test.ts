import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, identity } from './identity'

const tokens = { account_id: 'a', access_token: 't', expires_in: 900 }

afterEach(() => vi.unstubAllGlobals())

describe('identity.refresh', () => {
  it('shares one request between refreshes running at the same time', async () => {
    let answer!: (r: Response) => void
    const fetch = vi.fn(() => new Promise<Response>((r) => (answer = r)))
    vi.stubGlobal('fetch', fetch)
    const both = Promise.all([identity.refresh(), identity.refresh()])
    answer(new Response(JSON.stringify(tokens), { status: 200 }))
    expect(await both).toEqual([tokens, tokens])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('sends a new request once the previous one settled, also after a refusal', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'invalid_session' }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(tokens), { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    await expect(identity.refresh()).rejects.toBeInstanceOf(ApiError)
    expect(await identity.refresh()).toEqual(tokens)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
