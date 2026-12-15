import { describe, expect, it } from 'vitest'
import { filterByKind, isChallenger, kindOf, ListLimit, mayBeIncomplete } from './tournamentFilter'

const open = { id: 'a', category: 'TOURNAMENT_CATEGORY_OPEN_100' }
const masters = { id: 'b', category: 'TOURNAMENT_CATEGORY_MASTERS' }
const ch = { id: 'c', category: 'TOURNAMENT_CATEGORY_CHALLENGER', organizer_id: 'org-1' }
type Row = { id: string; category?: string; organizer_id?: string }
const legacy: Row = { id: 'd' } // no category (created before categories)
const list: Row[] = [open, ch, masters, legacy]

describe('kindOf', () => {
  it('reads the known kinds and falls back to all', () => {
    expect(kindOf('challenger')).toBe('challenger')
    expect(kindOf('main')).toBe('main')
    expect(kindOf(null)).toBe('all')
    expect(kindOf('CHALLENGER')).toBe('all')
  })
})

describe('isChallenger', () => {
  it('trusts the category or the Organizer id', () => {
    expect(isChallenger(ch)).toBe(true)
    expect(isChallenger({ category: 'TOURNAMENT_CATEGORY_CHALLENGER' })).toBe(true)
    expect(isChallenger({ organizer_id: 'org-1' })).toBe(true)
    expect(isChallenger(open)).toBe(false)
    expect(isChallenger(legacy)).toBe(false)
  })
})

describe('filterByKind', () => {
  it('keeps the list order', () => {
    expect(filterByKind(list, 'all')).toBe(list)
    expect(filterByKind(list, 'main').map((t) => t.id)).toEqual(['a', 'b', 'd'])
    expect(filterByKind(list, 'challenger').map((t) => t.id)).toEqual(['c'])
  })
})

describe('mayBeIncomplete', () => {
  it('is true once a tab returns the server limit', () => {
    expect(ListLimit).toBe(50)
    expect(mayBeIncomplete(49)).toBe(false)
    expect(mayBeIncomplete(50)).toBe(true)
    expect(mayBeIncomplete(3, 3)).toBe(true)
  })
})
