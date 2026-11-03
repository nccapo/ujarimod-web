import { describe, expect, it, vi } from 'vitest'
import { errorCode, Gateway, lost } from './gateway'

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

describe('revoked session', () => {
  it('asks Identity for a fresh token after the Gateway closed a revoked session', async () => {
    const sockets: FakeSocket[] = []
    class FakeSocket {
      onopen?: () => void
      onclose?: (ev: { reason: string }) => void
      onmessage?: (ev: { data: string }) => void
      sent: string[] = []
      constructor() {
        sockets.push(this)
      }
      send(d: string) {
        this.sent.push(d)
      }
      close() {}
    }
    const g = globalThis as unknown as Record<string, unknown>
    g.location = { protocol: 'http:', host: 'test' }
    g.WebSocket = FakeSocket
    vi.useFakeTimers()
    const calls: boolean[] = []
    const gw = new Gateway(async (force) => {
      calls.push(!!force)
      return 'tok'
    })
    gw.start()
    sockets[0].onopen?.()
    await vi.waitFor(() => expect(calls).toEqual([false]))
    sockets[0].onclose?.({ reason: 'session revoked' })
    await vi.advanceTimersByTimeAsync(1000)
    sockets[1].onopen?.()
    await vi.waitFor(() => expect(calls).toEqual([false, true]))
    gw.stop()
    vi.useRealTimers()
  })
})
