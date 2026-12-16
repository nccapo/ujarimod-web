import { afterEach, describe, expect, it, vi } from 'vitest'
import { CARD_REFRESH_MS, followUp, gate, RATING_RECHECK_MS, ratingsKey } from './useMyCard'
import type { Card } from './reads'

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

describe('rating follow-up after a game', () => {
  afterEach(() => vi.useRealTimers())

  it('re-checks on the schedule and stops once the change arrived', () => {
    vi.useFakeTimers()
    let reads = 0
    let moved = false
    followUp(RATING_RECHECK_MS, () => reads++, () => moved)
    vi.advanceTimersByTime(RATING_RECHECK_MS[0])
    expect(reads).toBe(1)
    vi.advanceTimersByTime(RATING_RECHECK_MS[1] - RATING_RECHECK_MS[0])
    expect(reads).toBe(2)
    moved = true
    vi.advanceTimersByTime(60_000)
    expect(reads).toBe(2)
  })

  it('reads at most once per step, a bounded number of times, and can be stopped', () => {
    vi.useFakeTimers()
    let reads = 0
    followUp(RATING_RECHECK_MS, () => reads++, () => false)
    vi.advanceTimersByTime(120_000)
    expect(reads).toBe(RATING_RECHECK_MS.length)
    reads = 0
    const stop = followUp(RATING_RECHECK_MS, () => reads++, () => false)
    stop()
    vi.advanceTimersByTime(120_000)
    expect(reads).toBe(0)
  })

  it('sees a rating move in the card', () => {
    const card = (r: number, games: number) => ({ player: {}, ratings: [{ pool: 'RATING_POOL_BLITZ', display_rating: r, games }] }) as unknown as Card
    expect(ratingsKey(card(1500, 3))).toBe(ratingsKey(card(1500, 3)))
    expect(ratingsKey(card(1500, 3))).not.toBe(ratingsKey(card(1512, 4)))
    expect(ratingsKey(null)).toBe(ratingsKey({ player: {} } as unknown as Card))
  })
})
