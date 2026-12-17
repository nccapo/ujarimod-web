import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { moveSound, playedSound, readSoundOn, sanSound, snapshotSound } from './sound'

const START = new Chess().fen()

/** fens plays SAN moves from the start and returns every position, the start first. */
function fens(...moves: string[]): string[] {
  const c = new Chess()
  return [c.fen(), ...moves.map((m) => (c.move(m), c.fen()))]
}

const active = (fen: string, ply = 1) => ({ fen, status: 'GAME_STATUS_ACTIVE', ply })
const finished = (fen: string, ply = 1) => ({ fen, status: 'GAME_STATUS_FINISHED', ply })

describe('sanSound', () => {
  it('lets mate beat check, check beat capture, capture beat a move', () => {
    expect(sanSound('Qxf7#')).toBe('checkmate')
    expect(sanSound('Bxf7+')).toBe('check')
    expect(sanSound('Nxe5')).toBe('capture')
    expect(sanSound('e4')).toBe('move')
    expect(sanSound('O-O')).toBe('move')
    expect(sanSound('e8=Q')).toBe('move')
    expect(sanSound('exd8=Q+')).toBe('check')
  })
})

describe('moveSound', () => {
  // Légal's mate: 1.e4 e5 2.Nf3 d6 3.Bc4 Bg4 4.Nc3 g6 5.Nxe5 Bxd1 6.Bxf7+ Ke7 7.Nd5#
  const p = fens('e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'g6', 'Nxe5', 'Bxd1', 'Bxf7+', 'Ke7', 'Nd5#')
  it('finds the move between two positions', () => {
    expect(moveSound(p[0], p[1])).toBe('move')
    expect(moveSound(p[8], p[9])).toBe('capture')
    expect(moveSound(p[10], p[11])).toBe('check')
    expect(moveSound(p[12], p[13])).toBe('checkmate')
  })
  it('is silent when no single move connects them', () => {
    expect(moveSound(null, p[1])).toBeNull()
    expect(moveSound(p[0], p[2])).toBeNull() // reconnect after two moves
    expect(moveSound(p[1], p[1])).toBeNull()
    expect(moveSound('not a fen', p[1])).toBeNull()
  })
})

describe('snapshotSound', () => {
  const [s0, s1, s2] = fens('e4', 'd5')
  const capture = fens('e4', 'd5', 'exd5')
  // Fool's mate: 1.f3 e5 2.g4 Qh4#
  const mate = fens('f3', 'e5', 'g4', 'Qh4#')

  it('plays the start of a new game, but not of a loaded one', () => {
    expect(snapshotSound(null, active(START, 0))).toBe('gameStart')
    expect(snapshotSound(null, active(s1, 1))).toBeNull()
    expect(snapshotSound(null, finished(s1))).toBeNull()
    expect(snapshotSound({ fen: START, status: 'GAME_STATUS_CREATED' }, active(START, 0))).toBe('gameStart')
  })
  it('plays the opponent\'s move', () => {
    expect(snapshotSound(active(s0, 0), active(s1, 1))).toBe('move')
    expect(snapshotSound(active(capture[2], 2), active(capture[3], 3))).toBe('capture')
  })
  it('does not play my own move twice', () => {
    expect(snapshotSound(active(s1, 1), active(s2, 2), s2)).toBeNull()
    expect(snapshotSound(active(s1, 1), active(s2, 2), s1)).toBe('move')
  })
  it('plays mate instead of the end, and the end for every other finish', () => {
    expect(snapshotSound(active(mate[3], 3), finished(mate[4], 4))).toBe('checkmate')
    expect(snapshotSound(active(mate[3], 3), finished(mate[4], 4), mate[4])).toBeNull()
    expect(snapshotSound(active(s1, 1), finished(s1))).toBe('gameEnd') // resignation, timeout
    expect(snapshotSound(active(s1, 1), { fen: s1, status: 'GAME_STATUS_ABORTED' })).toBe('gameEnd')
  })
  it('is silent once the game is over, and on a draw offer', () => {
    expect(snapshotSound(finished(s1), finished(s1))).toBeNull()
    expect(snapshotSound(active(s1, 1), active(s1, 1))).toBeNull()
  })
  it('is silent after a reconnect that skipped moves', () => {
    expect(snapshotSound(active(s0, 0), active(s2, 2))).toBeNull()
  })
})

describe('readSoundOn', () => {
  it('is on unless turned off', () => {
    expect(readSoundOn(null)).toBe(true)
    expect(readSoundOn('off')).toBe(false)
    expect(readSoundOn('anything')).toBe(true)
  })
})

describe('playedSound', () => {
  it('ends a bot game with mate or the end sound', () => {
    expect(playedSound('Qh4#', { termination: 'TERMINATION_CHECKMATE' })).toBe('checkmate')
    expect(playedSound('Kxe2', { termination: 'TERMINATION_STALEMATE' })).toBe('gameEnd')
    expect(playedSound('Nxe5', null)).toBe('capture')
  })
})
