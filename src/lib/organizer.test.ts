import { describe, expect, it } from 'vitest'
import {
  canCancel,
  cancelChallengerMsg,
  createChallengerMsg,
  formatTbilisi,
  isoToTbilisi,
  organizerFailure,
  startProblems,
  tbilisiToISO,
  tbilisiWeek,
} from './organizer'

describe('Tbilisi time', () => {
  it('reads a datetime-local value as UTC+4 all year', () => {
    expect(tbilisiToISO('2027-01-14T19:00')).toBe('2027-01-14T15:00:00.000Z')
    expect(tbilisiToISO('2027-07-01T03:30')).toBe('2027-06-30T23:30:00.000Z')
    expect(tbilisiToISO('nonsense')).toBe('')
    expect(isoToTbilisi('2027-06-30T23:30:00Z')).toBe('2027-07-01T03:30')
    expect(formatTbilisi('2027-01-14T15:00:00Z')).toBe('2027-01-14 19:00')
  })
  it('finds the Monday of the Tbilisi week', () => {
    // Sunday 2027-01-17 23:30 Tbilisi is still the week of Monday the 11th.
    expect(tbilisiWeek('2027-01-17T19:30:00Z')).toBe('2027-01-11')
    // Sunday 21:00 UTC is already Monday 01:00 in Tbilisi.
    expect(tbilisiWeek('2027-01-17T21:00:00Z')).toBe('2027-01-18')
    expect(tbilisiWeek('2027-01-11T00:00:00Z')).toBe('2027-01-11')
  })
})

describe('startProblems', () => {
  const now = new Date('2027-01-10T08:00:00Z') // 12:00 Tbilisi, Sunday
  it('accepts a start in a free week', () => {
    expect(startProblems('2027-01-12T19:00', [], now)).toEqual([])
  })
  it('flags short lead time, used weeks, far starts and 29 February', () => {
    expect(startProblems('2027-01-10T14:00', [], now)).toHaveLength(1)
    expect(startProblems('2027-01-12T19:00', ['2027-01-11'], now)).toHaveLength(1)
    expect(startProblems('2027-06-01T19:00', [], now)).toHaveLength(1)
    expect(startProblems('2028-02-29T19:00', [], new Date('2028-02-20T00:00:00Z')).some((p) => p.includes('29'))).toBe(true)
    expect(startProblems('', [], now)).toHaveLength(1)
  })
})

describe('canCancel', () => {
  const t = { status: 'TOURNAMENT_STATUS_REGISTRATION_OPEN', starts_at: '2027-01-12T15:00:00Z' }
  it('allows cancelling until 2 hours before the start', () => {
    expect(canCancel(t, new Date('2027-01-12T13:00:00Z'))).toBe(true)
    expect(canCancel(t, new Date('2027-01-12T13:00:01Z'))).toBe(false)
    expect(canCancel({ ...t, status: 'TOURNAMENT_STATUS_CANCELLED' }, new Date('2027-01-11T00:00:00Z'))).toBe(false)
  })
})

describe('message builders', () => {
  it('builds create and cancel messages', () => {
    expect(createChallengerMsg({ name: ' Friday Blitz ', initial_ms: 180_000, increment_ms: 2_000, rounds: 5, startLocal: '2027-01-15T19:00' })).toEqual({
      type: 'tournament.create-challenger',
      name: 'Friday Blitz',
      pool: { initial_ms: 180_000, increment_ms: 2_000 },
      rounds: 5,
      starts_at: '2027-01-15T15:00:00.000Z',
    })
    expect(cancelChallengerMsg({ tournament_id: 't1', version: '3' }, ' ill ')).toEqual({
      type: 'tournament.cancel-challenger', tournament_id: 't1', expected_version: '3', reason: 'ill',
    })
  })
  it('maps codes to messages', () => {
    expect(organizerFailure('ERROR_CODE_WEEKLY_LIMIT')).toContain('კვირაში')
    expect(organizerFailure('ERROR_CODE_X')).toBe('შეცდომა: ERROR_CODE_X')
  })
})
