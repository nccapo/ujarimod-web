import { describe, expect, it } from 'vitest'
import { DELETED_LABEL, isDeleted, playerLabel, profilePath, recordNames, UUID_RE } from './deleted'

describe('deleted player', () => {
  it('recognises Projections deleted and block closed rows', () => {
    expect(isDeleted({ player_id: 'a', handle: '', deleted: true })).toBe(true)
    expect(isDeleted({ player_id: 'a', handle: '', closed: true })).toBe(true)
    expect(isDeleted({ player_id: 'a', handle: 'nino' })).toBe(false)
    expect(isDeleted(null)).toBe(false)
  })
  it('labels a deleted player and never links it', () => {
    expect(playerLabel({ handle: '', deleted: true })).toBe(DELETED_LABEL)
    expect(DELETED_LABEL).toBe('წაშლილი მოთამაშე')
    expect(profilePath({ handle: 'old', deleted: true })).toBeNull()
  })
  it('shows the handle, or the fallback while unknown', () => {
    expect(playerLabel({ handle: 'nino' })).toBe('nino')
    expect(playerLabel({ handle: '' }, '…')).toBe('…')
    expect(playerLabel(undefined)).toBe('—')
    expect(profilePath({ handle: 'nino' })).toBe('/player/nino')
    expect(profilePath({ handle: '' })).toBeNull()
  })
  it('tells account ids from handles', () => {
    expect(UUID_RE.test('3f2b1c4d-1111-4222-8333-444455556666')).toBe(true)
    expect(UUID_RE.test('nino_99')).toBe(false)
  })
  it('builds the move-list names from a profile game row', () => {
    expect(recordNames({ color: 'COLOR_WHITE', opponent: { handle: 'gio' } }, 'nino')).toEqual({ white: 'nino', black: 'gio' })
    expect(recordNames({ color: 'COLOR_BLACK', opponent: { handle: '', deleted: true } }, 'nino')).toEqual({ white: DELETED_LABEL, black: 'nino' })
    expect(recordNames({ color: 'COLOR_BLACK', opponent: { handle: '' } })).toEqual({})
  })
})
