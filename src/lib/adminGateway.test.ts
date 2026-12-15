import { describe, expect, it } from 'vitest'
import {
  adminReadMessage,
  auditMessage,
  collectAudit,
  csvCell,
  detailSummary,
  subjectLink,
  tbilisiDay,
  toAuditEntry,
  toAuditPage,
  toCSV,
  toPlayerBlocks,
  toPlayerSanctions,
  type AuditEntry,
  type AuditPage,
} from './adminGateway'

const entry = (i: number): AuditEntry => ({
  audit_id: `a${i}`, service: 'identity', actor: 'cli:nika', action: 'account-suspended', subject_type: 'account',
  subject_id: 's', detail: {}, detail_json: '{}', occurred_at: '2026-12-14T10:00:00Z',
})

describe('admin.audit mapping', () => {
  it('keeps an object detail and its JSON', () => {
    const e = toAuditEntry({ audit_id: '1', service: 'tournament', detail: { reason: 'x', round: 3 }, occurred_at: 't' })
    expect(e.detail).toEqual({ reason: 'x', round: 3 })
    expect(e.detail_json).toBe('{"reason":"x","round":3}')
  })
  it('parses a detail_json string and tolerates junk', () => {
    expect(toAuditEntry({ detail_json: '{"a":1}' }).detail).toEqual({ a: 1 })
    expect(toAuditEntry({ detail_json: 'nope' })).toMatchObject({ detail: {}, detail_json: 'nope' })
    expect(toAuditEntry({}).detail_json).toBe('')
  })
  it('defaults missing arrays (protojson omits them)', () => {
    expect(toAuditPage({})).toEqual({ entries: [], next_cursor: '', actions: [], unavailable: [] })
    expect(toAuditPage({ entries: [{ audit_id: 'x' }], unavailable: ['game'], next_cursor: 'c' }).unavailable).toEqual(['game'])
  })
  it('sends only the filters that are set', () => {
    expect(auditMessage({ actor: '', action: 'tournament.hold', from: '', to: '' }, '', 50, true)).toEqual({ type: 'admin.audit', action: 'tournament.hold', limit: 50, include_actions: true })
    expect(auditMessage({ actor: 'cli:x' }, 'cur', 200)).toEqual({ type: 'admin.audit', actor: 'cli:x', cursor: 'cur', limit: 200 })
  })
})

describe('Tbilisi days', () => {
  it('starts a day at 00:00 UTC+4 and ends it exclusively at the next', () => {
    expect(tbilisiDay('2026-12-14')).toBe('2026-12-13T20:00:00.000Z')
    expect(tbilisiDay('2026-12-14', true)).toBe('2026-12-14T20:00:00.000Z')
    expect(tbilisiDay('2026-06-30', true)).toBe('2026-06-30T20:00:00.000Z')
    expect(tbilisiDay('')).toBe('')
    expect(tbilisiDay('14.12.2026')).toBe('')
  })
})

describe('subject links', () => {
  it('opens each kind of object', () => {
    expect(subjectLink('account', 'a')).toBe('/admin/users/a')
    expect(subjectLink('tournament', 't')).toBe('/admin/tournaments/t')
    expect(subjectLink('case', 'c')).toBe('/admin/fairplay/case/c')
    expect(subjectLink('game', 'g')).toBe('/game/g')
    expect(subjectLink('incident', 'i')).toBeNull()
    expect(subjectLink('account', '')).toBeNull()
  })
})

describe('CSV export', () => {
  it('escapes quotes, commas and line breaks', () => {
    expect(csvCell('plain')).toBe('plain')
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('two\nlines')).toBe('"two\nlines"')
    expect(csvCell(undefined)).toBe('')
  })
  it('defuses spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('+1')).toBe("'+1")
    expect(csvCell('-5')).toBe("'-5")
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvCell('\tx')).toBe("'\tx")
  })
  it('writes a BOM, the header and CRLF rows in the agreed column order', () => {
    const csv = toCSV([{ ...entry(1), detail_json: '{"reason":"spam, abuse"}' }], () => 'nika')
    expect(csv.startsWith('﻿occurred_at,service,actor,actor_handle,action,subject_type,subject_id,detail_json\r\n')).toBe(true)
    expect(csv).toContain('2026-12-14T10:00:00Z,identity,cli:nika,nika,account-suspended,account,s,"{""reason"":""spam, abuse""}"\r\n')
  })
  it('pages until the end and gathers unavailable services', async () => {
    const pages: Record<string, AuditPage> = {
      '': { entries: [entry(1), entry(2)], next_cursor: 'c1', actions: [], unavailable: ['game'] },
      c1: { entries: [entry(3)], next_cursor: '', actions: [], unavailable: [] },
    }
    const r = await collectAudit(async (c) => pages[c])
    expect(r.entries.map((e) => e.audit_id)).toEqual(['a1', 'a2', 'a3'])
    expect(r).toMatchObject({ unavailable: ['game'], capped: false })
  })
  it('stops at the cap and asks for no more than is left', async () => {
    const limits: number[] = []
    let n = 0
    const r = await collectAudit(async (_c, limit) => {
      limits.push(limit)
      return { entries: Array.from({ length: limit }, () => entry(n++)), next_cursor: 'more', actions: [], unavailable: [] }
    }, 450)
    expect(r.entries).toHaveLength(450)
    expect(r.capped).toBe(true)
    expect(limits).toEqual([200, 200, 50])
  })
})

describe('user card reads', () => {
  it('maps player-sanctions entries and their state', () => {
    const s = toPlayerSanctions({
      entries: [{ sanction: { sanction_id: 's1', scope: 'SANCTION_SCOPE_GAME_MOVES', status: 'SANCTION_STATUS_ACTIVE' }, state: 'SANCTION_STATE_SCHEDULED' }],
      truncated: true,
    })
    expect(s.entries[0].state).toBe('SCHEDULED')
    expect(s.open_cases).toEqual([])
    expect(s.truncated).toBe(true)
    expect(toPlayerSanctions({}).entries).toEqual([])
  })
  it('maps both halves of player-blocks and what was unavailable', () => {
    const b = toPlayerBlocks({
      player_blocks: { blocked_by_player: [{ player_id: 'p', handle: '', closed: true }], blocking_player_truncated: true },
      unavailable: ['tournament'],
    })
    expect(b.blockedByPlayer[0].closed).toBe(true)
    expect(b.blockingPlayer).toEqual([])
    expect(b.blockedByOrganizers).toEqual([])
    expect(b.truncated).toBe(true)
    expect(b.unavailable).toEqual(['tournament'])
  })
})

describe('messages', () => {
  it('summarises a detail with the reason first', () => {
    expect(detailSummary({ sessions_revoked: '2', reason: 'სპამი' })).toBe('სპამი · sessions_revoked: 2')
    expect(detailSummary({})).toBe('')
  })
  it('maps read failures', () => {
    expect(adminReadMessage('FORBIDDEN')).toBe('ამის უფლება არ გაქვს.')
    expect(adminReadMessage('DEPENDENCY_UNAVAILABLE', 'აუდიტი')).toContain('აუდიტი დროებით')
    expect(adminReadMessage('OVERLOADED')).toContain('გადატვირთულია')
    expect(adminReadMessage('INVALID_ARGUMENT')).toContain('ფილტრი')
    expect(adminReadMessage('DISCONNECTED')).toContain('კავშირი')
  })
})
