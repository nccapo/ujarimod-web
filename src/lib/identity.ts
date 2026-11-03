// Identity's public HTTP API (identity-profile.md §12). The access token is
// kept in memory only; the refresh token is an HttpOnly cookie the browser
// sends to /v1/session by itself.

export type Me = {
  account_id: string
  handle: string
  display_name: string
  email: string
  email_verified: boolean
  roles?: string[]
}

export type Tokens = { account_id: string; access_token: string; expires_in: number }

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly fields?: Record<string, string>,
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
  if (!res.ok) throw new ApiError(res.status, body.error ?? 'unknown', body.fields)
  return body as T
}

export const identity = {
  register: (email: string, password: string, handle: string, displayName: string) =>
    call<{ status: string }>('/v1/accounts', {
      method: 'POST',
      body: JSON.stringify({ email, password, handle, display_name: displayName }),
    }),
  login: (email: string, password: string) =>
    call<Tokens>('/v1/session', { method: 'POST', body: JSON.stringify({ email, password }) }),
  refresh: () => call<Tokens>('/v1/session/refresh', { method: 'POST' }),
  logout: () => call<void>('/v1/session/logout', { method: 'POST' }),
  verifyEmail: (token: string) =>
    call<void>('/v1/email/verify', { method: 'POST', body: JSON.stringify({ token }) }),
  me: (token: string) => call<Me>('/v1/me', {}, token),
}
