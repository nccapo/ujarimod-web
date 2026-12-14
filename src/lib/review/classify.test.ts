import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { whiteShare, type Score } from '../engine/uci'
import {
  accepts,
  classOfLoss,
  fromLines,
  gameAccuracy,
  moveAccuracy,
  obvious,
  phaseClass,
  phaseOf,
  replay,
  review,
  sacrifice,
  terminal,
  type PositionEval,
} from './classify'
import data from './openings.json'
import { noBook, parseBook, positionHash } from './openings'

const book = parseBook(data)

/** An evaluation from a centipawn score (White's view) and the engine's best move. */
const at = (cp: number, best?: string, second?: { uci: string; cp: number }): PositionEval => ({
  white: whiteShare({ cp }),
  score: { cp },
  best,
  pv: best ? [best] : [],
  ...(second ? { second: { uci: second.uci, white: whiteShare({ cp: second.cp }), score: { cp: second.cp } } } : {}),
})

const game = (sans: string) => replay(sans.split(' ').map((san) => ({ san })))

const OPERA =
  'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'

describe('classOfLoss', () => {
  it('follows the expected-points thresholds', () => {
    expect(classOfLoss(0)).toBe('excellent')
    expect(classOfLoss(0.02)).toBe('excellent')
    expect(classOfLoss(0.03)).toBe('good')
    expect(classOfLoss(0.07)).toBe('inaccuracy')
    expect(classOfLoss(0.15)).toBe('mistake')
    expect(classOfLoss(0.35)).toBe('blunder')
  })
})

describe('accuracy', () => {
  it('gives a move that keeps or improves the chances 100', () => {
    expect(moveAccuracy(60, 60)).toBe(100)
    expect(moveAccuracy(40, 55)).toBe(100)
  })
  it('falls with the drop in winning chances, as lichess counts it', () => {
    expect(moveAccuracy(60, 50)).toBeCloseTo(64.6, 1)
    expect(moveAccuracy(90, 10)).toBeLessThan(2)
  })
  it('gives a game of perfect moves 100 for both sides', () => {
    const a = gameAccuracy([50, 50, 50, 50, 50, 50])
    expect(a.w).toBe(100)
    expect(a.b).toBe(100)
  })
  it('lowers only the side whose move lost ground', () => {
    const a = gameAccuracy([50, 50, 50, 50, 20, 20, 20])
    expect(a.w).toBe(100)
    expect(a.b).toBe(100)
    const b = gameAccuracy([50, 50, 50, 20, 20, 20, 20])
    expect(b.w).toBeLessThan(80)
    expect(b.b).toBe(100)
  })
  it('has nothing to say about an empty game', () => {
    expect(gameAccuracy([50])).toEqual({ w: null, b: null, moves: [] })
  })
})

