// Identity's public HTTP API (identity-profile.md §12). Login is
// passwordless (owner decision 2026-11-03): an email code or magic link, or
// Google. The access token is kept in memory only; the refresh token is an
// HttpOnly cookie the browser sends to /v1/session by itself.

export type Me = {
  account_id: string
  handle: string
  display_name: string
  email: string
  email_verified: boolean
  /** Roles this session can use. */
  roles?: string[]
  /** Roles the account holds that need a new login with TOTP. */
  roles_pending?: string[]
  /** Verified FIDE title (GM, IM, …), "" when none. */
  title?: string
  /** When the account was created (only the owner sees it). */
  created_at?: string
  /** The account is closed (OPEN-I05); a closed account never signs in again. */
  closed?: boolean
}

export type Tokens = { account_id: string; access_token: string; expires_in: number }

/** LoginStep is Identity's answer to a login step (code, link, signup, TOTP). */
export type LoginStep =
  | ({ status: 'signed_in' } & Tokens)
  | { status: 'signup_required'; ticket: string; email: string; invite_required: boolean }
  | { status: 'totp_required'; ticket: string }
  | { status: 'totp_setup_required'; ticket: string }

export type TOTPSetup = { secret: string; otpauth_uri: string }

export type LoginOptions = { google: boolean; invite_only: boolean }

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly fields?: Record<string, string>,
    /** The rest of the error body (e.g. game_id, tournament_id). */
    readonly extra: Record<string, unknown> = {},
    /** Seconds from a Retry-After header, 0 when absent. */
    readonly retryAfter = 0,
  ) {
    super(code)
  }
}

async function call<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers: Record<string, string> = { 'X-Ujarimod-Client': 'web' }
  if (init.body) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(path, { ...init, headers, credentials: 'same-origin' })
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw apiError(res, body)
  return body as T
}

/** apiError builds the error of a refused Identity call from its JSON body. */
export function apiError(res: Pick<Response, 'status' | 'headers'>, body: Record<string, unknown>): ApiError {
  const retry = Number(res.headers.get('Retry-After') ?? 0)
  return new ApiError(
    res.status,
    typeof body.error === 'string' ? body.error : 'unknown',
    body.fields as Record<string, string> | undefined,
    body,
    Number.isFinite(retry) && retry > 0 ? retry : 0,
  )
}

const post = <T>(path: string, body?: unknown) =>
  call<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })

// Refreshes running at the same time share one request. Each one rotates the
// refresh cookie, and Identity forgives only the token rotated last: two that
// present an older one (a reload right after an aborted refresh) get one
// success and one 401, and the 401 would sign the tab out.
let refreshing: Promise<Tokens> | null = null
function refresh(): Promise<Tokens> {
  refreshing ??= post<Tokens>('/v1/session/refresh').finally(() => {
    refreshing = null
  })
  return refreshing
}

export const identity = {
  loginOptions: () => call<LoginOptions>('/v1/login/options'),
  requestCode: (email: string) => post<{ status: string }>('/v1/login/email', { email }),
  verifyCode: (email: string, code: string) => post<LoginStep>('/v1/login/code', { email, code }),
  verifyLink: (token: string) => post<LoginStep>('/v1/login/link', { token }),
  signup: (ticket: string, handle: string, displayName: string, inviteCode: string) =>
    post<LoginStep>('/v1/login/signup', { ticket, handle, display_name: displayName, invite_code: inviteCode }),
  verifyTOTP: (ticket: string, code: string) => post<LoginStep>('/v1/login/totp', { ticket, code }),
  beginTOTPSetup: (ticket: string) => post<TOTPSetup>('/v1/login/totp/setup', { ticket }),
  confirmTOTPSetup: (ticket: string, code: string) => post<LoginStep>('/v1/login/totp/setup/confirm', { ticket, code }),
  /** googleStartURL is a full-page navigation target, not a fetch. */
  googleStartURL: '/v1/login/google/start',
  refresh,
  logout: () => post<void>('/v1/session/logout'),
  verifyEmail: (token: string) => post<void>('/v1/email/verify', { token }),
  me: (token: string) => call<Me>('/v1/me', {}, token),
}
