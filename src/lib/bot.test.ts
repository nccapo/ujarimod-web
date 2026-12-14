import { describe, expect, it } from 'vitest'
import { levelOf, levels, outcome, pickSide, play, record, resigned, takeback, verdict, type Played } from './bot'
import { pgnHeaders } from './pgn'

const game = (...uci: string[]): Played[] => {
  let m: Played[] = []
  for (const u of uci) {
    const next = play(m, u)
    if (!next) throw new Error(`illegal ${u}`)
    m = next
  }
  return m
}

describe('bot game', () => {
  it('plays legal moves with SAN and refuses illegal or malformed ones', () => {
    const m = game('e2e4', 'e7e5', 'g1f3')
    expect(m.map((x) => x.san)).toEqual(['e4', 'e5', 'Nf3'])
    expect(m[2].fen.split(' ')[1]).toBe('b')
    expect(play(m, 'e1e3')).toBeNull()
    expect(play(m, 'e7e5; quit')).toBeNull()
  })

  it('ends on mate for the side that mated', () => {
    const fools = game('f2f3', 'e7e5', 'g2g4', 'd8h4')
    expect(outcome(fools)).toEqual({ result: 'GAME_RESULT_BLACK_WIN', termination: 'TERMINATION_CHECKMATE' })
    expect(verdict(outcome(fools)!, 'black')).toBe('win')
    expect(verdict(outcome(fools)!, 'white')).toBe('loss')
    expect(outcome(game('e2e4'))).toBeNull()
  })

  it('sees threefold repetition', () => {
    const m = game('g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8')
    expect(outcome(m)).toEqual({ result: 'GAME_RESULT_DRAW', termination: 'TERMINATION_THREEFOLD_REPETITION' })
  })

  it('takes back to the player’s turn', () => {
    const m = game('e2e4', 'e7e5', 'g1f3', 'b8c6')
    expect(takeback(m, 'white').map((x) => x.uci)).toEqual(['e2e4', 'e7e5'])
    expect(takeback(m.slice(0, 3), 'white').map((x) => x.uci)).toEqual(['e2e4', 'e7e5'])
    expect(takeback(m.slice(0, 3), 'black').map((x) => x.uci)).toEqual(['e2e4'])
    expect(takeback(m.slice(0, 1), 'white')).toEqual([])
    expect(takeback([], 'white')).toEqual([])
  })

  it('has eight levels from weakest to full strength', () => {
    expect(levels.map((l) => l.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(levels[0].skill).toBe(0)
    expect(levels[7].skill).toBe(20)
    expect(levelOf(99)).toBe(levels[0])
  })

  it('picks a side', () => {
    expect(pickSide('black')).toBe('black')
    expect(pickSide('random', () => 0.1)).toBe('white')
    expect(pickSide('random', () => 0.9)).toBe('black')
  })

  it('makes a record the analysis board and PGN take, without a platform link', () => {
    const m = game('e2e4', 'e7e5')
    const r = record(m, resigned('white'), 'white', 'me-1', new Date('2026-12-14T10:00:00Z'), new Date('2026-12-14T10:05:00Z'))
    expect(r.white_player_id).toBe('me-1')
    expect(r.result).toBe('GAME_RESULT_BLACK_WIN')
    expect(r.moves?.map((x) => [x.ply, x.san])).toEqual([[1, 'e4'], [2, 'e5']])
    const tags = pgnHeaders(r, { white: 'nika', black: 'ჯავახა', site: 'https://chessing.ge', link: false })
    expect(tags.some((t) => t.startsWith('[Link '))).toBe(false)
    expect(tags).toContain('[Result "0-1"]')
  })
})
