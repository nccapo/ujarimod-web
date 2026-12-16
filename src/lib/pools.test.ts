import { describe, expect, it } from 'vitest'
import { byKey, groups, poolKey, recent, remember, shortestFirst, timeName } from './pools'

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

  it('shows the recent pools shortest first, whatever was played last', () => {
    // Picking 5 წთ must not move it under the finger that used to tap 3 + 2.
    const shelf = (stored: string[]) => shortestFirst(recent(JSON.stringify(stored))).map(timeName)
    expect(shelf(['180000+2000', '300000+0', '600000+0'])).toEqual(['3 + 2', '5 წთ', '10 წთ'])
    expect(shelf(['300000+0', '180000+2000', '600000+0'])).toEqual(['3 + 2', '5 წთ', '10 წთ'])
    expect(shelf(['1800000+0', '60000+0', '300000+3000'])).toEqual(['1 წთ', '5 + 3', '30 წთ'])
    // The newest choice is still first in the stored list, for the highlight.
    expect(recent('["300000+0","180000+2000"]')[0]).toEqual(byKey('300000+0'))
  })
})
