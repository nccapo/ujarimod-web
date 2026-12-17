import { describe, expect, it } from 'vitest'
import { againOf, backTarget, deltaText, ratingLine, resultDetails, retryDelay, settled, type Row } from './postgame'

const blitz = { initial_ms: '180000', increment_ms: '2000' }
const rated = (display_rating?: number, display_delta?: number): Row => ({ rated: true, time_control: blitz, rating: display_rating ? { display_rating, display_delta } : undefined })

it('uses the game record for the result before the projected row arrives', () => {
  const record = { game_id: 'g', white_player_id: 'w', black_player_id: 'b', result: 'GAME_RESULT_BLACK_WIN', termination: 'TERMINATION_RESIGNATION' }
  expect(resultDetails(record, 'COLOR_WHITE', null)).toEqual({ outcome: 'LOSS', score: '0-1', termination: 'TERMINATION_RESIGNATION' })
  expect(resultDetails(record, '', null, 'b')).toMatchObject({ outcome: 'WIN', score: '0-1' })
  expect(resultDetails({ ...record, result: 'GAME_RESULT_DRAW' }, 'COLOR_WHITE', null)).toMatchObject({ outcome: 'DRAW', score: '1/2-1/2' })
  expect(resultDetails(null, 'COLOR_BLACK', { outcome: 'LOSS', termination: 'TERMINATION_CHECKMATE' })).toEqual({ outcome: 'LOSS', score: '1-0', termination: 'TERMINATION_CHECKMATE' })
  expect(resultDetails(null, '', null)).toEqual({ outcome: '', score: '', termination: '' })
})

describe('deltaText', () => {
  it('signs the change with a real minus and ±0', () => {
    expect(deltaText(165)).toBe('+165')
    expect(deltaText(-12)).toBe('−12')
    expect(deltaText(0)).toBe('±0')
  })
})

describe('ratingLine', () => {
  it('shows a win', () => {
    expect(ratingLine(rated(1503, 165))).toEqual({ kind: 'change', delta: 165, deltaText: '+165', tone: 'win', after: 1503, afterText: '1503', provisional: false })
  })
  it('shows a loss', () => {
    expect(ratingLine(rated(1488, -12))).toMatchObject({ kind: 'change', deltaText: '−12', tone: 'loss', afterText: '1488' })
  })
  it('shows a draw that changed nothing (protojson leaves out the 0)', () => {
    expect(ratingLine(rated(1500))).toMatchObject({ kind: 'change', delta: 0, deltaText: '±0', tone: 'neutral', afterText: '1500' })
  })
  it('marks a provisional rating', () => {
    expect(ratingLine(rated(1503, 165), { provisional: true })).toMatchObject({ afterText: '1503?', provisional: true })
  })
  it('shows nothing for a casual game (no rated field)', () => {
    expect(ratingLine({ time_control: blitz })).toEqual({ kind: 'none' })
    expect(ratingLine({ rated: false })).toEqual({ kind: 'none' })
  })
  it('shows nothing for an aborted game', () => {
    expect(ratingLine(undefined, { aborted: true, waiting: true })).toEqual({ kind: 'none' })
    expect(ratingLine(rated(1503, 165), { aborted: true })).toEqual({ kind: 'none' })
  })
  it('waits for the row unless the game is known to be casual', () => {
    expect(ratingLine(null, { waiting: true })).toEqual({ kind: 'pending' })
    expect(ratingLine(null, { waiting: true, ratedHint: false })).toEqual({ kind: 'none' })
    expect(ratingLine(null, { waiting: false })).toEqual({ kind: 'none' })
  })
  it('waits for a rated row’s rating, then says it is late', () => {
    expect(ratingLine(rated(), { waiting: true })).toEqual({ kind: 'pending' })
    expect(ratingLine(rated(), { waiting: false })).toEqual({ kind: 'late' })
  })
})

it('settled', () => {
  expect(settled(undefined)).toBe(false)
  expect(settled({ time_control: blitz })).toBe(true)
  expect(settled(rated())).toBe(false)
  expect(settled(rated(1503, 165))).toBe(true)
})

it('retryDelay is quick at first, then slower', () => {
  expect(retryDelay(0)).toBe(700)
  expect(retryDelay(4)).toBe(700)
  expect(retryDelay(5)).toBe(2000)
})

describe('againOf', () => {
  it('takes the pool and rated choice from the row', () => {
    expect(againOf(rated(1503, 165))).toEqual({ pool: { initial_ms: 180_000, increment_ms: 2_000, category: 'Blitz' }, rated: true, label: '3+2' })
    expect(againOf({ time_control: { initial_ms: '600000' } })).toMatchObject({ rated: false, label: '10+0', pool: { category: 'Rapid' } })
  })
  it('falls back to what the lobby stored', () => {
    expect(againOf(undefined, { initial_ms: '60000', increment_ms: '1000', rated: true })).toMatchObject({ rated: true, label: '1+1' })
    expect(againOf({ rated: true }, { initial_ms: '300000', increment_ms: '0' })).toMatchObject({ rated: false, label: '5+0' })
  })
  it('is undefined for an unknown control or nothing at all', () => {
    expect(againOf({ time_control: { initial_ms: '7', increment_ms: '0' } })).toBeUndefined()
    expect(againOf(undefined)).toBeUndefined()
  })
})

describe('backTarget', () => {
  const players = ['w', 'b']
  it('steps back when the game page opened the page', () => {
    expect(backTarget('g1', { fromGame: 'g1' }, 'w', players)).toBe(-1)
  })
  it('opens the game for a player, the record for anyone else', () => {
    expect(backTarget('g1', null, 'b', players)).toBe('/game/g1')
    expect(backTarget('g1', { fromGame: 'other' }, 'x', players)).toBe('/game/g1/moves')
    expect(backTarget('g1', undefined, undefined, players)).toBe('/game/g1/moves')
  })
})
