// Identity's admin user screens and the self-service account closure
// (batch 2026-12-14; owner decisions OPEN-I05 "immediate and strict", admin
// roles and TOTP from the web panel). Plain HTTP to Identity with the
// in-memory access token, like the verification screens; never through the
// Gateway socket. Errors are JSON {error, message?, fields?} with lowercase
// snake_case codes.

import { ApiError } from './identity'
import { bearerCall } from './verification'

export type AccountStatus = 'PENDING' | 'ACTIVE' | 'CLOSURE_PENDING' | 'CLOSED' | string
export type AccountAccess = 'ALLOWED' | 'RESTRICTED' | string
export type OrganizerStatus = 'NONE' | 'PENDING' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED' | string

/** AccountRow is one account in the admin search. Closed accounts have an empty handle and email. */
export type AccountRow = {
  account_id: string
  handle: string
  email: string
  status: AccountStatus
  access: AccountAccess
  roles: string[]
  totp_enrolled: boolean
  last_sign_in_at: string | null
  created_at: string
  closed: boolean
}

/** IdentityAudit is one row of the account's own audit (newest 20). */
export type IdentityAudit = { audit_id: string; actor: string; action: string; detail: Record<string, unknown>; occurred_at: string }

export type AccountCard = AccountRow & {
  active_sessions: number
  organizer_status: OrganizerStatus
  title: string
  title_fide_url: string
  email_verified: boolean
  auth_version: number
  audit: IdentityAudit[]
}

export type AccountRef = { account_id: string; handle: string; closed: boolean }
export type TOTPSecret = { secret: string; otpauth_uri: string }
export type ClosureChallenge = { challenge_id: string; expires_at: string }

/** MaxReason is Identity's bound on an admin reason. */
export const MaxReason = 500
export const SearchLimit = 20
/** LookupMax is how many ids one ?ids= lookup takes. */
export const LookupMax = 100
export const AdminRole = 'admin'
export const OrganizerRole = 'organizer'

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) })
const seg = encodeURIComponent

export const accounts = {
  search: (t: string, q: string, limit = SearchLimit) =>
    bearerCall<{ accounts: AccountRow[] }>(t, `/v1/admin/accounts?${new URLSearchParams({ q: q.trim(), limit: String(limit) })}`).then((r) => r.accounts ?? []),
  lookup: (t: string, ids: string[]) =>
    bearerCall<{ accounts: AccountRef[] }>(t, `/v1/admin/accounts?ids=${ids.map(seg).join(',')}`).then((r) => r.accounts ?? []),
  card: (t: string, id: string) => bearerCall<AccountCard>(t, `/v1/admin/accounts/${seg(id)}`),
  suspend: (t: string, id: string, reason: string) =>
    bearerCall<{ changed: boolean; access: AccountAccess }>(t, `/v1/admin/accounts/${seg(id)}/suspend`, post({ reason })),
  restore: (t: string, id: string, reason: string) =>
    bearerCall<{ changed: boolean; access: AccountAccess }>(t, `/v1/admin/accounts/${seg(id)}/restore`, post({ reason })),
  role: (t: string, id: string, role: string, grant: boolean, reason: string) =>
    bearerCall<{ changed: boolean; roles: string[]; totp_required: boolean }>(
      t, `/v1/admin/accounts/${seg(id)}/roles/${seg(role)}/${grant ? 'grant' : 'revoke'}`, post({ reason })),
  /** enrollTOTP returns the new secret once; it is shown and never stored. */
  enrollTOTP: (t: string, id: string, reason: string) => bearerCall<TOTPSecret>(t, `/v1/admin/accounts/${seg(id)}/totp/enroll`, { ...post({ reason }), cache: 'no-store' }),
  resetTOTP: (t: string, id: string, reason: string) => bearerCall<{ changed: boolean }>(t, `/v1/admin/accounts/${seg(id)}/totp/reset`, post({ reason })),
  /** suspendOrganizer removes the organizer role (Q12; identity-profile.md §10); 204 on success. */
  suspendOrganizer: (t: string, id: string, reason: string) =>
    bearerCall<void>(t, `/v1/admin/organizers/${seg(id)}/suspend`, post({ reason })),
}

