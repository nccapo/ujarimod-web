import { describe, expect, it } from 'vitest'
import { byKey, groups, poolKey, recent, remember, timeName } from './pools'

describe('pools', () => {
  it('names a control with and without increment', () => {
    expect(timeName({ initial_ms: 180_000, increment_ms: 2_000 })).toBe('3 + 2')
    expect(timeName({ initial_ms: 600_000, increment_ms: 0 })).toBe('10 წთ')
  })

  it('groups the ten approved pools by category', () => {
    expect(groups.map((g) => g.category)).toEqual(['Bullet', 'Blitz', 'Rapid'])
    expect(groups.reduce((n, g) => n + g.pools.length, 0)).toBe(10)
  })

  it('keeps the recent list unique, newest first, three long', () => {
    expect(remember(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c'])
    expect(remember(['a', 'b', 'c'], 'd')).toEqual(['d', 'a', 'b'])
  })

  it('fills the recent list with defaults and drops unknown pools', () => {
    expect(recent(null).map(poolKey)).toEqual(['180000+2000', '300000+0', '600000+0'])
    expect(recent('["60000+0","999+1"]').map(poolKey)).toEqual(['60000+0', '180000+2000', '300000+0'])
    expect(recent('not json').length).toBe(3)
    expect(byKey('nope')).toBeUndefined()
  })
})
