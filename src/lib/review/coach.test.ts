import { describe, expect, it } from 'vitest'
import { whiteShare } from '../engine/uci'
import { classes, replay, review, type GameReview, type MoveReview, type PositionEval } from './classify'
import { evalText, intro, lineSwing, reason, resultOf, summary, talk } from './coach'
import { boardBadge, clsColor, clsLabel, glyph } from './glyphs'
import { noBook, parseBook, positionHash } from './openings'
import { countDone } from './useEvals'

const at = (cp: number, best?: string, pv?: string[]): PositionEval => ({ white: whiteShare({ cp }), score: { cp }, best, pv: pv ?? (best ? [best] : []) })

/** A review whose graph and stats are set by hand. */
function made(graph: number[], w: Partial<GameReview['white']>, b: Partial<GameReview['black']>): GameReview {
  const base = (): GameReview['white'] => ({
    accuracy: 80,
    counts: Object.fromEntries(classes.map((c) => [c, 0])) as GameReview['white']['counts'],
    phases: { opening: null, middlegame: null, endgame: null },
  })
  return {
    moves: [{ ply: 1 } as MoveReview],
    white: { ...base(), ...w, counts: { ...base().counts, ...(w.counts ?? {}) } },
    black: { ...base(), ...b, counts: { ...base().counts, ...(b.counts ?? {}) } },
    graph,
  }
}

describe('summary', () => {
  it('praises a clean win', () => {
    expect(summary(made([0.5, 0.6, 1], { accuracy: 94 }, {}), 1, 'w')).toContain('94%')
  })
  it('notices a comeback', () => {
    expect(summary(made([0.5, 0.1, 1], {}, {}), 1, 'w')).toContain('არ დანებდი')
  })
  it('notices a won game let slip, from Black’s side too', () => {
    expect(summary(made([0.5, 0.15, 1], {}, {}), 1, 'b')).toContain('მოგებული პოზიცია')
  })
  it('names the winner and both accuracies for a spectator', () => {
    const s = summary(made([0.5, 0.4, 0], { accuracy: 61 }, { accuracy: 88 }), 0, null)
    expect(s).toContain('შავებმა მოიგეს')
    expect(s).toContain('61%')
    expect(s).toContain('88%')
  })
  it('mentions a brilliant move', () => {
    expect(summary(made([0.5, 0.5, 0.5], {}, { counts: { brilliant: 1 } as never }), 0.5, 'b')).toContain('ბრწყინვალე')
  })
  it('says there is nothing to review in an empty game', () => {
    expect(summary({ ...made([0.5], {}, {}), moves: [] }, null, 'w')).toContain('არაფერია')
  })
})

describe('resultOf and evalText', () => {
  it('reads the result for White', () => {
    expect(resultOf('GAME_RESULT_WHITE_WIN')).toBe(1)
    expect(resultOf('GAME_RESULT_DRAW')).toBe(0.5)
    expect(resultOf(undefined)).toBeNull()
  })
  it('writes the score after a move', () => {
    expect(evalText(at(130))).toBe('+1.3')
    expect(evalText({ white: 0, pv: [], over: 'mate' })).toBe('0-1')
    expect(evalText(null)).toBe('')
  })
})

describe('lineSwing', () => {
  it('counts the material a line wins', () => {
    const g = replay('e4 e5 Nf3 Qh4'.split(' ').map((san) => ({ san })))
    const r = lineSwing(g.fens[4], ['f3h4'], 'w')
    expect(r.sans).toEqual(['Nxh4'])
    expect(r.swing).toBe(9)
  })
  it('stops at a move it cannot play', () => {
    expect(lineSwing(replay([]).fens[0], ['e2e4', 'e2e4'], 'w').sans).toEqual(['e4'])
  })
})

describe('talk', () => {
  const g = replay('e4 e5 Nf3 Qh4 d3'.split(' ').map((san) => ({ san })))
  const evals = [at(30, 'e2e4'), at(30, 'e7e5'), at(30, 'g1f3'), at(40, 'b8c6'), at(600, 'f3h4', ['f3h4']), at(40, 'e7e5')]
  const r = review(g.fens, g.played, evals, noBook)

  it('names the move and its class, and the better one', () => {
    const t = talk(r.moves[3], evals[3], evals[4])
    expect(t.title).toBe('Qh4 უხეში შეცდომაა')
    expect(t.text).toContain('მეტოქე მასალას იგებს: Nxh4')
    expect(t.text).toContain('Nc6')
  })
  it('says what the missed move would have won', () => {
    const t = talk(r.moves[4], evals[4], evals[5])
    expect(t.title).toContain('გაშვებული შანსია')
    expect(t.text).toContain('Nxh4 მასალას მოიგებდა')
  })
  it('announces a mate', () => {
    const mate = replay('f3 e5 g4 Qh4#'.split(' ').map((san) => ({ san })))
    const m = { ply: 4, side: 'b', san: 'Qh4#', uci: 'd8h4', before: mate.fens[3], after: mate.fens[4], cls: 'best' } as MoveReview
    expect(reason(m, at(-900), null)).toContain('მატი!')
  })
  it('tells of a mate the move allows', () => {
    const m = { ply: 3, side: 'w', san: 'g4', uci: 'g2g4', before: '', after: '', cls: 'blunder' } as MoveReview
    expect(reason(m, at(-50), { white: 0, score: { mate: -1 }, pv: ['d8h4'] })).toContain('მატი აქვს 1 სვლაში')
  })
  it('names the opening on a book move', () => {
    const m = { ply: 1, side: 'w', san: 'e4', uci: 'e2e4', cls: 'book', opening: "King's Pawn Game" } as MoveReview
    expect(talk(m, null, null).text).toBe("King's Pawn Game.")
  })
  it('opens with the opening', () => {
    expect(intro({ ...r, opening: 'Ruy Lopez' })).toContain('Ruy Lopez')
  })
})

describe('openings', () => {
  it('reads names and plain book positions', () => {
    const b = parseBook({ names: ['A', 'B'], book: `${(10).toString(36)}~1,${(20).toString(36)}` })
    expect(b.has(10)).toBe(true)
    expect(b.name(10)).toBe('B')
    expect(b.has(20)).toBe(true)
    expect(b.name(20)).toBeUndefined()
    expect(b.has(30)).toBe(false)
  })
  it('hashes only the first four FEN fields', () => {
    expect(positionHash('8/8/8/8/8/8/8/8 w - - 0 1')).toBe(positionHash('8/8/8/8/8/8/8/8 w - - 12 40'))
    expect(positionHash('8/8/8/8/8/8/8/8 w - - 0 1')).not.toBe(positionHash('8/8/8/8/8/8/8/8 b - - 0 1'))
  })
})

describe('glyphs', () => {
  it('draws every class in its colour, with a label', () => {
    for (const c of classes) {
      expect(glyph(c)).toContain(clsColor[c])
      expect(boardBadge(c)).toContain(glyph(c))
      expect(clsLabel[c]).toBeTruthy()
    }
  })
})

describe('countDone', () => {
  it('counts evaluated positions from the start, up to the first gap', () => {
    expect(countDone([at(0), at(0), null, at(0)], 4)).toBe(2)
    expect(countDone([at(0), at(0)], 2)).toBe(2)
    expect(countDone([], 3)).toBe(0)
  })
})
