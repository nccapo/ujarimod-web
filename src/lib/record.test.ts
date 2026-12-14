import { describe, expect, it } from 'vitest'
import { recordError } from './record'
import { accountClosed } from './gateway'

describe('signed-out move list', () => {
  it('explains a refused record', () => {
    expect(recordError('ERROR_CODE_NOT_FOUND')).toContain('ვერ მოიძებნა')
    expect(recordError('HTTP_400')).toContain('ვერ მოიძებნა')
    expect(recordError('HTTP_429')).toContain('ბევრი')
    expect(recordError('HTTP_503')).toContain('მიუწვდომელია')
  })
})

describe('account closed socket', () => {
  it('is the Gateway close reason "account closed"', () => {
    expect(accountClosed({ code: 1008, reason: 'account closed' })).toBe(true)
    expect(accountClosed({ code: 1008, reason: 'session revoked' })).toBe(false)
  })
})
