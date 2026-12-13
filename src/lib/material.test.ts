import { describe, expect, it } from 'vitest'
import { glyphs, material } from './material'

describe('material', () => {
  it('is even at the start', () => {
    const m = material('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
    expect(m.white).toEqual({ captured: [], lead: 0 })
    expect(m.black).toEqual({ captured: [], lead: 0 })
  })
  it('counts what each side has taken and the lead', () => {
    // White is missing a pawn; black is missing a knight and two pawns.
    const m = material('r1bqkbnr/ppp2ppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1')
    expect(m.white.captured).toEqual(['n', 'p', 'p'])
    expect(m.black.captured).toEqual(['p'])
    expect(m.white.lead).toBe(4)
    expect(m.black.lead).toBe(0)
    expect(glyphs(m.white.captured)).toBe('♞♟♟')
  })
})
