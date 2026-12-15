// The admin reads that go through the Gateway socket (batch 2026-12-14):
// the combined audit (admin.audit) and the user card's Fair Play sanctions
// and blocks (admin.player-sanctions, admin.player-blocks). The JSON
// mapping lives here only, so a change of the Gateway's shapes stays in
// this file. Pure helpers (CSV export, Tbilisi day bounds, subject links)
// are unit-tested.

import { errorCode, type Gateway, type Msg } from './gateway'
import type { Case, Sanction } from './fairplay'

// ---- admin.audit ----

export type AuditService = 'identity' | 'game' | 'fairplay' | 'tournament' | string

export type AuditEntry = {
  audit_id: string
  service: AuditService
  actor: string
  action: string
  subject_type: string
  subject_id: string
  /** The stored detail as an object ({} when it is not a JSON object). */
  detail: Record<string, unknown>
  /** The stored detail verbatim, for the export. */
  detail_json: string
  occurred_at: string
}

export type AuditFilter = {
  /** Exact stored actor ("" = any): an account id or "cli:<user>". */
  actor?: string
  action?: string
  /** Inclusive, RFC 3339. */
  from?: string
  /** Exclusive, RFC 3339. */
  to?: string
}

export type AuditPage = { entries: AuditEntry[]; next_cursor: string; actions: string[]; unavailable: string[] }

/** AuditPageLimit is the Gateway's per-page bound (1..200). */
export const AuditPageLimit = 200

/** AdminReadError carries the failure code of an admin read ("DISCONNECTED", "AUDIT_ERROR_CODE_FORBIDDEN", …). */
export class AdminReadError extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v))
const strs = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : [])

/** toAuditEntry maps one wire entry; the detail may come as an object (detail) or a string (detail_json). */
export function toAuditEntry(raw: Record<string, unknown>): AuditEntry {
  let detail: Record<string, unknown> = {}
  let json = ''
  if (raw.detail && typeof raw.detail === 'object' && !Array.isArray(raw.detail)) {
    detail = raw.detail as Record<string, unknown>
    json = JSON.stringify(detail)
  } else if (raw.detail !== undefined && raw.detail !== null && typeof raw.detail !== 'string') {
    json = JSON.stringify(raw.detail)
  } else {
    json = str(raw.detail_json ?? raw.detail)
    try {
      const parsed = json ? JSON.parse(json) : {}
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) detail = parsed
    } catch {
      // Not JSON: keep the verbatim text for the export only.
    }
  }
  return {
    audit_id: str(raw.audit_id),
    service: str(raw.service),
    actor: str(raw.actor),
    action: str(raw.action),
    subject_type: str(raw.subject_type),
    subject_id: str(raw.subject_id),
    detail,
    detail_json: json,
    occurred_at: str(raw.occurred_at),
  }
}

/** toAuditPage maps an admin.audit reply payload. */
export function toAuditPage(p: Record<string, unknown> | undefined): AuditPage {
  const list = Array.isArray(p?.entries) ? (p!.entries as Record<string, unknown>[]) : []
  return {
    entries: list.map(toAuditEntry),
    next_cursor: str(p?.next_cursor),
    actions: strs(p?.actions),
    unavailable: strs(p?.unavailable),
  }
}

async function ask(gw: Gateway, m: Msg): Promise<Record<string, unknown>> {
  let r: Msg
  try {
    r = await gw.request(m)
  } catch {
    throw new AdminReadError('TIMEOUT')
  }
  const c = errorCode(r)
  if (c) throw new AdminReadError(c)
  return (r.payload ?? {}) as Record<string, unknown>
}

/** auditMessage is the admin.audit request for a filter and page. */
export function auditMessage(f: AuditFilter, cursor = '', limit = 50, includeActions = false): Msg {
  return {
    type: 'admin.audit',
    ...(f.actor ? { actor: f.actor } : {}),
    ...(f.action ? { action: f.action } : {}),
    ...(f.from ? { from: f.from } : {}),
    ...(f.to ? { to: f.to } : {}),
    ...(cursor ? { cursor } : {}),
    limit,
    ...(includeActions ? { include_actions: true } : {}),
  }
}

export async function readAudit(gw: Gateway, f: AuditFilter, cursor = '', limit = 50, includeActions = false): Promise<AuditPage> {
  return toAuditPage(await ask(gw, auditMessage(f, cursor, limit, includeActions)))
}

// ---- admin.player-sanctions ----

export type SanctionState = 'SCHEDULED' | 'ACTIVE' | 'EXPIRED' | 'REVOKED' | string

