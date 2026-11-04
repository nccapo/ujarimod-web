import { describe, expect, it } from 'vitest'
import { ago, behind, lagMs } from './freshness'

const now = Date.parse('2026-11-04T12:00:00Z')

describe('freshness', () => {
  it('takes the oldest watermark of the sources asked', () => {
    const f = { game_through: '2026-11-04T11:59:30Z', ranking_through: '2026-11-04T11:50:00Z' }
    expect(lagMs(f, ['game_through'], now)).toBe(30_000)
    expect(lagMs(f, ['game_through', 'ranking_through'], now)).toBe(600_000)
  })
  it('treats a source without a watermark as not stale', () => {
    expect(lagMs({}, ['game_through'], now)).toBe(0)
    expect(lagMs(undefined, ['rating_through'], now)).toBe(0)
  })
  it('flags a known gap only past the budget', () => {
    const f = { game_through: '2026-11-04T11:55:00Z' }
    expect(behind(f, 'game_through', '2026-11-04T11:58:00Z', now)).toBe(true)
    expect(behind(f, 'game_through', '2026-11-04T11:59:30Z', now)).toBe(false)
    expect(behind(f, 'game_through', '2026-11-04T11:54:00Z', now)).toBe(false)
    expect(behind(f, 'game_through', undefined, now)).toBe(false)
  })
  it('says how long ago', () => {
    expect(ago(90_000)).toBe('2 წუთის წინ')
    expect(ago(3 * 3_600_000)).toBe('3 საათის წინ')
    expect(ago(72 * 3_600_000)).toBe('3 დღის წინ')
  })
})
