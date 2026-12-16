import { describe, expect, it } from 'vitest'
import { CARD_REFRESH_MS, gate } from './useMyCard'

describe('useMyCard refresh gate', () => {
  it('lets a refresh through at most once per window; a forced read resets it', () => {
    let t = 1_000_000
    const may = gate(CARD_REFRESH_MS, () => t)
    expect(may()).toBe(true)
    t += 5_000
    expect(may()).toBe(false)
    t += CARD_REFRESH_MS - 5_000
    expect(may()).toBe(true)
    t += 1_000
    expect(may(true)).toBe(true)
    t += CARD_REFRESH_MS - 1
    expect(may()).toBe(false)
    t += 1
    expect(may()).toBe(true)
  })
})
