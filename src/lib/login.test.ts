import { describe, expect, it } from 'vitest'
import { fragment, groupKey, message, next, normalizeCode } from './login'

describe('next', () => {
  it('routes every login step', () => {
    expect(next({ status: 'signed_in', account_id: 'a', access_token: 't', expires_in: 600 })).toEqual({ kind: 'done' })
    expect(next({ status: 'signup_required', ticket: 'k', email: 'e@x', invite_required: true })).toEqual({
      kind: 'signup',
      ticket: 'k',
      email: 'e@x',
      inviteRequired: true,
    })
    expect(next({ status: 'totp_required', ticket: 'm' })).toEqual({ kind: 'totp', ticket: 'm' })
    expect(next({ status: 'totp_setup_required', ticket: 's' })).toEqual({ kind: 'totp_setup', ticket: 's' })
  })
})

describe('fragment', () => {
  it('reads what Google sign-in puts after #', () => {
    expect(fragment('#ticket=a%2Bb&email=n%40x.ge&invite=1')).toEqual({ ticket: 'a+b', email: 'n@x.ge', invite: '1' })
    expect(fragment('')).toEqual({})
  })
})

describe('normalizeCode', () => {
  it('keeps six digits of a pasted code', () => {
    expect(normalizeCode(' 482 913 ')).toBe('482913')
    expect(normalizeCode('48-29-13-7')).toBe('482913')
  })
})

describe('groupKey', () => {
  it('splits a key into fours', () => {
    expect(groupKey('ABCDEFGHIJ')).toBe('ABCD EFGH IJ')
    expect(groupKey('')).toBe('')
  })
})

describe('message', () => {
  it('is Georgian for known codes and names unknown ones', () => {
    expect(message('invalid_code')).toMatch(/კოდი/)
    expect(message('weird')).toBe('შეცდომა: weird')
  })
})
