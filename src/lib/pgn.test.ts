import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { clk, pgnFileName, toPGN, type GameRecord } from './pgn'

const fools: GameRecord = {
  game_id: '0b1c',
  context: { origin_type: 'ORIGIN_TYPE_FRIENDLY' },
  white_player_id: 'a',
  black_player_id: 'b',
  time_control: { initial_ms: '180000', increment_ms: '2000' },
  result: 'GAME_RESULT_BLACK_WIN',
  termination: 'TERMINATION_CHECKMATE',
  started_at: '2026-12-31T21:30:00Z', // 2027-01-01 01:30 in Tbilisi
  finished_at: '2026-12-31T21:31:00Z',
  moves: [
    { ply: 1, uci: 'f2f3', san: 'f3', white_remaining_ms: '181500' },
    { ply: 2, uci: 'e7e5', san: 'e5', black_remaining_ms: '180000' },
    { ply: 3, uci: 'g2g4', san: 'g4', white_remaining_ms: '179000' },
    { ply: 4, uci: 'd8h4', san: 'Qh4#', black_remaining_ms: '178999' },
  ],
}

describe('toPGN', () => {
  const pgn = toPGN(fools, { white: 'nino', black: 'gio "the" \\king', site: 'https://ujarimod.ge' })

  it('writes the seven-tag roster and the extra tags', () => {
    expect(pgn).toContain('[Event "Ujarimod Friendly"]')
    expect(pgn).toContain('[Site "https://ujarimod.ge"]')
    expect(pgn).toContain('[Date "2027.01.01"]')
    expect(pgn).toContain('[UTCDate "2026.12.31"]')
    expect(pgn).toContain('[UTCTime "21:30:00"]')
    expect(pgn).toContain('[White "nino"]')
    expect(pgn).toContain('[Black "gio \\"the\\" \\\\king"]')
    expect(pgn).toContain('[Result "0-1"]')
    expect(pgn).toContain('[TimeControl "180+2"]')
    expect(pgn).toContain('[Termination "normal"]')
  })

  it('writes the moves with clocks, the reason and the result', () => {
    const movetext = pgn.split('\n\n')[1].replace(/\n/g, ' ').trim()
    expect(movetext).toBe('1. f3 {[%clk 0:03:01]} e5 {[%clk 0:03:00]} 2. g4 {[%clk 0:02:59]} Qh4# {[%clk 0:02:58] checkmate} 0-1')
    expect(pgn.split('\n').every((l) => l.length < 80)).toBe(true)
  })

  it('is read back by a PGN parser', () => {
    const c = new Chess()
    c.loadPgn(toPGN(fools, { white: 'nino', black: 'gio', site: 'https://ujarimod.ge' }))
    expect(c.isCheckmate()).toBe(true)
    expect(c.getHeaders().White).toBe('nino')
  })

  it('maps time forfeits and abandonments', () => {
    expect(toPGN({ ...fools, termination: 'TERMINATION_TIMEOUT' }, { white: 'a', black: 'b', site: 's' })).toContain('[Termination "time forfeit"]')
    expect(toPGN({ ...fools, termination: 'TERMINATION_NO_FIRST_MOVE', moves: [] }, { white: 'a', black: 'b', site: 's' })).toContain('[Termination "abandoned"]')
    const draw = toPGN({ ...fools, result: 'GAME_RESULT_DRAW', termination: 'TERMINATION_TIMEOUT_VS_INSUFFICIENT_MATERIAL' }, { white: 'a', black: 'b', site: 's' })
    expect(draw).toContain('[Result "1/2-1/2"]')
    expect(draw).toContain('[Termination "time forfeit"]')
    expect(toPGN({ ...fools, context: { origin_type: 'ORIGIN_TYPE_TOURNAMENT' } }, { white: 'a', black: 'b', site: 's' })).toContain('[Event "Ujarimod tournament"]')
  })

  it('wraps long games', () => {
    const moves = Array.from({ length: 120 }, (_, i) => ({ ply: i + 1, uci: '', san: i % 2 ? 'Nf6' : 'Nf3' }))
    const long = toPGN({ ...fools, moves }, { white: 'a', black: 'b', site: 's' })
    expect(long.split('\n').every((l) => l.length < 80)).toBe(true)
  })
})

it('clk and file names', () => {
  expect(clk(3_725_400)).toBe('1:02:05')
  expect(clk(-5)).toBe('0:00:00')
  expect(pgnFileName(fools, { white: 'nino', black: 'g/../x', site: '' })).toBe('ujarimod_nino_vs_gx_2027-01-01.pgn')
})
