import { describe, expect, it } from 'vitest'
import { castleTarget, checkOf, destsOf, isPromotion, lastMove, pieceCss, turnOf } from './cg'
import { pieceSets } from './pieces'

const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const e4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
const castles = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'

describe('ground helpers', () => {
  it('reads the side to move and a check', () => {
    expect(turnOf(start)).toBe('white')
    expect(turnOf(e4)).toBe('black')
    expect(checkOf(start)).toBe(false)
    expect(checkOf('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toBe('white')
    expect(checkOf('not a fen')).toBe(false)
  })

  it('lists legal destinations by origin', () => {
    const d = destsOf(start)
    expect(d.get('e2')?.sort()).toEqual(['e3', 'e4'])
    expect(d.get('g1')?.sort()).toEqual(['f3', 'h3'])
    expect(d.has('e1')).toBe(false)
    expect(destsOf('not a fen').size).toBe(0)
  })

  it('lets the king castle onto its rook and maps it back', () => {
    expect(destsOf(castles).get('e1')).toEqual(expect.arrayContaining(['g1', 'h1', 'c1', 'a1']))
    expect(castleTarget(castles, 'e1', 'h1')).toBe('g1')
    expect(castleTarget(castles, 'e1', 'a1')).toBe('c1')
    expect(castleTarget(castles, 'e1', 'f1')).toBe('f1')
    expect(castleTarget(castles, 'a1', 'a8')).toBe('a8')
  })

  it('finds the last move between two snapshots', () => {
    expect(lastMove(start, e4)).toEqual(['e2', 'e4'])
    expect(lastMove(castles, 'r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1')).toEqual(['e1', 'g1'])
    expect(lastMove(start, start)).toEqual([])
    expect(lastMove(null, e4)).toEqual([])
    expect(lastMove(start, '8/8/8/8/8/8/8/K6k w - - 0 1')).toEqual([])
  })

  it('spots a promotion only for a legal pawn move onto the last rank', () => {
    const white = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1'
    expect(isPromotion(white, 'e7', 'e8')).toBe(true)
    expect(isPromotion(white, 'e1', 'e2')).toBe(false)
    expect(isPromotion(white, 'e7', 'd8')).toBe(false)
    expect(isPromotion('4k3/8/8/8/8/8/3p4/K7 b - - 0 1', 'd2', 'd1')).toBe(true)
    expect(isPromotion('3qk3/4P3/8/8/8/8/8/K7 w - - 0 1', 'e7', 'd8')).toBe(true)
    expect(isPromotion(start, 'e2', 'e4')).toBe(false)
    expect(isPromotion('not a fen', 'e7', 'e8')).toBe(false)
  })

  it('draws all twelve pieces of every set', () => {
    const css = pieceCss()
    for (const { key } of pieceSets) expect(css.split('\n').filter((r) => r.startsWith(`.ujr-ground.pieces-${key} `))).toHaveLength(12)
    expect(css).toContain('piece.knight.black')
  })
})
