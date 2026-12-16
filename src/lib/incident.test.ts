import { describe, expect, it } from 'vitest'
import { holdText, paused, summary } from './incident'

describe('incident helpers', () => {
  it('knows a paused game', () => {
    expect(paused({ status: 'GAME_STATUS_PAUSED' })).toBe(true)
    expect(paused({ status: 'GAME_STATUS_ACTIVE' })).toBe(false)
    expect(paused(null)).toBe(false)
  })
  it('describes a held tournament with its reason', () => {
    // An admin's own reason stays raw detail; the title is the Georgian label.
    expect(holdText({ status: 'TOURNAMENT_STATUS_ON_HOLD', status_reason: 'server maintenance' })).toBe('ტურნირი შეჩერებულია: ადმინისტრაციამ შეაჩერა')
    expect(holdText({ status: 'TOURNAMENT_STATUS_ON_HOLD', status_reason: 'round 3: no valid pairing' })).toBe('ტურნირი შეჩერებულია: შემდეგი ტურის დაწყვილება ვერ მოხერხდა')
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
