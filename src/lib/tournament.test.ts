import { describe, expect, it } from 'vitest'
import {
  actions,
  adminTournamentPath,
  byPairingNumber,
  controlMessage,
  correctable,
  engineLabel,
  failure,
  fixMessage,
  live,
  needsReason,
  place,
  playable,
  points,
  reasonOK,
  reinstatable,
  removable,
  removeLiveMessage,
  resultChoices,
  score,
  seat,
  shownRounds,
  type Pairing,
} from './tournament'

describe('points', () => {
  it('formats half points without floating point', () => {
    expect(points(0)).toBe('0')
    expect(points(1)).toBe('½')
    expect(points(4)).toBe('2')
    expect(points(5)).toBe('2½')
    expect(points()).toBe('0')
  })
})

describe('place', () => {
  it('shows a shared place as a range', () => {
    expect(place({ rank: 3, rank_to: 4 })).toBe('3–4')
    expect(place({ rank: 1, rank_to: 1 })).toBe('1')
    expect(place({ rank: 2 })).toBe('2')
  })
})

describe('score', () => {
  it('maps pairing results; pending stays empty', () => {
    expect(score('PAIRING_RESULT_WHITE_WIN')).toBe('1–0')
    expect(score('PAIRING_RESULT_BLACK_WIN')).toBe('0–1')
    expect(score('PAIRING_RESULT_DRAW')).toBe('½–½')
    expect(score('PAIRING_RESULT_PENDING')).toBe('')
  })
})

describe('seat and playable', () => {
  const a = { tournament_id: 't', round: 1, pairing_id: 'p', game_id: 'g', opponent_id: 'o', color: 'BLACK' }
  it('turns the assignment colour into the board colour', () => {
    expect(seat(a)).toEqual({ color: 'COLOR_BLACK', opponent: 'o' })
    expect(seat({ ...a, color: 'WHITE' }).color).toBe('COLOR_WHITE')
    expect(seat({ ...a, color: 'BYE', opponent_id: undefined })).toEqual({ color: '', opponent: '' })
  })
  it('keeps only assignments with a game', () => {
    expect(playable([a, { ...a, game_id: '' }, { ...a, color: 'BYE' }])).toEqual([a])
    expect(playable(undefined)).toEqual([])
  })
})

describe('actions', () => {
  const open = { status: 'TOURNAMENT_STATUS_REGISTRATION_OPEN' }
  const running = { status: 'TOURNAMENT_STATUS_RUNNING' }
  const accepted = { status: 'ENTRY_STATUS_ACCEPTED' }
  it('offers register while open and withdraw while entered', () => {
    expect(actions(open, undefined)).toEqual({ register: true, withdraw: false })
    expect(actions(open, accepted)).toEqual({ register: false, withdraw: true })
    expect(actions(open, { status: 'ENTRY_STATUS_WITHDRAWN' })).toEqual({ register: true, withdraw: false })
    expect(actions(running, undefined)).toEqual({ register: false, withdraw: false })
    expect(actions(running, accepted)).toEqual({ register: false, withdraw: true })
    expect(actions({ status: 'TOURNAMENT_STATUS_COMPLETED' }, accepted)).toEqual({ register: false, withdraw: false })
    expect(actions(open, { status: 'ENTRY_STATUS_DISQUALIFIED' }).register).toBe(false)
  })
})

describe('admin corrections', () => {
  const run = { status: 'TOURNAMENT_STATUS_RUNNING' }
  it('corrects only a played result in a running, held or completed tournament', () => {
    const p = { result: 'PAIRING_RESULT_DRAW', black_player_id: 'b' }
    expect(correctable(run, p)).toBe(true)
    expect(correctable({ status: 'TOURNAMENT_STATUS_COMPLETED' }, p)).toBe(true)
    expect(correctable({ status: 'TOURNAMENT_STATUS_CANCELLED' }, p)).toBe(false)
    expect(correctable(run, { result: 'PAIRING_RESULT_PENDING', black_player_id: 'b' })).toBe(false)
    expect(correctable(run, { result: 'PAIRING_RESULT_NO_GAME', black_player_id: 'b' })).toBe(false)
    expect(correctable(run, { result: 'PAIRING_RESULT_BYE' })).toBe(false)
  })
  it('offers the other two results', () => {
    expect(resultChoices('PAIRING_RESULT_WHITE_WIN')).toEqual(['BLACK_WIN', 'DRAW'])
    expect(resultChoices('PAIRING_RESULT_DRAW')).toEqual(['WHITE_WIN', 'BLACK_WIN'])
  })
  it('reinstates only a disqualified entry once the tournament started', () => {
    expect(reinstatable(run, { status: 'ENTRY_STATUS_DISQUALIFIED' })).toBe(true)
    expect(reinstatable(run, { status: 'ENTRY_STATUS_ACCEPTED' })).toBe(false)
    expect(reinstatable({ status: 'TOURNAMENT_STATUS_REGISTRATION_OPEN' }, { status: 'ENTRY_STATUS_DISQUALIFIED' })).toBe(false)
  })
  it('names the pairing engine', () => {
    expect(engineLabel('ujr-dutch-v1')).toContain('ჰოლანდიური')
    expect(engineLabel('ujr-swiss-v1')).toBe('შვეიცარიული სისტემა')
  })
})

