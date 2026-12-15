import { describe, expect, it } from 'vitest'
import { actionLabel, actorKind, adminError, cardActions, chunk, closureError, confirmPhraseOK, organizerSuspendError, reasonOK, searchKind } from './accounts'
import { ApiError } from './identity'

const ID = '3f2b1c4d-1111-4222-8333-444455556666'
const row = { account_id: ID, access: 'ALLOWED', roles: [] as string[], totp_enrolled: false, closed: false }

describe('admin search', () => {
  it('reads q like Identity does', () => {
    expect(searchKind('')).toBe('newest')
    expect(searchKind('  ')).toBe('newest')
    expect(searchKind(ID.toUpperCase())).toBe('id')
    expect(searchKind('Nino@Example.ge')).toBe('email')
    expect(searchKind('nino_9')).toBe('handle')
    expect(searchKind('ნინო')).toBe('invalid')
    expect(searchKind('a'.repeat(21))).toBe('invalid')
  })
})

describe('reason', () => {
  it('is required and at most 500 characters', () => {
    expect(reasonOK('   ')).toBe(false)
    expect(reasonOK('სპამი')).toBe(true)
    expect(reasonOK('ა'.repeat(500))).toBe(true)
    expect(reasonOK('ა'.repeat(501))).toBe(false)
  })
})

describe('card actions', () => {
  it('offers suspend, grant and enroll on a plain account', () => {
    expect(cardActions(row, 'other')).toEqual({ locked: '', suspend: true, restore: false, grantAdmin: true, revokeAdmin: false, enrollTOTP: true, resetTOTP: false, suspendOrganizer: false })
  })
  it('offers restore, revoke and reset on a suspended admin with TOTP', () => {
    const a = cardActions({ ...row, access: 'RESTRICTED', roles: ['admin'], totp_enrolled: true }, 'other')
    expect(a).toMatchObject({ suspend: false, restore: true, grantAdmin: false, revokeAdmin: true, enrollTOTP: false, resetTOTP: true })
  })
  it('locks everything on the admin\'s own card', () => {
    const a = cardActions(row, ID)
    expect(a.locked).toBe('self')
    expect([a.suspend, a.restore, a.grantAdmin, a.revokeAdmin, a.enrollTOTP, a.resetTOTP, a.suspendOrganizer].some(Boolean)).toBe(false)
  })
  it('offers the Organizer suspension only while the account holds the role', () => {
    const org = { ...row, roles: ['organizer'], totp_enrolled: true }
    expect(cardActions(org, 'other').suspendOrganizer).toBe(true)
    expect(cardActions({ ...org, roles: ['admin', 'organizer'] }, 'other').suspendOrganizer).toBe(true)
    expect(cardActions({ ...org, roles: ['admin'] }, 'other').suspendOrganizer).toBe(false)
    // An account suspension does not hide it: the role and the access are separate.
    expect(cardActions({ ...org, access: 'RESTRICTED' }, 'other').suspendOrganizer).toBe(true)
    expect(cardActions(org, ID)).toMatchObject({ locked: 'self', suspendOrganizer: false })
    expect(cardActions({ ...org, closed: true }, 'other')).toMatchObject({ locked: 'closed', suspendOrganizer: false })
  })
  it('makes a closed account read-only', () => {
    expect(cardActions({ ...row, closed: true }, 'other').locked).toBe('closed')
    expect(cardActions({ ...row, closed: true }, 'other').suspend).toBe(false)
  })
})

describe('audit actors', () => {
  it('tells account ids, CLI operators and literals apart', () => {
    expect(actorKind(ID)).toBe('account')
    expect(actorKind('cli:nika')).toBe('cli')
    expect(actorKind('self')).toBe('other')
  })
  it('names known actions and keeps unknown ones', () => {
    expect(actionLabel('account-suspended')).toBe('ანგარიშის შეჩერება')
    expect(actionLabel('tournament.correct-result')).toBe('შედეგის შესწორება')
    expect(actionLabel('something.new')).toBe('something.new')
  })
  it('splits lookups into chunks of 100', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(chunk([], 100)).toEqual([])
  })
})

describe('error messages', () => {
  it('maps admin codes', () => {
    expect(adminError(new ApiError(403, 'self_forbidden'))).toContain('საკუთარ ანგარიშზე')
    expect(adminError(new ApiError(409, 'account_closed'))).toContain('დახურულია')
    expect(adminError(new ApiError(404, 'not_found'))).toBe('ანგარიში ვერ მოიძებნა.')
    expect(adminError(new ApiError(400, 'invalid_request', { q: 'x' }))).toContain('ძებნა')
    expect(adminError(new ApiError(502, 'weird'))).toContain('მიუწვდომელია')
    expect(adminError(new TypeError('fetch'))).toContain('კავშირი')
  })
  it('maps a refused Organizer suspension', () => {
    expect(organizerSuspendError(new ApiError(404, 'not_organizer'))).toContain('აღარ არის ორგანიზატორი')
    expect(organizerSuspendError(new ApiError(400, 'invalid_request', { reason: 'required' }))).toBe('მიზეზი სავალდებულოა.')
    expect(organizerSuspendError(new ApiError(400, 'invalid_request', { reason: 'invalid' }))).toContain('500')
    expect(organizerSuspendError(new ApiError(401, 'token_required'))).toContain('სესიის ვადა')
    expect(organizerSuspendError(new ApiError(403, 'forbidden'))).toBe('ამის უფლება არ გაქვს.')
    expect(organizerSuspendError(new ApiError(404, 'not_found'))).toBe('ანგარიში ვერ მოიძებნა.')
    expect(organizerSuspendError(new ApiError(500, 'internal'))).toContain('მიუწვდომელია')
    expect(organizerSuspendError(new TypeError('fetch'))).toContain('კავშირი')
  })
  it('links the live game or the tournament that blocks a closure', () => {
    const g = closureError(new ApiError(409, 'engaged_game', undefined, { error: 'engaged_game', game_id: 'g1' }))
    expect(g.link).toEqual({ to: '/game/g1', label: 'პარტიაზე გადასვლა' })
    const t = closureError(new ApiError(409, 'engaged_tournament', undefined, { error: 'engaged_tournament', tournament_id: 't1' }))
    expect(t.text).toContain('დატოვე')
    expect(t.link?.to).toBe('/tournament/t1')
  })
  it('asks to retry after Retry-After when the check is unavailable', () => {
    expect(closureError(new ApiError(503, 'check_unavailable', undefined, {}, 5)).text).toContain('5 წამში')
    expect(closureError(new ApiError(401, 'invalid_code')).text).toContain('კოდი არასწორია')
    expect(closureError(new ApiError(429, 'rate_limited')).text).toContain('ბევრი')
    expect(closureError(new ApiError(403, 'account_restricted')).text).toContain('შეჩერებულია')
    expect(closureError(new ApiError(401, 'token_invalid')).restart).toBe(true)
  })
  it('accepts the handle as the typed confirmation, case-insensitive', () => {
    expect(confirmPhraseOK(' @Nino ', 'nino')).toBe(true)
    expect(confirmPhraseOK('nin', 'nino')).toBe(false)
    expect(confirmPhraseOK('', '')).toBe(false)
  })
})
