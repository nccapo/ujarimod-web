import { describe, expect, it } from 'vitest'
import {
  deadlineLabel,
  isParty,
  tournamentActions,
  envName,
  remainingMs,
  sameTbilisiDay,
  span,
  summarizeTournaments,
  counterTarget,
  listTab,
  summarizeVerifications,
  tbilisi,
  tbilisiDated,
  tone,
} from './model'

const H = 3_600_000
const now = Date.parse('2026-12-10T11:03:00Z') // 15:03 in Tbilisi

describe('environment badge', () => {
  it('is dev locally and production when a build names nothing', () => {
    expect(envName(true, undefined)).toBe('dev')
    expect(envName(false, undefined)).toBe('production')
    expect(envName(false, 'staging')).toBe('staging')
    expect(envName(false, 'qa')).toBe('production')
  })
})

describe('verification deadline (48 hours)', () => {
  it('counts down from the submission', () => {
    expect(remainingMs(new Date(now - 37 * H).toISOString(), now)).toBe(11 * H)
  })
  it('warns under 12 hours and flags an overdue request', () => {
    expect(tone(13 * H)).toBe('neutral')
    expect(tone(11 * H)).toBe('warning')
    expect(tone(0)).toBe('danger')
    expect(tone(-H)).toBe('danger')
  })
  it('prints hours and minutes', () => {
    expect(span(11 * H + 5 * 60_000)).toBe('11 სთ 05 წთ')
    expect(span(40 * 60_000)).toBe('40 წთ')
    expect(deadlineLabel(11 * H)).toBe('დარჩა 11 სთ 00 წთ')
    expect(deadlineLabel(-(H + 33 * 60_000))).toBe('ვადა გავიდა · 1 სთ 33 წთ')
  })
  it('summarizes the queue by kind and the oldest request', () => {
    const s = summarizeVerifications([
      { kind: 'ORGANIZER', submitted_at: new Date(now - 10 * H).toISOString() },
      { kind: 'ORGANIZER', submitted_at: new Date(now - 37 * H).toISOString() },
      { kind: 'TITLE', submitted_at: new Date(now - 2 * H).toISOString() },
    ], now)
    expect(s).toEqual({ total: 3, organizer: 2, title: 1, oldestRemaining: 11 * H })
    expect(summarizeVerifications([], now).oldestRemaining).toBeNull()
  })
})

describe('Tbilisi time', () => {
  it('prints a Georgian month in Tbilisi time', () => {
    expect(tbilisi(now)).toBe('10 დეკ, 15:03')
    expect(tbilisi(Date.parse('2026-12-31T21:05:00Z'))).toBe('1 იან, 01:05')
  })
  it('prints the year for tournament dates, by the Tbilisi calendar', () => {
    expect(tbilisiDated(now)).toBe('10 დეკ 2026, 15:03')
    expect(tbilisiDated(Date.parse('2026-12-31T21:05:00Z'))).toBe('1 იან 2027, 01:05')
  })
})

describe('tournament counters', () => {
  it('uses the Tbilisi calendar day', () => {
    // 21:30 UTC on 10 Dec is already 11 Dec in Tbilisi (UTC+4).
    expect(sameTbilisiDay(Date.parse('2026-12-10T21:30:00Z'), now)).toBe(false)
    expect(sameTbilisiDay(Date.parse('2026-12-10T19:30:00Z'), now)).toBe(true)
  })
  it('counts held, running and today', () => {
    const s = summarizeTournaments([
      { tournament_id: 'a', name: 'Open 100', status: 'TOURNAMENT_STATUS_ON_HOLD', starts_at: '2026-12-10T08:00:00Z' },
      { tournament_id: 'b', name: 'Masters', status: 'TOURNAMENT_STATUS_RUNNING', starts_at: '2026-12-10T09:00:00Z' },
      { tournament_id: 'c', name: 'Grand Slam', status: 'TOURNAMENT_STATUS_REGISTRATION_OPEN', starts_at: '2026-12-12T09:00:00Z' },
    ], now)
    expect(s.held.map((t) => t.name)).toEqual(['Open 100'])
    expect(s.running).toBe(1)
    expect(s.today.map((t) => t.tournament_id)).toEqual(['a', 'b'])
  })
  it('leads a counter to the one tournament, or to the tab that holds them all', () => {
    const t = (tournament_id: string, status: string) => ({ tournament_id, status })
    expect(counterTarget([t('a b', 'TOURNAMENT_STATUS_ON_HOLD')])).toBe('/admin/tournaments/a%20b')
    expect(counterTarget([])).toBe('/admin/tournaments')
    expect(counterTarget([t('a', 'TOURNAMENT_STATUS_ON_HOLD'), t('b', 'TOURNAMENT_STATUS_RUNNING')])).toBe('/admin/tournaments')
    expect(counterTarget([t('a', 'TOURNAMENT_STATUS_REGISTRATION_OPEN'), t('b', 'TOURNAMENT_STATUS_REGISTRATION_OPEN')])).toBe('/admin/tournaments?tab=open')
    expect(counterTarget([t('a', 'TOURNAMENT_STATUS_REGISTRATION_CLOSED'), t('b', 'TOURNAMENT_STATUS_REGISTRATION_OPEN')])).toBe('/admin/tournaments')
  })
  it('finds the list tab of a status', () => {
    expect(listTab('TOURNAMENT_STATUS_REGISTRATION_CLOSED')).toBe('upcoming')
    expect(listTab('TOURNAMENT_STATUS_ON_HOLD')).toBe('running')
    expect(listTab('TOURNAMENT_STATUS_CANCELLED')).toBe('finished')
    expect(listTab('SOMETHING_NEW')).toBe('running')
  })
})

describe('tournament admin actions', () => {
  it('offers hold while running, resume and cancel while held, cancel before the start', () => {
    expect(tournamentActions('TOURNAMENT_STATUS_RUNNING')).toEqual({ hold: true, resume: false, cancel: false })
    expect(tournamentActions('TOURNAMENT_STATUS_ON_HOLD')).toEqual({ hold: false, resume: true, cancel: true })
    expect(tournamentActions('TOURNAMENT_STATUS_REGISTRATION_OPEN')).toEqual({ hold: false, resume: false, cancel: true })
    expect(tournamentActions('TOURNAMENT_STATUS_COMPLETED')).toEqual({ hold: false, resume: false, cancel: false })
  })
})

describe('Fair Play recusal', () => {
  it('finds the admin as the accused or a reporter', () => {
    const c = { accused_id: 'a' }
    expect(isParty('a', c)).toBe(true)
    expect(isParty('b', c, [{ reporter_id: 'b' }])).toBe(true)
    expect(isParty('c', c, [{ reporter_id: 'b' }])).toBe(false)
    expect(isParty(undefined, c)).toBe(false)
  })
})