describe('admin commands', () => {
  const t = { tournament_id: 't1', version: '7' }
  it('sends a trimmed reason with hold and cancel, none with resume (ResumeRequest has no reason)', () => {
    expect(controlMessage(t, 'tournament.hold', '  server fault ')).toEqual({ type: 'tournament.hold', tournament_id: 't1', expected_version: '7', reason: 'server fault' })
    expect(controlMessage(t, 'tournament.cancel', 'x')).toMatchObject({ reason: 'x' })
    expect(controlMessage(t, 'tournament.resume', 'ignored')).toEqual({ type: 'tournament.resume', tournament_id: 't1', expected_version: '7' })
    expect(needsReason('tournament.resume')).toBe(false)
    expect(needsReason('tournament.hold')).toBe(true)
  })
  it('requires a reason of 1–500 characters, counted as code points', () => {
    expect(reasonOK('')).toBe(false)
    expect(reasonOK('   ')).toBe(false)
    expect(reasonOK('ა'.repeat(500))).toBe(true)
    expect(reasonOK('ა'.repeat(501))).toBe(false)
    expect(reasonOK(' ' + '😀'.repeat(500) + ' ')).toBe(true)
  })
  it('builds reinstate and correct-result with the version the dialog holds', () => {
    const p = { pairing_id: 'p1', round: 1, board: 2, white_player_id: 'w', black_player_id: 'b', result: 'PAIRING_RESULT_WHITE_WIN' } as Pairing
    expect(fixMessage(t, '9', { kind: 'reinstate', playerId: 'u1' }, ' fp error ', '')).toEqual({
      type: 'tournament.reinstate', tournament_id: 't1', expected_version: '9', reason: 'fp error', player_id: 'u1',
    })
    expect(fixMessage(t, '9', { kind: 'result', pairing: p }, 'arbiter', 'DRAW')).toEqual({
      type: 'tournament.correct-result', tournament_id: 't1', expected_version: '9', reason: 'arbiter', pairing_id: 'p1', result: 'DRAW',
    })
  })
  it('builds Fair Play live removal with trimmed ids', () => {
    expect(removeLiveMessage(' t1 ', 'u1 ', ' engine ')).toEqual({ type: 'fairplay.remove-live', tournament_id: 't1', player_id: 'u1', rationale: 'engine' })
  })
  it('offers live removal for an accepted player of a running or held tournament', () => {
    const accepted = { status: 'ENTRY_STATUS_ACCEPTED' }
    expect(removable({ status: 'TOURNAMENT_STATUS_RUNNING' }, accepted)).toBe(true)
    expect(removable({ status: 'TOURNAMENT_STATUS_ON_HOLD' }, accepted)).toBe(true)
    expect(removable({ status: 'TOURNAMENT_STATUS_REGISTRATION_CLOSED' }, accepted)).toBe(false)
    expect(removable({ status: 'TOURNAMENT_STATUS_COMPLETED' }, accepted)).toBe(false)
    expect(removable({ status: 'TOURNAMENT_STATUS_RUNNING' }, { status: 'ENTRY_STATUS_WITHDRAWN' })).toBe(false)
    expect(removable({ status: 'TOURNAMENT_STATUS_RUNNING' }, { status: 'ENTRY_STATUS_DISQUALIFIED' })).toBe(false)
  })
  it('names errors in Georgian and keeps an unknown code', () => {
    expect(failure('ERROR_CODE_VERSION_CONFLICT')).toMatch(/ამასობაში შეიცვალა/)
    expect(failure('NOT_REGISTERED')).toMatch(/შემადგენლობაში/)
    expect(failure('X_NEW')).toBe('შეცდომა: X_NEW')
  })
})

describe('tournament page helpers', () => {
  it('re-reads only while the tournament can change', () => {
    expect(live('')).toBe(true)
    expect(live('TOURNAMENT_STATUS_RUNNING')).toBe(true)
    expect(live('TOURNAMENT_STATUS_ON_HOLD')).toBe(true)
    expect(live('TOURNAMENT_STATUS_COMPLETED')).toBe(false)
    expect(live('TOURNAMENT_STATUS_CANCELLED')).toBe(false)
  })
  it('orders entries by pairing number, unnumbered last in their order', () => {
    const e = (player_id: string, pairing_number?: number) => ({ player_id, pairing_number })
    expect(byPairingNumber([e('a'), e('b', 2), e('c', 1), e('d')]).map((x) => x.player_id)).toEqual(['c', 'b', 'a', 'd'])
    expect(byPairingNumber(undefined)).toEqual([])
  })
  it('hides planned rounds from the round tabs', () => {
    expect(shownRounds([
      { number: 1, status: 'ROUND_STATUS_CLOSED' },
      { number: 2, status: 'ROUND_STATUS_RUNNING' },
      { number: 3, status: 'ROUND_STATUS_PLANNED' },
    ]).map((r) => r.number)).toEqual([1, 2])
  })
  it('links a tournament into the panel', () => {
    expect(adminTournamentPath('a/b')).toBe('/admin/tournaments/a%2Fb')
  })
})
