import { describe, expect, it } from 'vitest'
import { holdText, paused, summary } from './incident'

describe('incident helpers', () => {
  it('knows a paused game', () => {
    expect(paused({ status: 'GAME_STATUS_PAUSED' })).toBe(true)
    expect(paused({ status: 'GAME_STATUS_ACTIVE' })).toBe(false)
    expect(paused(null)).toBe(false)
  })
  it('describes a held tournament with its reason', () => {
    expect(holdText({ status: 'TOURNAMENT_STATUS_ON_HOLD', status_reason: 'სერვერის ხარვეზი' })).toContain('სერვერის ხარვეზი')
    expect(holdText({ status: 'TOURNAMENT_STATUS_ON_HOLD' })).not.toBe('')
    expect(holdText({ status: 'TOURNAMENT_STATUS_RUNNING', status_reason: 'x' })).toBe('')
  })
  it('counts controlled games by result', () => {
    expect(summary([{ status_after: 'GAME_STATUS_PAUSED' }, { status_after: 'GAME_STATUS_PAUSED' }, { status_after: 'GAME_STATUS_ABORTED' }])).toEqual({
      GAME_STATUS_PAUSED: 2,
      GAME_STATUS_ABORTED: 1,
    })
  })
})