export const closure = {
  requestCode: (t: string) => bearerCall<ClosureChallenge>(t, '/v1/account/closure/code', { method: 'POST' }),
  confirm: (t: string, challengeId: string, code: string) =>
    bearerCall<{ closed: boolean }>(t, '/v1/account/closure/confirm', post({ challenge_id: challengeId, code })),
}

// ---- pure helpers ----

export type SearchKind = 'newest' | 'id' | 'email' | 'handle' | 'invalid'

/** searchKind mirrors how Identity reads q: empty → newest, UUID → id, '@' → exact email, else a handle prefix. */
export function searchKind(q: string): SearchKind {
  const s = q.trim()
  if (!s) return 'newest'
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return 'id'
  if (s.includes('@')) return 'email'
  if (/^[A-Za-z0-9_]{1,20}$/.test(s)) return 'handle'
  return 'invalid'
}

/** reasonOK checks an admin reason the way Identity does: required, at most 500 characters. */
export function reasonOK(reason: string): boolean {
  const n = [...reason.trim()].length
  return n > 0 && n <= MaxReason
}

export type CardActions = {
  /** Why every action is off, or "" when actions are allowed. */
  locked: '' | 'self' | 'closed'
  suspend: boolean
  restore: boolean
  grantAdmin: boolean
  revokeAdmin: boolean
  enrollTOTP: boolean
  resetTOTP: boolean
  /** Suspend Organizer status: only while the account holds the organizer role. */
  suspendOrganizer: boolean
}

/** cardActions says which buttons the user card offers; Identity still decides (self_forbidden, account_closed). */
export function cardActions(card: Pick<AccountRow, 'account_id' | 'access' | 'roles' | 'totp_enrolled' | 'closed'>, myId: string | undefined): CardActions {
  const locked = card.closed ? 'closed' : myId && card.account_id === myId ? 'self' : ''
  const on = locked === ''
  const admin = card.roles.includes(AdminRole)
  return {
    locked,
    suspend: on && card.access !== 'RESTRICTED',
    restore: on && card.access === 'RESTRICTED',
    grantAdmin: on && !admin,
    revokeAdmin: on && admin,
    enrollTOTP: on && !card.totp_enrolled,
    resetTOTP: on && card.totp_enrolled,
    suspendOrganizer: on && card.roles.includes(OrganizerRole),
  }
}

/** actorKind tells how to show an audit actor: an account id to resolve, a CLI operator, or a literal. */
export function actorKind(actor: string): 'account' | 'cli' | 'other' {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actor)) return 'account'
  if (actor.startsWith('cli:')) return 'cli'
  return 'other'
}

/** chunk splits ids into lookups of at most n. */
export function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n))
  return out
}

// ---- labels and errors (Georgian UI) ----

export const statusLabels: Record<string, { label: string; tone: string }> = {
  ACTIVE: { label: 'აქტიური', tone: 'success' },
  PENDING: { label: 'რეგისტრაციის მოლოდინში', tone: 'info' },
  CLOSURE_PENDING: { label: 'იხურება', tone: 'warning' },
  CLOSED: { label: 'დახურული', tone: 'neutral' },
}

export const accessLabels: Record<string, { label: string; tone: string }> = {
  ALLOWED: { label: 'წვდომა დაშვებულია', tone: 'neutral' },
  RESTRICTED: { label: 'შეჩერებული', tone: 'danger' },
}

export const roleLabels: Record<string, string> = { admin: 'ადმინი', organizer: 'ორგანიზატორი' }