export type PlayerSanction = {
  sanction: Sanction
  state: SanctionState
  case_kind?: string
  tournament_id?: string
  game_id?: string
  decision_revision?: number
  latest_decision_revision?: number
  revoked_at?: string
  revoked_by?: string
  revoke_reason?: string
  restored_at?: string
  restored_by?: string
  restore_reason?: string
}

export type PlayerSanctions = { entries: PlayerSanction[]; open_cases: Case[]; truncated: boolean }

/** shortEnum strips the proto prefix: SANCTION_STATE_ACTIVE → ACTIVE. */
export const shortEnum = (v: unknown, prefix: string) => str(v).replace(new RegExp(`^${prefix}`), '')

export function toPlayerSanctions(p: Record<string, unknown>): PlayerSanctions {
  const entries = Array.isArray(p.entries) ? (p.entries as Record<string, unknown>[]) : []
  // An older reply without entries still has the plain sanctions.
  const plain = entries.length === 0 && Array.isArray(p.sanctions) ? (p.sanctions as Sanction[]) : []
  return {
    entries: [
      ...entries.map((e) => ({ ...(e as PlayerSanction), sanction: (e.sanction ?? {}) as Sanction, state: shortEnum(e.state, 'SANCTION_STATE_') })),
      ...plain.map((s) => ({ sanction: s, state: s.status === 'SANCTION_STATUS_REVOKED' ? 'REVOKED' : 'ACTIVE' })),
    ],
    open_cases: Array.isArray(p.open_cases) ? (p.open_cases as Case[]) : [],
    truncated: p.truncated === true,
  }
}

export async function readPlayerSanctions(gw: Gateway, playerId: string): Promise<PlayerSanctions> {
  return toPlayerSanctions(await ask(gw, { type: 'admin.player-sanctions', player_id: playerId }))
}

// ---- admin.player-blocks ----

/** BlockRow is one block; player_id is the other player (organizer_id: the Organizer, for organizer blocks). */
export type BlockRow = { player_id: string; handle: string; blocked_at?: string; closed?: boolean; organizer_id?: string }

export type PlayerBlocks = {
  /** Players this player blocked. */
  blockedByPlayer: BlockRow[]
  /** Players who blocked this player. */
  blockingPlayer: BlockRow[]
  /** Organizers who blocked this player from their Challengers. */
  blockedByOrganizers: BlockRow[]
  /** Blocks this player made as an Organizer. */
  blocksMade: BlockRow[]
  truncated: boolean
  /** "matchmaking" / "tournament" when that half could not be read. */
  unavailable: string[]
}

const rows = (v: unknown): BlockRow[] => (Array.isArray(v) ? (v as BlockRow[]) : [])

export function toPlayerBlocks(p: Record<string, unknown>): PlayerBlocks {
  const pb = (p.player_blocks ?? p) as Record<string, unknown>
  const ob = (p.organizer_blocks ?? p) as Record<string, unknown>
  return {
    blockedByPlayer: rows(pb.blocked_by_player),
    blockingPlayer: rows(pb.blocking_player),
    blockedByOrganizers: rows(ob.blocked_by_organizers),
    blocksMade: rows(ob.blocks_made),
    truncated: pb.blocked_by_player_truncated === true || pb.blocking_player_truncated === true,
    unavailable: strs(p.unavailable),
  }
}

export async function readPlayerBlocks(gw: Gateway, playerId: string): Promise<PlayerBlocks> {
  return toPlayerBlocks(await ask(gw, { type: 'admin.player-blocks', player_id: playerId }))
}

// ---- pure helpers ----

/**
 * tbilisiDay turns a calendar day (YYYY-MM-DD, from a date input) into the
 * instant it starts in Asia/Tbilisi (UTC+4 all year, no DST since 2005);
 * nextDay = true gives the start of the following day (an exclusive "to").
 */
export function tbilisiDay(ymd: string, nextDay = false): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ''
  const t = Date.parse(`${ymd}T00:00:00+04:00`)
  if (Number.isNaN(t)) return ''
  return new Date(t + (nextDay ? 86_400_000 : 0)).toISOString()
}

/** subjectLink is where an audited object opens, or null. */
export function subjectLink(type: string, id: string): string | null {
  if (!id) return null
  const e = encodeURIComponent(id)
  switch (type) {
    case 'account':
      return `/admin/users/${e}`
    case 'tournament':
      return `/admin/tournaments/${e}`
    case 'case':
      return `/admin/fairplay/case/${e}`
    case 'game':
      return `/game/${e}`
  }
  return null
}

