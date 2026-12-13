import { describe, expect, it } from 'vitest'
import { categories, failure, findingLabels, gamesAgainst, isAdmin, reportable, reportStatusLabels, reportTemplates, reportText, sanctionActions, textError } from './fairplay'

const hour = 60 * 60 * 1000
const now = Date.parse('2026-11-04T12:00:00Z')
const ago = (h: number) => new Date(now - h * hour).toISOString()

describe('report window', () => {
  it('accepts a game finished in the last 24 hours only', () => {
    expect(reportable(ago(1), now)).toBe(true)
    expect(reportable(ago(23.9), now)).toBe(true)
    expect(reportable(ago(24), now)).toBe(false)
    expect(reportable(undefined, now)).toBe(false)
    expect(reportable('nonsense', now)).toBe(false)
  })
  it('keeps my reportable games against one player', () => {
    const games = [
      { game_id: 'a', opponent: { player_id: 'p1' }, finished_at: ago(2) },
      { game_id: 'b', opponent: { player_id: 'p2' }, finished_at: ago(2) },
      { game_id: 'c', opponent: { player_id: 'p1' }, finished_at: ago(30) },
    ]
    expect(gamesAgainst(games, 'p1', now).map((g) => g.game_id)).toEqual(['a'])
  })
})

describe('texts', () => {
  it('bounds descriptions like the server', () => {
    expect(textError('  ')).not.toBe('')
    expect(textError('ok')).toBe('')
    expect(textError('ა'.repeat(2000))).toBe('')
    expect(textError('ა'.repeat(2001))).not.toBe('')
  })
  it('explains error codes in Georgian and falls back to the code', () => {
    expect(failure('ERROR_CODE_REPORTING_CLOSED')).toContain('24 საათის')
    expect(failure('ERROR_CODE_RECUSED')).toContain('მონაწილე')
    expect(failure('ERROR_CODE_DUPLICATE_REPORT')).not.toContain('ERROR_CODE')
    expect(failure('ERROR_CODE_SOMETHING_NEW')).toContain('ERROR_CODE_SOMETHING_NEW')
  })
  it('shows a reporter only received or reviewed', () => {
    expect(Object.keys(reportStatusLabels)).toEqual(['REPORT_STATUS_RECEIVED', 'REPORT_STATUS_REVIEWED'])
    expect(findingLabels.FINDING_VIOLATION_CONFIRMED).toBeTruthy()
  })
})

describe('admin helpers', () => {
  it('reads the admin role', () => {
    expect(isAdmin({ roles: ['admin'] })).toBe(true)
    expect(isAdmin({ roles: [] })).toBe(false)
    expect(isAdmin(null)).toBe(false)
  })
  it('offers revoke for an active sanction and restore for a lifted one, before its end', () => {
    const future = new Date(Date.now() + hour).toISOString()
    const past = new Date(Date.now() - hour).toISOString()
    expect(sanctionActions({ status: 'SANCTION_STATUS_ACTIVE', ends_at: future })).toEqual({ revoke: true, restore: false })
    expect(sanctionActions({ status: 'SANCTION_STATUS_REVOKED', ends_at: future })).toEqual({ revoke: false, restore: true })
    expect(sanctionActions({ status: 'SANCTION_STATUS_REVOKED', ends_at: past })).toEqual({ revoke: false, restore: false })
  })
})

describe('report templates', () => {
  it('maps every template to a category the server knows, with unique keys', () => {
    const known = new Set<string>(categories.map((c) => c.key))
    for (const t of reportTemplates) expect(known.has(t.category)).toBe(true)
    expect(new Set(reportTemplates.map((t) => t.key)).size).toBe(reportTemplates.length)
  })
  it('gives every template but "other" a sentence that passes the server check', () => {
    for (const t of reportTemplates) expect(textError(t.text) === '').toBe(t.key !== 'other')
  })
  it('puts the details after the sentence, and needs details for "other"', () => {
    const engine = reportTemplates.find((t) => t.key === 'engine')!
    expect(reportText(engine, '')).toBe(engine.text)
    expect(reportText(engine, '  სვლა 23  ')).toBe(`${engine.text}\n\nსვლა 23`)
    expect(reportText({ text: '' }, '  ')).toBe('')
    expect(reportText({ text: '' }, ' ჩატი ')).toBe('ჩატი')
  })
})