export const organizerLabels: Record<string, string> = {
  NONE: 'არ არის',
  PENDING: 'განაცხადი განხილვაშია',
  ACTIVE: 'ორგანიზატორი',
  REJECTED: 'განაცხადი უარყოფილია',
  SUSPENDED: 'შეჩერებულია',
}

/** auditActionLabels names the audit actions of every service (unknown actions are shown as stored). */
export const auditActionLabels: Record<string, string> = {
  // identity
  'account-suspended': 'ანგარიშის შეჩერება',
  'account-unsuspended': 'ანგარიშის აღდგენა',
  'account-closed': 'ანგარიშის დახურვა',
  'role-granted': 'როლის მინიჭება',
  'role-revoked': 'როლის ჩამორთმევა',
  'totp-enrolled': 'TOTP-ის დაყენება ოპერატორის მიერ',
  'totp-reset': 'TOTP-ის გაუქმება',
  'totp-self-enrolled': 'TOTP-ის დაყენება',
  'google-linked': 'Google-ის მიბმა',
  'invite-created': 'მოწვევის შექმნა',
  'invite-revoked': 'მოწვევის გაუქმება',
  'verification-submitted': 'ვერიფიკაციის განაცხადი',
  'verification-approved': 'ვერიფიკაციის დადასტურება',
  'verification-rejected': 'ვერიფიკაციის უარყოფა',
  'verification-evidence-read': 'სელფის ნახვა',
  'organizer-suspended': 'ორგანიზატორის შეჩერება',
  // game
  'game.declare-incident': 'ინციდენტის გამოცხადება',
  'game.control-tournament': 'ტურნირის პარტიების შეჩერება/გაგრძელება',
  'game.aborted-by-incident': 'პარტიის გაუქმება ინციდენტით',
  'game.paused-by-control': 'პარტიის შეჩერება',
  'incident.declared': 'ინციდენტი',
  // fairplay
  'case.decide': 'Fair Play გადაწყვეტილება',
  'case.revise': 'გადაწყვეტილების ახალი რედაქცია',
  'sanction.revoke': 'სანქციის მოხსნა',
  'sanction.restore': 'სანქციის აღდგენა',
  // tournament
  'tournament.create': 'ტურნირის შექმნა',
  'tournament.hold': 'ტურნირის შეჩერება',
  'tournament.resume': 'ტურნირის გაგრძელება',
  'tournament.cancel': 'ტურნირის გაუქმება',
  'tournament.disqualify': 'დისკვალიფიკაცია',
  'tournament.reinstate': 'დისკვალიფიკაციის გაუქმება',
  'tournament.correct-result': 'შედეგის შესწორება',
  'tournament.create-challenger': 'Challenger-ის შექმნა',
  'tournament.cancel-challenger': 'Challenger-ის გაუქმება',
  'tournament.block-entrant': 'მოთამაშის დაბლოკვა (ორგანიზატორი)',
  'tournament.unblock-entrant': 'მოთამაშის განბლოკვა (ორგანიზატორი)',
}

export const actionLabel = (a: string) => auditActionLabels[a] ?? a

const adminErrors: Record<string, string> = {
  invalid_request: 'შეამოწმე ველები: მიზეზი სავალდებულოა (მაქს. 500 სიმბოლო).',
  self_forbidden: 'საკუთარ ანგარიშზე ამ ქმედებას ვერ შეასრულებ — სხვა ადმინისტრატორმა უნდა შეასრულოს.',
  forbidden: 'ამის უფლება არ გაქვს.',
  not_found: 'ანგარიში ვერ მოიძებნა.',
  account_closed: 'ანგარიში დახურულია — ცვლილება შეუძლებელია.',
  unknown_role: 'უცნობი როლი.',
  token_invalid: 'სესიის ვადა გავიდა — შედი თავიდან.',
  rate_limited: 'ძალიან ბევრი მოთხოვნა — სცადე ცოტა ხანში.',
  unavailable: 'Identity დროებით მიუწვდომელია.',
}