export const ExportCap = 10_000
export const csvColumns = ['occurred_at', 'service', 'actor', 'actor_handle', 'action', 'subject_type', 'subject_id', 'detail_json'] as const

/**
 * csvCell escapes one cell (RFC 4180) and defuses spreadsheet formulas: a
 * cell starting with = + - @ (or a tab / carriage return) gets a leading
 * apostrophe.
 */
export function csvCell(v: unknown): string {
  let s = v === undefined || v === null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** csvRow is one entry as a CSV line (without the line break). */
export function csvRow(e: AuditEntry, actorHandle: string): string {
  const cells: Record<(typeof csvColumns)[number], string> = {
    occurred_at: e.occurred_at,
    service: e.service,
    actor: e.actor,
    actor_handle: actorHandle,
    action: e.action,
    subject_type: e.subject_type,
    subject_id: e.subject_id,
    detail_json: e.detail_json,
  }
  return csvColumns.map((c) => csvCell(cells[c])).join(',')
}

/** toCSV builds the file: a UTF-8 BOM (Excel reads Georgian then), the header and CRLF lines. */
export function toCSV(entries: AuditEntry[], handleOf: (actor: string) => string): string {
  return '﻿' + [csvColumns.join(','), ...entries.map((e) => csvRow(e, handleOf(e.actor)))].join('\r\n') + '\r\n'
}

/**
 * collectAudit pages through the audit with one filter until there is no
 * next page or the cap is reached. Returns the entries (at most cap), the
 * services that were unavailable on any page, and whether it stopped at
 * the cap.
 */
export async function collectAudit(
  page: (cursor: string, limit: number) => Promise<AuditPage>,
  cap = ExportCap,
  onProgress?: (n: number) => void,
): Promise<{ entries: AuditEntry[]; unavailable: string[]; capped: boolean }> {
  const out: AuditEntry[] = []
  const unavailable = new Set<string>()
  let cursor = ''
  for (;;) {
    const p = await page(cursor, Math.min(AuditPageLimit, cap - out.length))
    p.unavailable.forEach((s) => unavailable.add(s))
    out.push(...p.entries.slice(0, cap - out.length))
    onProgress?.(out.length)
    if (out.length >= cap) return { entries: out, unavailable: [...unavailable], capped: !!p.next_cursor || p.entries.length > 0 }
    if (!p.next_cursor || p.entries.length === 0) return { entries: out, unavailable: [...unavailable], capped: false }
    cursor = p.next_cursor
  }
}

/** detailSummary is a short line for the table: the reason first, then the other keys. */
export function detailSummary(d: Record<string, unknown>): string {
  const parts: string[] = []
  if (d.reason !== undefined && d.reason !== '') parts.push(String(d.reason))
  for (const [k, v] of Object.entries(d)) {
    if (k === 'reason' || v === undefined || v === null || v === '') continue
    parts.push(`${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
  }
  return parts.join(' · ')
}

/** adminReadMessage is the Georgian text of a failed admin read (by its code). */
export function adminReadMessage(code: string, what = 'მონაცემები'): string {
  if (code === 'DISCONNECTED' || code === 'TIMEOUT') return 'კავშირი შეწყდა — სცადე თავიდან, როცა კავშირი აღდგება.'
  if (code === 'UNKNOWN_TYPE') return 'Gateway-ს ეს მოთხოვნა ჯერ არ აქვს (ძველი ვერსია).'
  if (/(^|_)FORBIDDEN$/.test(code)) return 'ამის უფლება არ გაქვს.'
  if (/(^|_)OVERLOADED$/.test(code)) return 'სერვერი გადატვირთულია — სცადე ცოტა ხანში.'
  if (/(^|_)INVALID_ARGUMENT$/.test(code)) return 'ფილტრი არასწორია — შეამოწმე თარიღები და ველები.'
  if (/(^|_)NOT_FOUND$/.test(code)) return 'ვერ მოიძებნა.'
  if (/DEPENDENCY_UNAVAILABLE$|UNAVAILABLE$/.test(code)) return `${what} დროებით მიუწვდომელია — სცადე თავიდან.`
  return `${what} ვერ ჩაიტვირთა (${code}).`
}

/** serviceLabels names the services in the "unavailable" banner. */
export const serviceLabels: Record<string, string> = {
  identity: 'Identity (ანგარიშები)',
  game: 'Game (პარტიები, ინციდენტები)',
  fairplay: 'Fair Play',
  tournament: 'Tournament (ტურნირები)',
  matchmaking: 'Matchmaking (მოთამაშეების ბლოკები)',
}