describe('terminal and fromLines', () => {
  it('scores a mate for the side that gave it and a stalemate as a draw', () => {
    const mated = game('f3 e5 g4 Qh4#')
    expect(terminal(mated.fens[4])).toMatchObject({ white: 0, over: 'mate' })
    expect(terminal('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toMatchObject({ white: 0.5, over: 'draw' })
    expect(terminal(mated.fens[2])).toBeNull()
  })
  it('keeps the best line and the second', () => {
    const e = fromLines([{ score: { cp: 30 }, pv: ['e2e4', 'e7e5'] }, { score: { cp: 10 }, pv: ['d2d4'] }], 16)
    expect(e).toMatchObject({ best: 'e2e4', second: { uci: 'd2d4' }, depth: 16 })
    expect(fromLines([])).toBeNull()
  })
})

describe('phaseOf', () => {
  it('starts in the opening and ends in the endgame', () => {
    expect(phaseOf(new Chess().fen(), 0)).toBe('opening')
    expect(phaseOf('8/5k2/8/8/8/8/R4K2/8 w - - 0 1', 60)).toBe('endgame')
  })
  it('reaches the middlegame by move 16 at the latest', () => {
    expect(phaseOf(new Chess().fen(), 31)).toBe('middlegame')
  })
  it('never goes back to the opening', () => {
    expect(phaseOf(new Chess().fen(), 4, 'middlegame')).toBe('middlegame')
  })
})

describe('sacrifice and obvious', () => {
  it('sees a queen offered: Morphy’s Qb8+', () => {
    const g = game(OPERA)
    const i = g.played.findIndex((m) => m.san === 'Qb8+')
    expect(sacrifice(g.fens[i], g.played[i].uci)).toBe(true)
  })
  it('does not count a quiet move or a protected piece', () => {
    expect(sacrifice(new Chess().fen(), 'e2e4')).toBe(false)
    expect(sacrifice(new Chess().fen(), 'g1f3')).toBe(false)
  })
  it('does not count taking a defended pawn with a pawn', () => {
    const g = game('e4 d5')
    expect(sacrifice(g.fens[2], 'e4d5')).toBe(false)
  })
  it('calls answering a check, saving a piece and taking a hanging one obvious', () => {
    const check = game('e4 e5 Bc4 Nc6 Bxf7+')
    expect(obvious(check.fens[5], 'e8f7')).toBe(true)
    const hanging = game('e4 e5 Nf3 Qh4')
    expect(obvious(hanging.fens[4], 'f3h4')).toBe(true)
    expect(obvious(new Chess().fen(), 'e2e4')).toBe(false)
  })
})

describe('review', () => {
  it('marks the opening as book and names it, by position', () => {
    const g = game('e4 e5 Nf3 Nc6 Bb5')
    const evals = g.fens.map(() => at(30))
    const r = review(g.fens, g.played, evals, book)
    expect(r.moves.map((m) => m.cls)).toEqual(['book', 'book', 'book', 'book', 'book'])
    expect(r.opening).toBe('Ruy Lopez')
    expect(r.white.counts.book).toBe(3)
  })
  it('finds book positions reached by another move order', () => {
    const a = game('d4 d5 Nf3')
    const b = game('Nf3 d5 d4')
    expect(positionHash(a.fens[3])).toBe(positionHash(b.fens[3]))
    expect(book.has(positionHash(b.fens[3]))).toBe(true)
  })
  it('leaves book for good at the first move out of it', () => {
    // (1.e4 e5 2.Ke2, the Bongcloud, is book.)
    const g = game('e4 e5 Ba6 Nc6 Nf3')
    const evals = g.fens.map(() => at(0))
    const r = review(g.fens, g.played, evals, book)
    expect(r.moves[0].cls).toBe('book')
    expect(r.moves.slice(2).every((m) => m.cls !== 'book')).toBe(true)
  })
  it('grades a move by what it gives away against the best', () => {
    const g = game('a3 e5 h3 Qh4')
    const evals = [at(20, 'e2e4'), at(0, 'e7e5'), at(10, 'd2d4'), at(-60, 'g8f6'), at(-60, 'g2g3')]
    const r = review(g.fens, g.played, evals, noBook)
    expect(r.moves[0].cls).toBe('excellent')
    expect(r.moves[0].bestSan).toBe('e4')
    expect(r.moves[1].cls).toBe('best')
    expect(r.moves[2].cls).toBe('inaccuracy')
    expect(r.moves[2].bestSan).toBe('d4')
  })
  it('calls the best move great when the next best loses a lot', () => {
    const g = game('e4 e5 Nf3 d6 d4')
    const evals = [at(30, 'e2e4'), at(30, 'e7e5'), at(30, 'g1f3'), at(40, 'b8c6'), at(40, 'd2d4', { uci: 'h2h3', cp: -400 }), at(40, 'e5d4')]
    const r = review(g.fens, g.played, evals, noBook)
    expect(r.moves[4].cls).toBe('great')
  })
  it('never calls a mate in one great', () => {
    const g = game('f3 e5 g4 Qh4#')
    const evals = [at(0, 'e2e4'), at(-50, 'e7e5'), at(-300, 'b1c3'), { white: 0, score: { mate: -1 } as Score, best: 'd8h4', pv: ['d8h4'], second: { uci: 'b8c6', white: 0.3, score: { cp: -300 } } }, terminal(game('f3 e5 g4 Qh4#').fens[4])]
    const r = review(g.fens, g.played, evals, noBook)
    expect(r.moves[3].cls).toBe('best')
    expect(r.moves[2].cls).toBe('blunder')
  })
  it('finds the brilliant queen sacrifice of the Opera Game', () => {
    const g = game(OPERA)
    const i = g.played.findIndex((m) => m.san === 'Qb8+')
    const evals: PositionEval[] = g.fens.map((_, n) => at(900, g.played[n]?.uci))
    evals[i] = { white: 1, score: { mate: 2 }, best: g.played[i].uci, pv: [g.played[i].uci] }
    evals[i + 1] = { white: 1, score: { mate: 1 }, best: g.played[i + 1].uci, pv: [g.played[i + 1].uci] }
    const r = review(g.fens, g.played, evals, noBook)
    expect(r.moves[i].cls).toBe('brilliant')
    expect(r.moves[i].sacrifice).toBe(true)
  })
  it('calls giving back the opponent’s gift a miss', () => {
    const g = game('e4 e5 Nf3 Qh4 d3')
    const evals = [at(30, 'e2e4'), at(30, 'e7e5'), at(30, 'g1f3'), at(40, 'b8c6'), at(600, 'f3h4'), at(40, 'e7e5')]
    const r = review(g.fens, g.played, evals, noBook)
    expect(r.moves[3].cls).toBe('blunder')
    expect(r.moves[4].cls).toBe('miss')
  })
  it('stops at the first position the engine has not seen yet', () => {
    const g = game('e4 e5 Nf3')
    const r = review(g.fens, g.played, [at(30, 'e2e4'), at(30, 'e7e5')], noBook)
    expect(r.moves).toHaveLength(1)
    expect(r.graph).toHaveLength(2)
  })
  it('counts each side’s moves by class and phase', () => {
    const g = game('a3 e5 h3 Qh4')
    const evals = [at(20, 'e2e4'), at(0, 'e7e5'), at(10, 'd2d4'), at(-60, 'g8f6'), at(-60, 'g2g3')]
    const r = review(g.fens, g.played, evals, noBook)
    expect(r.white.counts.excellent + r.white.counts.inaccuracy).toBe(2)
    expect(r.black.phases.opening?.moves).toBe(2)
    expect(r.black.phases.endgame).toBeNull()
  })
})

describe('phaseClass and accepts', () => {
  it('marks a phase by its accuracy, and an all-book phase as book', () => {
    expect(phaseClass({ accuracy: 95, book: false })).toBe('best')
    expect(phaseClass({ accuracy: 70, book: false })).toBe('good')
    expect(phaseClass({ accuracy: 20, book: false })).toBe('blunder')
    expect(phaseClass({ accuracy: 100, book: true })).toBe('book')
  })
  it('accepts the best move, or a second one just as good', () => {
    const e = at(50, 'e2e4', { uci: 'd2d4', cp: 45 })
    expect(accepts(e, 'w', 'e2e4')).toBe(true)
    expect(accepts(e, 'w', 'd2d4')).toBe(true)
    expect(accepts(e, 'w', 'a2a3')).toBe(false)
    expect(accepts(at(50, 'e2e4', { uci: 'd2d4', cp: -200 }), 'w', 'd2d4')).toBe(false)
  })
})

describe('replay', () => {
  it('stops at a move it cannot play', () => {
    const r = replay([{ san: 'e4' }, { san: 'e4' }, { san: 'Nf3' }])
    expect(r.played).toHaveLength(1)
    expect(r.fens).toHaveLength(2)
  })
})
