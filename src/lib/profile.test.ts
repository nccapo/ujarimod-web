import { describe, expect, it } from 'vitest'
import type { GameRow } from './reads'
import { board, details, form, fromRecord, headToHead, moveCount, opponents, percent, poolFromSlug, poolOfGame, since, streak, tally, trend } from './profile'

const g = (o: Partial<GameRow>): GameRow => ({ game_id: 'g', color: 'COLOR_WHITE', outcome: 'WIN', termination: 'TERMINATION_CHECKMATE', ...o })
const blitz = { initial_ms: '180000', increment_ms: '2000' }
const bullet = { initial_ms: '60000', increment_ms: '0' }

describe('poolOfGame', () => {
  it('uses the category when the server sends one', () => {
    expect(poolOfGame(g({ time_control: { category: 'TIME_CONTROL_CATEGORY_RAPID', ...blitz } }))).toBe('RATING_POOL_RAPID')
  })
  it('falls back to the time control', () => {
    expect(poolOfGame(g({ time_control: blitz }))).toBe('RATING_POOL_BLITZ')
    expect(poolOfGame(g({ time_control: { category: 'TIME_CONTROL_CATEGORY_UNSPECIFIED', ...bullet } }))).toBe('RATING_POOL_BULLET')
  })
  it('is undefined for an unknown control', () => {
    expect(poolOfGame(g({ time_control: { initial_ms: '7', increment_ms: '0' } }))).toBeUndefined()
  })
})

it('poolFromSlug', () => {
  expect(poolFromSlug('blitz')).toBe('RATING_POOL_BLITZ')
  expect(poolFromSlug('daily')).toBeUndefined()
})

it('moveCount rounds half-moves up', () => {
  expect(moveCount(0)).toBe(0)
  expect(moveCount(1)).toBe(1)
  expect(moveCount('72')).toBe(36)
  expect(moveCount(73)).toBe(37)
})

describe('tally', () => {
  const games = [
    g({ outcome: 'WIN', time_control: blitz }),
    g({ outcome: 'LOSS', color: 'COLOR_BLACK', time_control: blitz }),
    g({ outcome: 'DRAW', time_control: bullet }),
  ]
  it('counts all games', () => expect(tally(games)).toEqual({ games: 3, wins: 1, draws: 1, losses: 1 }))
  it('counts one pool', () => expect(tally(games, 'RATING_POOL_BLITZ')).toEqual({ games: 2, wins: 1, draws: 0, losses: 1 }))
  it('counts one colour', () => expect(tally(games, undefined, 'black')).toEqual({ games: 1, wins: 0, draws: 0, losses: 1 }))
})

it('fromRecord reads string counts', () => {
  expect(fromRecord({ games: '4' as unknown as number, wins: 1 })).toEqual({ games: 4, wins: 1, draws: 0, losses: 0 })
  expect(fromRecord(undefined)).toEqual({ games: 0, wins: 0, draws: 0, losses: 0 })
})

it('percent', () => {
  expect(percent(1, 3)).toBe('33.3%')
  expect(percent(1, 2)).toBe('50%')
  expect(percent(1, 0)).toBe('')
})

it('form and streak read newest first', () => {
  const games = [g({ outcome: 'LOSS' }), g({ outcome: 'LOSS' }), g({ outcome: 'WIN' }), g({ outcome: 'DRAW' })]
  expect(form(games, 3)).toEqual(['L', 'L', 'W'])
  expect(streak(games)).toEqual({ outcome: 'LOSS', length: 2 })
  expect(streak([])).toBeNull()
})

it('opponents are distinct, most recent first', () => {
  const games = [
    g({ opponent: { handle: 'nino', player_id: 'n' } }),
    g({ opponent: { handle: 'gio' } }),
    g({ opponent: { handle: 'nino', player_id: 'n' } }),
    g({ opponent: {} }),
  ]
  expect(opponents(games).map((o) => [o.handle, o.games])).toEqual([['nino', 2], ['gio', 1]])
  expect(opponents(games, 1)).toHaveLength(1)
})

it('headToHead matches by id, else by handle', () => {
  const mine = [
    g({ outcome: 'WIN', opponent: { handle: 'nino', player_id: 'n' } }),
    g({ outcome: 'DRAW', opponent: { handle: 'nino' } }),
    g({ outcome: 'LOSS', opponent: { handle: 'gio', player_id: 'x' } }),
  ]
  expect(headToHead(mine, 'n', 'nino')).toEqual({ games: 2, wins: 1, draws: 1, losses: 0 })
})

it('since', () => {
  const now = Date.parse('2026-12-13T12:00:00Z')
  expect(since('2026-12-13T11:59:50Z', now)).toBe('ახლახან')
  expect(since('2026-12-13T11:30:00Z', now)).toBe('30 წუთის წინ')
  expect(since('2026-12-13T09:00:00Z', now)).toBe('3 საათის წინ')
  expect(since('2026-12-10T12:00:00Z', now)).toBe('3 დღის წინ')
  expect(since(undefined, now)).toBe('')
})

describe('board', () => {
  it('reads the start position', () => {
    const b = board('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
    expect(b).toHaveLength(64)
    expect(b[0]).toBe('bR')
    expect(b[4]).toBe('bK')
    expect(b[60]).toBe('wK')
    expect(b[20]).toBe('')
  })
  it('is empty for a broken FEN', () => {
    expect(board('xyz').every((c) => c === '')).toBe(true)
    expect(board(undefined)).toHaveLength(64)
  })
})

it('trend runs oldest first', () => {
  // newest first: L, W, W, D
  const games = [g({ outcome: 'LOSS' }), g({ outcome: 'WIN' }), g({ outcome: 'WIN' }), g({ outcome: 'DRAW' })]
  expect(trend(games)).toEqual([0, 0, 1, 2, 1])
  expect(trend([])).toEqual([0])
})

it('details', () => {
  const games = [
    g({ outcome: 'WIN', ply: 40, rated: true, termination: 'TERMINATION_CHECKMATE' }),
    g({ outcome: 'WIN', ply: 21, origin_type: 'ORIGIN_TYPE_TOURNAMENT', termination: 'TERMINATION_TIMEOUT' }),
    g({ outcome: 'LOSS', ply: 30, rated: true }),
    g({ outcome: 'WIN', ply: 10, termination: 'TERMINATION_RESIGNATION' }),
  ]
  expect(details(games)).toEqual({ avgMoves: '13', longestWinStreak: 2, rated: 2, tournament: 1, checkmateWins: 1, timeoutWins: 1, resignationWins: 1 })
  expect(details([]).avgMoves).toBe('')
})
