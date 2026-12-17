import { describe, expect, it } from 'vitest'
import type { GameRow } from './reads'
import { board, details, emptyTally, form, fromRecord, halfPoints, headToHead, lastChange, matches, moveCount, opponents, percent, placeText, poolFromSlug, poolOfGame, rangeSince, rankOf, ratingBefore, recordOf, signed, since, shortDate, streak, tally, tourLine, trend } from './profile'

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

describe('profile data from the 2026-12-13 backend', () => {
  const base = { player: { player_id: 'p', handle: 'nino' }, record: { games: 10, wins: 5, draws: 2, losses: 3 } }

  it('recordOf reads exact cells and treats a missing cell as zero', () => {
    const card = {
      ...base,
      records: [
        { pool: 'RATING_POOL_UNSPECIFIED', color: 'COLOR_UNSPECIFIED', games: 10, wins: 5, draws: 2, losses: 3 },
        { pool: 'RATING_POOL_BLITZ', color: 'COLOR_UNSPECIFIED', games: 6, wins: 4, losses: 2 },
        { pool: 'RATING_POOL_BLITZ', color: 'COLOR_WHITE', games: 4, wins: 3, losses: 1 },
        { color: 'COLOR_BLACK', games: 5, wins: 1, draws: 2, losses: 2 },
      ],
    }
    expect(recordOf(card)).toEqual({ games: 10, wins: 5, draws: 2, losses: 3 })
    expect(recordOf(card, 'RATING_POOL_BLITZ')).toEqual({ games: 6, wins: 4, draws: 0, losses: 2 })
    expect(recordOf(card, 'RATING_POOL_BLITZ', 'white')).toEqual({ games: 4, wins: 3, draws: 0, losses: 1 })
    expect(recordOf(card, undefined, 'black')).toEqual({ games: 5, wins: 1, draws: 2, losses: 2 })
    expect(recordOf(card, 'RATING_POOL_RAPID')).toEqual(emptyTally())
  })
  it('recordOf is unknown without records, except overall', () => {
    expect(recordOf(base)).toEqual(fromRecord(base.record))
    expect(recordOf(base, 'RATING_POOL_BLITZ')).toBeUndefined()
    expect(recordOf({ player: base.player }, 'RATING_POOL_BLITZ', 'white')).toEqual(emptyTally())
  })
  it('ratingBefore and lastChange use the rating after the game and its change', () => {
    expect(ratingBefore({ display_rating: 1508, display_delta: 8 })).toBe(1500)
    expect(ratingBefore({ display_rating: 1490, display_delta: -10 })).toBe(1500)
    expect(ratingBefore(undefined)).toBeUndefined()
    const games = [
      g({ time_control: bullet, rating: { display_rating: 1400, display_delta: 5 } }),
      g({ time_control: blitz }),
      g({ time_control: blitz, rating: { display_rating: 1500, display_delta: -12 } }),
    ]
    expect(lastChange(games, 'RATING_POOL_BLITZ')).toBe(-12)
    expect(lastChange(games, 'RATING_POOL_RAPID')).toBeUndefined()
    expect(signed(8)).toBe('+8')
    expect(signed(-3)).toBe('−3')
  })
  it('rankOf finds an established pool', () => {
    const card = { ...base, pool_ranks: [{ pool: 'RATING_POOL_BLITZ', rank: 3, ranked_players: 40, percentile: 95 }] }
    expect(rankOf(card, 'RATING_POOL_BLITZ')?.rank).toBe(3)
    expect(rankOf(card, 'RATING_POOL_RAPID')).toBeUndefined()
  })
  it('halfPoints, placeText and rangeSince', () => {
    expect(halfPoints(7)).toBe('3½')
    expect(halfPoints(1)).toBe('½')
    expect(halfPoints(4)).toBe('2')
    expect(halfPoints(undefined)).toBe('0')
    expect(placeText(3, 5)).toBe('3–5')
    expect(placeText(2, 2)).toBe('2')
    expect(placeText(0)).toBe('')
    const now = Date.parse('2026-12-13T12:00:00Z')
    expect(rangeSince('1m', now)).toBe('2026-11-13T12:00:00.000Z')
    expect(rangeSince('all', now)).toBe('')
  })
  it('tourLine shows the standing, the state, and a withdrawal', () => {
    const t = { tournament_id: 't', category: 'TOURNAMENT_CATEGORY_MASTERS', status: 'TOURNAMENT_STATUS_COMPLETED', after_round: 7, final: true, place: 3, place_to: 4, players: 32, points_half: 9, entry_status: 'ENTRY_STATUS_ACCEPTED' }
    expect(tourLine(t)).toBe('Masters · 3–4 / 32 ადგილი · 4½ ქულა')
    expect(tourLine({ ...t, final: false, after_round: 3 })).toBe('Masters · 3–4 / 32 ადგილი · 4½ ქულა · 3 ტურის შემდეგ')
    expect(tourLine({ ...t, after_round: 0, place: 0, status: 'TOURNAMENT_STATUS_REGISTRATION_OPEN' })).toBe('Masters · რეგისტრაცია ღიაა')
    expect(tourLine({ ...t, status: 'TOURNAMENT_STATUS_CANCELLED' })).toBe('Masters · გაუქმდა')
    expect(tourLine({ ...t, entry_status: 'ENTRY_STATUS_WITHDRAWN' })).toContain('გამოეთიშა')
  })
  it('matches applies a filter like Projections', () => {
    const x = g({ color: 'COLOR_BLACK', outcome: 'LOSS', time_control: blitz, rated: true, opponent: { player_id: 'o', handle: 'o' } })
    expect(matches(x, {})).toBe(true)
    expect(matches(x, { rating_pool: 'BLITZ', outcome: 'LOSS', color: 'BLACK', rated: true, opponent_id: 'o', origin_type: 'FRIENDLY' })).toBe(true)
    expect(matches(x, { rating_pool: 'BULLET' })).toBe(false)
    expect(matches(x, { color: 'WHITE' })).toBe(false)
    expect(matches(x, { rated: false })).toBe(false)
    expect(matches(x, { origin_type: 'TOURNAMENT' })).toBe(false)
    expect(matches(x, { opponent_id: 'z' })).toBe(false)
  })
})

it('formats profile dates in Tbilisi time across day boundaries', () => {
  expect(shortDate('2026-12-13T21:30:00Z')).toBe('14.12.2026')
  expect(shortDate('invalid')).toBe('')
})
