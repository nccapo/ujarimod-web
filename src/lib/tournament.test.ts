import { describe, expect, it } from 'vitest'
import { actions, correctable, engineLabel, place, playable, points, reinstatable, resultChoices, score, seat } from './tournament'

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
