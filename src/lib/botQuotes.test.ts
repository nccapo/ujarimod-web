import { describe, expect, it } from 'vitest'
import { play, resigned, type Played } from './bot'
import { endMood, kutaisi, moodOf, pick, quotes, SLOW_MS, type Mood } from './botQuotes'

const game = (...uci: string[]): Played[] => {
  let m: Played[] = []
  for (const u of uci) {
    const next = play(m, u)
    if (!next) throw new Error(`illegal ${u}`)
    m = next
  }
  return m
}

describe('ჯავახა quotes', () => {
  it('has lines in every mood, none repeated within a mood', () => {
    for (const [mood, lines] of Object.entries(quotes)) {
      expect(lines.length, mood).toBeGreaterThan(0)
      expect(new Set(lines).size, mood).toBe(lines.length)
    }
    expect(quotes.move.length).toBeGreaterThanOrEqual(20)
  })

  it('speaks the Kutaisi way in every mood, mixed in with the plain lines', () => {
    for (const [mood, lines] of Object.entries(kutaisi)) {
      expect(lines.length, mood).toBeGreaterThanOrEqual(2)
      for (const line of lines) expect(quotes[mood as Mood], mood).toContain(line)
    }
    expect(kutaisi.move.some((l) => l.includes('რავა'))).toBe(true)
  })

  it('never says the same line twice in a row when it has another', () => {
    const last = quotes.move[0]
    for (let i = 0; i < 50; i++) expect(pick('move', last)).not.toBe(last)
    expect(pick('promote', quotes.promote[0], () => 0)).toBe(quotes.promote[1])
    expect(pick('move', undefined, () => 0.9999)).toBe(quotes.move[quotes.move.length - 1])
  })

  it('reacts to his own move first: check, then capture', () => {
    // 1.e4 d5 (bot black takes nothing yet) 2.exd5 Qxd5: his capture.
    expect(moodOf(game('e2e4', 'd7d5', 'e4d5', 'd8d5'))).toBe('capture')
    // 1.e4 e5 2.d4 Bb4+: his check.
    expect(moodOf(game('e2e4', 'e7e5', 'd2d4', 'f8b4'))).toBe('check')
  })

  it('then to the player’s move: a lost piece, a check', () => {
    // 1.e4 d5 2.exd5 (the player took) Nf6.
    expect(moodOf(game('e2e4', 'd7d5', 'e4d5', 'g8f6'))).toBe('ouch')
    // 1.e4 f6 2.Qh5+ (the player checked) g6.
    expect(moodOf(game('e2e4', 'f7f6', 'd1h5', 'g7g6'))).toBe('checked')
  })

  it('notices castling and a slow player', () => {
    const castled = game('e2e4', 'e7e5', 'g1f3', 'g8f6', 'f1c4', 'f8c5', 'b1c3', 'e8g8')
    expect(moodOf(castled)).toBe('castle')
    expect(moodOf(game('e2e4', 'e7e5'), SLOW_MS)).toBe('slow')
    expect(['move', 'knight', 'queen'] as Mood[]).toContain(moodOf(game('e2e4', 'e7e5'), 1000))
  })

  it('ends from his side', () => {
    const black = { result: 'GAME_RESULT_BLACK_WIN' as const, termination: 'TERMINATION_CHECKMATE' }
    expect(endMood(black, 'white')).toBe('win')
    expect(endMood(black, 'black')).toBe('lose')
    expect(endMood({ result: 'GAME_RESULT_DRAW', termination: 'TERMINATION_STALEMATE' }, 'white')).toBe('draw')
    expect(endMood(resigned('white'), 'white')).toBe('resigned')
  })
})
