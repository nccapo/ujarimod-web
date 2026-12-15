// Organizer and FIDE-title verification on Identity's HTTP API
// (identity-profile.md §12, sporting-rules.md §9/§11; launch-scope.md
// OPEN-I03 proposal). Uploads go to Identity directly, not through the
// Gateway socket. Every call needs the in-memory access token.

import { ApiError, apiError } from './identity'

export type Kind = 'ORGANIZER' | 'TITLE'
export type ReqStatus = 'SUBMITTED' | 'APPROVED' | 'REJECTED'

export type Req = {
  request_id: string
  kind: Kind
  status: ReqStatus
  submitted_at: string
  decided_at?: string
  reason?: string
  reapply_after?: string
  title?: string
  fide_url?: string
}

export type CurrentTitle = { title: string; fide_url: string; verified_at: string }
export type Mine = { organizer: Req | null; title: Req | null; current_title: CurrentTitle | null }

export type AdminReq = Req & {
  account_id: string
  handle: string
  first_name: string
  last_name: string
  email: string
  phone?: string
  has_evidence: boolean
  version: string | number
}

export type OrganizerForm = { first_name: string; last_name: string; phone: string; email: string }
export type TitleForm = { first_name: string; last_name: string; email: string; fide_url: string; title: string }

export const titles = ['GM', 'IM', 'FM', 'CM', 'WGM', 'WIM', 'WFM', 'WCM'] as const
export const maxSelfieBytes = 5 << 20
export const selfieTypes = ['image/jpeg', 'image/png', 'image/webp']

/** fideURLOK mirrors Identity's check: https://ratings.fide.com/profile/<digits>. */
export function fideURLOK(u: string): boolean {
  return /^https:\/\/ratings\.fide\.com\/profile\/\d{1,12}\/?$/.test(u.trim())
}

/** titleFormData builds the multipart body; the selfie is left out when the account is already titled. */
export function titleFormData(f: TitleForm, selfie?: File | null): FormData {
  const d = new FormData()
  for (const [k, v] of Object.entries(f)) d.append(k, v.trim())
  if (selfie) d.append('selfie', selfie)
  return d
}

export const statusLabels: Record<ReqStatus, string> = {
  SUBMITTED: 'განხილვაშია',
  APPROVED: 'დადასტურდა',
  REJECTED: 'უარყოფილია',
}

const errors: Record<string, string> = {
  invalid_request: 'შეამოწმე ველები.',
  already_pending: 'განაცხადი უკვე განხილვაშია.',
  already_organizer: 'ორგანიზატორის სტატუსი უკვე გაქვს.',
  reapply_later: 'უარის შემდეგ ხელახლა განაცხადი ერთი თვის შემდეგ შეგიძლია.',
  too_large: 'ფოტო 5 მბ-ზე დიდია.',
  unsupported_media: 'ფოტო უნდა იყოს JPEG, PNG ან WebP.',
  version_conflict: 'განაცხადი სხვამ შეცვალა — განაახლე სია.',
  already_decided: 'განაცხადზე უკვე მიღებულია გადაწყვეტილება.',
  own_request: 'საკუთარ განაცხადზე გადაწყვეტილებას ვერ მიიღებ.',
  not_organizer: 'ეს ანგარიში ორგანიზატორი არ არის.',
  not_found: 'ვერ მოიძებნა.',
  forbidden: 'ამის უფლება არ გაქვს.',
  rate_limited: 'ძალიან ბევრი მოთხოვნა — სცადე ცოტა ხანში.',
  unavailable: 'სერვისი დროებით მიუწვდომელია.',
}

export function verificationError(e: unknown): string {
  if (e instanceof ApiError) return errors[e.code] ?? `შეცდომა: ${e.code}`
  return 'კავშირი ვერ დამყარდა.'
}

/** bearerCall is an Identity call with the in-memory access token. */
export async function bearerCall<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Ujarimod-Client': 'web', Authorization: `Bearer ${token}` }
  // A FormData body sets its own multipart Content-Type with the boundary.
  if (init.body && !(init.body instanceof FormData)) headers['Content-Type'] = 'application/json'
  const res = await fetch(path, { ...init, headers, credentials: 'same-origin' })
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw apiError(res, body)
  return body as T
}
const call = bearerCall

const json = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) })

export const verification = {
  mine: (t: string) => call<Mine>(t, '/v1/verifications/mine'),
  applyOrganizer: (t: string, f: OrganizerForm) => call<Req>(t, '/v1/verifications/organizer', json(f)),
  applyTitle: (t: string, f: TitleForm, selfie?: File | null) =>
    call<Req>(t, '/v1/verifications/title', { method: 'POST', body: titleFormData(f, selfie) }),
  queue: (t: string, status: ReqStatus, kind?: Kind) =>
    call<{ requests: AdminReq[] }>(t, `/v1/admin/verifications?status=${status}${kind ? `&kind=${kind}` : ''}`),
  decide: (t: string, id: string, decision: 'APPROVE' | 'REJECT', reason: string, expectedVersion: string | number) =>
    call<AdminReq>(t, `/v1/admin/verifications/${encodeURIComponent(id)}/decision`,
      json({ decision, reason, expected_version: Number(expectedVersion) })),
  suspendOrganizer: (t: string, accountId: string, reason: string) =>
    call<void>(t, `/v1/admin/organizers/${encodeURIComponent(accountId)}/suspend`, json({ reason })),
  /** evidence fetches the selfie as a Blob; the caller makes and revokes the object URL. */
  evidence: async (t: string, id: string): Promise<Blob> => {
    const res = await fetch(`/v1/admin/verifications/${encodeURIComponent(id)}/evidence`, {
      headers: { 'X-Ujarimod-Client': 'web', Authorization: `Bearer ${t}` }, credentials: 'same-origin', cache: 'no-store',
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      throw new ApiError(res.status, body.error ?? 'unknown')
    }
    return res.blob()
  },
  /** profileTitle reads the verified-title badge of a public profile ("" when none). */
  profileTitle: async (accountId: string): Promise<string> => {
    const res = await fetch(`/v1/profiles/${encodeURIComponent(accountId)}`, { headers: { 'X-Ujarimod-Client': 'web' } })
    if (!res.ok) return ''
    const body = (await res.json().catch(() => ({}))) as { title?: string }
    return body.title ?? ''
  },
}