/** adminError is the Georgian message of a failed admin account call. */
export function adminError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'invalid_request' && e.fields?.q) return 'ძებნა: მეტსახელის დასაწყისი (ლათინური ასოები, ციფრები, _), ელფოსტა ან ანგარიშის ID.'
    return adminErrors[e.code] ?? (e.status >= 500 ? 'Identity დროებით მიუწვდომელია — სცადე თავიდან.' : `შეცდომა: ${e.code}`)
  }
  return 'კავშირი ვერ დამყარდა — სცადე თავიდან.'
}

/**
 * organizerSuspendError explains a refused Organizer suspension. Identity
 * answers through its verification error map: 404 not_organizer when the
 * role is already gone (another admin was first, or the account was closed),
 * 400 invalid_request with fields.reason; the rest are the admin codes.
 */
export function organizerSuspendError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'not_organizer') return 'ანგარიში უკვე აღარ არის ორგანიზატორი — ბარათი განახლდა.'
    if (e.code === 'invalid_request' && e.fields?.reason)
      return e.fields.reason === 'required' ? 'მიზეზი სავალდებულოა.' : 'მიზეზი 500 სიმბოლოზე გრძელია.'
    if (e.code === 'token_required') return adminErrors.token_invalid
  }
  return adminError(e)
}

export type ClosureFailure = {
  text: string
  /** A link that helps: the live game, or the tournament to withdraw from. */
  link?: { to: string; label: string }
  /** The code step is over (the challenge is spent or gone): ask for a new code. */
  restart?: boolean
}

/** closureError explains a refused closure step. */
export function closureError(e: unknown): ClosureFailure {
  if (!(e instanceof ApiError)) return { text: 'კავშირი ვერ დამყარდა — სცადე თავიდან.' }
  switch (e.code) {
    case 'engaged_game': {
      const id = typeof e.extra.game_id === 'string' ? e.extra.game_id : ''
      return {
        text: 'ახლა პარტიას თამაშობ. ანგარიშს მისი დასრულების შემდეგ დახურავ.',
        link: id ? { to: `/game/${id}`, label: 'პარტიაზე გადასვლა' } : undefined,
      }
    }
    case 'engaged_tournament': {
      const id = typeof e.extra.tournament_id === 'string' ? e.extra.tournament_id : ''
      return {
        text: 'დარეგისტრირებული ხარ დაუსრულებელ ტურნირზე. ჯერ ტურნირი დატოვე, მერე დახურე ანგარიში.',
        link: id ? { to: `/tournament/${id}`, label: 'ტურნირის გვერდი' } : undefined,
      }
    }
    case 'check_unavailable':
      return { text: `ვერ შევამოწმეთ, თამაშობ თუ არა ახლა. სცადე ${e.retryAfter || 5} წამში.` }
    case 'invalid_code':
      return { text: 'კოდი არასწორია ან ვადა გაუვიდა. შეამოწმე ან მოითხოვე ახალი კოდი.' }
    case 'rate_limited':
      return { text: 'ძალიან ბევრი მცდელობა. სცადე ცოტა ხანში.' }
    case 'account_restricted':
      return { text: 'ანგარიში შეჩერებულია — დახურვა ახლა შეუძლებელია. დაგვიკავშირდი.' }
    case 'token_invalid':
      return { text: 'სესიის ვადა გავიდა — შედი თავიდან.', restart: true }
    case 'invalid_request':
      return { text: 'შეიყვანე წერილით მიღებული 6-ნიშნა კოდი.' }
  }
  return { text: e.status >= 500 ? 'სერვისი დროებით მიუწვდომელია — სცადე თავიდან.' : `შეცდომა: ${e.code}` }
}

/** confirmPhraseOK checks the typed confirmation: the handle, case-insensitive. */
export function confirmPhraseOK(typed: string, handle: string): boolean {
  return !!handle && typed.trim().replace(/^@/, '').toLowerCase() === handle.toLowerCase()
}
