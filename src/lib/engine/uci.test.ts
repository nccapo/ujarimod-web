import { describe, expect, it } from 'vitest'
import { formatScore, parseBestmove, parseInfo, pvSan, whiteShare } from './uci'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('parseInfo', () => {
  it('reads depth, line number, score, nodes and the line', () => {
    const i = parseInfo('info depth 18 seldepth 24 multipv 2 score cp 31 nodes 120345 nps 401000 hashfull 12 time 300 pv e2e4 e7e5 g1f3', 'w')
    expect(i).toEqual({ depth: 18, multipv: 2, score: { cp: 31 }, nodes: 120345, nps: 401000, pv: ['e2e4', 'e7e5', 'g1f3'] })
  })

  it("turns Black's score into White's view", () => {
    expect(parseInfo('info depth 10 score cp 50 pv e7e5', 'b')?.score).toEqual({ cp: -50 })
    expect(parseInfo('info depth 10 score mate 3 pv d8h4', 'b')?.score).toEqual({ mate: -3 })
    expect(parseInfo('info depth 10 score mate -2 pv g2g4', 'w')?.score).toEqual({ mate: -2 })
  })

  it('ignores bound lines, strings, progress and lines without moves', () => {
    expect(parseInfo('info depth 20 score cp 40 lowerbound nodes 5 pv e2e4', 'w')).toBeNull()
    expect(parseInfo('info depth 20 score cp 40 upperbound pv e2e4', 'w')).toBeNull()
    expect(parseInfo('info string NNUE evaluation using nn-61e7af4bb97d.nnue', 'w')).toBeNull()
    expect(parseInfo('info depth 20 currmove e2e4 currmovenumber 1', 'w')).toBeNull()
    expect(parseInfo('info depth 0 score mate 0', 'w')).toBeNull()
    expect(parseInfo('bestmove e2e4', 'w')).toBeNull()
  })

  it('keeps only UCI moves from the line', () => {
    expect(parseInfo('info depth 3 score cp 0 pv e2e4 junk e7e8q', 'w')?.pv).toEqual(['e2e4', 'e7e8q'])
  })
})

describe('parseBestmove', () => {
  it('reads the move, including (none)', () => {
    expect(parseBestmove('bestmove e2e4 ponder e7e5')).toBe('e2e4')
    expect(parseBestmove('bestmove (none)')).toBe('(none)')
    expect(parseBestmove('info depth 1')).toBeNull()
  })
})

describe('formatScore', () => {
  it('writes pawns with a sign and mates with #', () => {
    expect(formatScore({ cp: 34 })).toBe('+0.3')
    expect(formatScore({ cp: -128 })).toBe('-1.3')
    expect(formatScore({ cp: 0 })).toBe('0.0')
    expect(formatScore({ cp: -3 })).toBe('0.0')
    expect(formatScore({ cp: 4 })).toBe('0.0')
    expect(formatScore({ cp: 1234 })).toBe('+12')
    expect(formatScore({ mate: 3 })).toBe('#3')
    expect(formatScore({ mate: -2 })).toBe('#-2')
  })
})

describe('whiteShare', () => {
  it('is half for an equal position and moves with the score', () => {
    expect(whiteShare({ cp: 0 })).toBe(0.5)
    expect(whiteShare({ cp: 200 })).toBeGreaterThan(0.6)
    expect(whiteShare({ cp: -200 })).toBeLessThan(0.4)
    expect(whiteShare({ cp: 5000 })).toBe(whiteShare({ cp: 1000 }))
  })
  it('is full for a mate, not a big number', () => {
    expect(whiteShare({ mate: 4 })).toBe(1)
    expect(whiteShare({ mate: -1 })).toBe(0)
  })
})

describe('pvSan', () => {
  it('writes a line in SAN from its position', () => {
    expect(pvSan(START, ['e2e4', 'e7e5', 'g1f3']).map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3'])
  })
  it('stops at a move that does not fit the position', () => {
    expect(pvSan(START, ['e2e4', 'e2e4', 'g1f3']).map((m) => m.san)).toEqual(['e4'])
  })
  it('limits the length', () => {
    expect(pvSan(START, ['e2e4', 'e7e5', 'g1f3', 'b8c6'], 2)).toHaveLength(2)
  })
})
