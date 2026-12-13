import { describe, expect, it } from 'vitest'
import { changed } from './lastMove'

const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const e4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'

describe('changed', () => {
  it('finds a pawn move', () => {
    expect(changed(start, e4).sort()).toEqual(['e2', 'e4'])
  })
  it('finds castling', () => {
    const before = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'
    const after = 'r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1'
    expect(changed(before, after).sort()).toEqual(['e1', 'f1', 'g1', 'h1'])
  })
  it('ignores the same position, a missing one and a jump', () => {
    expect(changed(start, start)).toEqual([])
    expect(changed(null, e4)).toEqual([])
    expect(changed(start, '8/8/8/8/8/8/8/K6k w - - 0 1')).toEqual([])
  })
})
