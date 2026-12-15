// Closed-beta invitations from the admin panel (admin plan Phase 2, item 1;
// Identity README "Admin invitations"). Plain HTTP to Identity with the
// in-memory access token, like the user screens. The code exists in
// plaintext only in the create response: the panel keeps it in component
// state until the admin closes it, and never in the URL or storage.

import { adminError, MaxReason } from './accounts'
import { ApiError } from './identity'
import { bearerCall } from './verification'

export type InviteStatus = 'ACTIVE' | 'USED_UP' | 'EXPIRED' | 'REVOKED'

/** Invite is one invitation as Identity lists it (never with its code). */
export type Invite = {
  invite_id: string
  note: string
  status: InviteStatus | string
  max_uses: number
  uses: number
  expires_at: string | null
  revoked_at: string | null
  created_at: string
  /** The admin's account id, or "cli:<user>" for an invite made from the shell. */
  created_by: string
}

export type InvitePage = { invites: Invite[]; next_cursor: string | null }
export type CreatedInvite = { code: string; invite: Invite }
export type NewInviteForm = { note: string; reason: string; max_uses: number; expires_in_hours: number }

/** Identity's bounds (service/admin_invites.go). */
export const NoteMax = 500
export const MaxUses = 10000
export const PageSize = 50
export { MaxReason }

const seg = encodeURIComponent

export const invites = {
  list: (t: string, status: InviteStatus | '', cursor = '', limit = PageSize) => {
    const q = new URLSearchParams({ limit: String(limit) })
    if (status) q.set('status', status)
    if (cursor) q.set('cursor', cursor)
    return bearerCall<InvitePage>(t, `/v1/admin/invites?${q}`).then((r) => ({ invites: r.invites ?? [], next_cursor: r.next_cursor ?? null }))
  },
  /** create returns the code once; the response is not cached. */
  create: (t: string, f: NewInviteForm) =>
    bearerCall<CreatedInvite>(t, '/v1/admin/invites', {
      method: 'POST',
      cache: 'no-store',
      body: JSON.stringify({ note: f.note.trim(), reason: f.reason.trim(), max_uses: f.max_uses, expires_in_hours: f.expires_in_hours }),
    }),
  revoke: (t: string, id: string, reason: string) =>
    bearerCall<{ changed: boolean; invite: Invite }>(t, `/v1/admin/invites/${seg(id)}/revoke`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason.trim() }),
    }),
}

// ---- pure helpers ----

/** expiryChoices are the lifetimes the form offers; 0 means the code never expires. */
export const expiryChoices = [
  { hours: 24 * 7, label: '7 დღე' },
  { hours: 24 * 30, label: '30 დღე' },
  { hours: 24 * 90, label: '90 დღე' },
  { hours: 24 * 365, label: '1 წელი' },
  { hours: 0, label: 'უვადო' },
] as const
/** DefaultExpiryHours is Identity's default (720 h). */
export const DefaultExpiryHours = 24 * 30

/** noteOK checks the note the way Identity does: required, one line, at most 500 characters. */
export function noteOK(note: string): boolean {
  const s = note.trim()
  const n = [...s].length
  return n > 0 && n <= NoteMax && !/\p{Cc}/u.test(s)
}

/** usesOK checks the number of signups a code allows: a whole number 1..10000. */
export function usesOK(v: string | number): boolean {
  const s = String(v).trim()
  if (!/^\d+$/.test(s)) return false
  const n = Number(s)
  return n >= 1 && n <= MaxUses
}

/** revocable says whether revoking still changes anything: only a code a signup can redeem. */
export const revocable = (i: Pick<Invite, 'status'>) => i.status === 'ACTIVE'

/** usesText is "uses / max". */
export const usesText = (i: Pick<Invite, 'uses' | 'max_uses'>) => `${i.uses} / ${i.max_uses}`

// ---- labels and errors (Georgian UI) ----

export const inviteTabs: { key: InviteStatus | ''; label: string }[] = [
  { key: 'ACTIVE', label: 'აქტიური' },
  { key: 'USED_UP', label: 'ამოწურული' },
  { key: 'EXPIRED', label: 'ვადაგასული' },
  { key: 'REVOKED', label: 'გაუქმებული' },
  { key: '', label: 'ყველა' },
]

/** tabOf reads the ?status= of the address bar; anything unknown is the ACTIVE tab. */
export function tabOf(s: string | null): InviteStatus | '' {
  if (s === 'all') return ''
  return (inviteTabs.find((t) => t.key && t.key === s)?.key ?? 'ACTIVE') as InviteStatus | ''
}

export const inviteStatusLabels: Record<string, { label: string; tone: string }> = {
  ACTIVE: { label: 'აქტიური', tone: 'success' },
  USED_UP: { label: 'ამოწურული', tone: 'neutral' },
  EXPIRED: { label: 'ვადაგასული', tone: 'warning' },
  REVOKED: { label: 'გაუქმებული', tone: 'danger' },
}

const fieldErrors: Record<string, string> = {
  note: 'ვისთვისაა: სავალდებულოა, ერთ ხაზზე, მაქს. 500 სიმბოლო.',
  reason: 'მიზეზი სავალდებულოა (მაქს. 500 სიმბოლო).',
  max_uses: `გამოყენებების რაოდენობა: 1-დან ${MaxUses}-მდე.`,
  expires_in_hours: 'ვადა არასწორია.',
  status: 'უცნობი სტატუსი.',
  cursor: 'სია შეიცვალა — ჩატვირთე თავიდან.',
  limit: 'სიის ზომა არასწორია.',
}

/** inviteError is the Georgian message of a failed invitation call. */
export function inviteError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'invalid_request' && e.fields) {
      const msgs = Object.keys(e.fields).map((f) => fieldErrors[f]).filter(Boolean)
      if (msgs.length) return msgs.join(' ')
    }
    if (e.code === 'not_found') return 'მოწვევა ვერ მოიძებნა.'
  }
  return adminError(e)
}
