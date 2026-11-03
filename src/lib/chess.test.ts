import { describe, expect, it } from 'vitest'
import { formatClock, newer, poolLabel, type Snapshot } from './chess'

const snap = (v: string): Snapshot => ({ game_id: 'g', game_version: v, status: 'GAME_STATUS_ACTIVE', fen: '', side_to_move: 'COLOR_WHITE' })

describe('newer', () => {
  it('keeps the highest game_version, whatever arrives first', () => {
    const a = snap('9')
    expect(newer(null, a)).toBe(a)
    expect(newer(a, snap('8'))).toBe(a)
    expect(newer(a, snap('9'))).toBe(a)
    const b = snap('10')
    expect(newer(a, b)).toBe(b) // numeric, not string, order
    expect(newer(a, undefined)).toBe(a)
  })
})

describe('formatClock', () => {
  it('shows tenths under ten seconds and never goes negative', () => {
    expect(formatClock(180_000)).toBe('3:00')
    expect(formatClock(61_500)).toBe('1:01')
    expect(formatClock(9_870)).toBe('0:09.8')
    expect(formatClock(-5)).toBe('0:00.0')
  })
})

describe('poolLabel', () => {
  it('formats minutes+seconds from the proto strings', () => {
    expect(poolLabel('900000', '10000')).toBe('15+10')
    expect(poolLabel(60_000, 0)).toBe('1+0')
  })
})
