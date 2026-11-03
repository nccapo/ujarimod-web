import { describe, expect, it } from 'vitest'
import { errorCode, lost } from './gateway'

describe('lost', () => {
  it('treats a missing or unknown outcome as lost, a real answer as not', () => {
    expect(lost(null)).toBe(true)
    expect(lost({ type: 'command.result', transport: 'UNKNOWN', code: 'UNKNOWN' })).toBe(true)
    expect(lost({ type: 'error', code: 'DISCONNECTED' })).toBe(true)
    expect(lost({ type: 'command.result', payload: { code: 'ERROR_CODE_RECOVERY_REQUIRED' } })).toBe(true)
    expect(lost({ type: 'command.result', payload: { outcome: 'COMMAND_OUTCOME_APPLIED' } })).toBe(false)
    expect(lost({ type: 'command.result', payload: { code: 'ERROR_CODE_REGISTRATION_CLOSED' } })).toBe(false)
    expect(lost({ type: 'error', transport: 'NOT_FORWARDED', code: 'FORBIDDEN' })).toBe(false)
  })
})

describe('errorCode', () => {
  it('reads Gateway errors and service codes, ignoring UNSPECIFIED', () => {
    expect(errorCode({ type: 'error', code: 'FORBIDDEN' })).toBe('FORBIDDEN')
    expect(errorCode({ type: 'command.result', payload: { code: 'ERROR_CODE_UNSPECIFIED' } })).toBe('')
    expect(errorCode({ type: 'command.result', payload: {} })).toBe('')
  })
})
