import { describe, expect, it } from 'vitest'
import {
  deadlineLabel,
  isParty,
  tournamentActions,
  envName,
  readChoice,
  remainingMs,
  resolveTheme,
  sameTbilisiDay,
  span,
  summarizeTournaments,
  summarizeVerifications,
  tbilisi,
  tone,
} from './model'

const H = 3_600_000
const now = Date.parse('2026-12-10T11:03:00Z') // 15:03 in Tbilisi

describe('admin theme', () => {
  it('follows the system until a theme is chosen', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
  it('reads only a known stored choice', () => {
    expect(readChoice('dark')).toBe('dark')
    expect(readChoice('blue')).toBe('system')
    expect(readChoice(null)).toBe('system')
  })
})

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
})

describe('tournament counters', () => {
  it('uses the Tbilisi calendar day', () => {
    // 21:30 UTC on 10 Dec is already 11 Dec in Tbilisi (UTC+4).
    expect(sameTbilisiDay(Date.parse('2026-12-10T21:30:00Z'), now)).toBe(false)
    expect(sameTbilisiDay(Date.parse('2026-12-10T19:30:00Z'), now)).toBe(true)
  })
  it('counts held, running and today', () => {
    const s = summarizeTournaments([
      { name: 'Open 100', status: 'TOURNAMENT_STATUS_ON_HOLD', starts_at: '2026-12-10T08:00:00Z' },
      { name: 'Masters', status: 'TOURNAMENT_STATUS_RUNNING', starts_at: '2026-12-10T09:00:00Z' },
      { name: 'Grand Slam', status: 'TOURNAMENT_STATUS_REGISTRATION_OPEN', starts_at: '2026-12-12T09:00:00Z' },
    ], now)
    expect(s.held.map((t) => t.name)).toEqual(['Open 100'])
    expect(s.running).toBe(1)
    expect(s.today).toBe(2)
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
