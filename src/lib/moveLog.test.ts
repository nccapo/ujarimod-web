import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { advance, chain, hasGap, load, moveRows, positionKey, resume, save, start, storageKey, type MoveLog } from './moveLog'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

/** after plays SAN moves from the start and returns the FEN, as chess.js writes it. */
function after(...sans: string[]): string {
  const c = new Chess()
  for (const s of sans) c.move(s)
  return c.fen()
}

// The Game service (notnil/chess) names the en passant square after every
// double step; chess.js names it only when a capture is possible.
const serverE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'

const snap = (fen: string, ply: number) => ({ fen, ply })

describe('positionKey', () => {
  it('ignores the clock counters and the en passant naming rule', () => {
    expect(positionKey(serverE4)).toBe(positionKey(after('e4')))
    expect(positionKey(START.replace('0 1', '7 30'))).toBe(positionKey(START))
  })

  it('tells side to move and castling rights apart', () => {
    expect(positionKey(START)).not.toBe(positionKey(START.replace(' w ', ' b ')))
    expect(positionKey(START)).not.toBe(positionKey(START.replace('KQkq', 'Qkq')))
  })
})

describe('chain', () => {
  it('finds the one move between two positions', () => {
    expect(chain(START, serverE4, 1)).toEqual(['e4'])
    expect(chain(after('e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'), after('e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'O-O'), 1)).toEqual(['O-O'])
  })

  it('finds a pair when one update was missed', () => {
    expect(chain(START, after('d4', 'Nf6'), 2)).toEqual(['d4', 'Nf6'])
  })

  it('writes checks, captures and promotions as SAN', () => {
    const before = '4k3/1P6/8/8/8/8/8/4K3 w - - 0 1'
    expect(chain(before, '1Q2k3/8/8/8/8/8/8/4K3 b - - 0 1', 1)).toEqual(['b8=Q+'])
  })

  it('leaves a gap when no line or several lines fit', () => {
    expect(chain(START, after('e4', 'e5', 'Nf3'), 2)).toBeNull()
    expect(chain(START, after('e4'), 3)).toBeNull()
    expect(chain('not a fen', serverE4, 1)).toBeNull()
    // a8=Q Rxa8 and a8=R Rxa8 (or a8=N, a8=B) end in the same position.
    const before = '1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1'
    expect(chain(before, 'r3k3/8/8/8/8/8/8/4K3 w - - 0 2', 2)).toBeNull()
  })
})

describe('advance', () => {
  it('adds each move as its snapshot comes', () => {
    let log = start(snap(START, 0))
    log = advance(log, snap(serverE4, 1))
    log = advance(log, snap(after('e4', 'c5'), 2))
    expect(log.moves).toEqual([{ ply: 1, san: 'e4' }, { ply: 2, san: 'c5' }])
    expect(log.ply).toBe(2)
    expect(hasGap(log)).toBe(false)
  })

  it('changes nothing for a snapshot at the same ply', () => {
    const log = advance(start(snap(START, 0)), snap(serverE4, 1))
    expect(advance(log, snap(after('e4'), 1))).toBe(log)
  })

  it('adds a missed move together with the next one', () => {
    const log = advance(start(snap(START, 0)), snap(after('e4', 'e5'), 2))
    expect(log.moves.map((m) => m.san)).toEqual(['e4', 'e5'])
  })

  it('records a gap when more plies were missed, then goes on', () => {
    let log = advance(start(snap(START, 0)), snap(serverE4, 1))
    log = advance(log, snap(after('e4', 'e5', 'Nf3', 'Nc6'), 4))
    expect(log.moves).toEqual([{ ply: 1, san: 'e4' }])
    expect(hasGap(log)).toBe(true)
    log = advance(log, snap(after('e4', 'e5', 'Nf3', 'Nc6', 'Bb5'), 5))
    expect(log.moves).toEqual([{ ply: 1, san: 'e4' }, { ply: 5, san: 'Bb5' }])
    expect(moveRows(log.moves, log.ply)).toEqual([{ n: 1, white: { ply: 1, san: 'e4' } }, { gap: true }, { n: 3, white: { ply: 5, san: 'Bb5' } }])
  })

  it('records a gap when no move leads to the new position', () => {
    const log = advance(start(snap(START, 0)), snap('4k3/8/8/8/8/8/8/4K3 b - - 0 1', 1))
    expect(log.moves).toEqual([])
    expect(log.ply).toBe(1)
    expect(hasGap(log)).toBe(true)
  })

  it('drops what it cannot vouch for when the position changes at the same ply', () => {
    const log = advance(start(snap(START, 0)), snap(serverE4, 1))
    const other = advance(log, snap(after('d4'), 1))
    expect(other.moves).toEqual([])
    expect(other.fen).toBe(after('d4'))
  })
})

describe('first load and reload', () => {
  it('starts with the earlier moves unknown', () => {
    const log = start(snap(after('e4', 'e5', 'Nf3'), 3))
    expect(log.moves).toEqual([])
    expect(moveRows(log.moves, log.ply)).toEqual([{ gap: true }])
    expect(hasGap(log)).toBe(true)
    expect(hasGap(start(snap(START, 0)))).toBe(false)
  })

  const stored: MoveLog = { fen: after('e4', 'e5'), ply: 2, moves: [{ ply: 1, san: 'e4' }, { ply: 2, san: 'e5' }] }

  it('reuses a stored list at the same position', () => {
    expect(resume(stored, snap(after('e4', 'e5'), 2))).toBe(stored)
  })

  it('reuses a stored list that leads to the snapshot within two plies', () => {
    expect(resume(stored, snap(after('e4', 'e5', 'Nf3'), 3)).moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3'])
    expect(resume(stored, snap(after('e4', 'e5', 'Nf3', 'Nc6'), 4)).moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
  })

  it('starts over when the stored list does not fit', () => {
    expect(resume(stored, snap(after('e4', 'e5', 'Nf3', 'Nc6', 'Bb5'), 5))).toEqual(start(snap(after('e4', 'e5', 'Nf3', 'Nc6', 'Bb5'), 5)))
    expect(resume(stored, snap(after('d4', 'd5'), 2)).moves).toEqual([])
    expect(resume(stored, snap(serverE4, 1)).moves).toEqual([])
    expect(resume(null, snap(serverE4, 1))).toEqual(start(snap(serverE4, 1)))
  })

  it('stores and loads a list, refusing anything else', () => {
    const mem = new Map<string, string>()
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }
    save(store, storageKey('g1'), stored)
    expect(load(store, storageKey('g1'))).toEqual(stored)
    expect(load(store, storageKey('g2'))).toBeNull()
    mem.set('bad', '{"fen":1}')
    expect(load(store, 'bad')).toBeNull()
    mem.set('bad', '{"fen":"x","ply":1,"moves":[{"san":3}]}')
    expect(load(store, 'bad')).toBeNull()
    expect(() => save({ setItem: () => { throw new Error('full') } }, 'k', stored)).not.toThrow()
  })
})

describe('moveRows', () => {
  const plies = (...sans: string[]) => sans.map((san, i) => ({ ply: i + 1, san }))

  it('pairs a whole game like the bot list', () => {
    expect(moveRows(plies('e4', 'e5', 'Nf3'), 3)).toEqual([
      { n: 1, white: { ply: 1, san: 'e4' }, black: { ply: 2, san: 'e5' } },
      { n: 2, white: { ply: 3, san: 'Nf3' } },
    ])
    expect(moveRows([], 0)).toEqual([])
  })

  it('starts a row with Black after a gap', () => {
    expect(moveRows([{ ply: 4, san: 'Nc6' }, { ply: 5, san: 'Bb5' }], 5)).toEqual([
      { gap: true },
      { n: 2, black: { ply: 4, san: 'Nc6' } },
      { n: 3, white: { ply: 5, san: 'Bb5' } },
    ])
  })

  it('ends with a gap when the last plies are not known', () => {
    expect(moveRows(plies('e4'), 3)).toEqual([{ n: 1, white: { ply: 1, san: 'e4' } }, { gap: true }])
  })
})
