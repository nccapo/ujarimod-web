import { describe, expect, it } from 'vitest'
import { ariaSort, compareText, firstDir, nextSort, sortRows, type Columns, type SortState } from './sort'

type Row = { id: string; name: string; at?: string; n?: number }
type K = 'name' | 'at' | 'n'
const columns: Columns<Row, K> = {
  name: { label: 'სახელი', kind: 'text', get: (r) => r.name },
  at: { label: 'დრო', kind: 'time', get: (r) => r.at },
  n: { label: 'რაოდენობა', kind: 'number', get: (r) => r.n },
}
const ids = (rows: Row[]) => rows.map((r) => r.id).join(' ')

describe('compareText', () => {
  it('follows the Georgian alphabet, not code points', () => {
    // ა ბ გ … ჰ; ჰ (U+10F0) is last in both, so check a pair in the middle too.
    expect(['ჰ', 'ბ', 'ა', 'გ'].sort(compareText)).toEqual(['ა', 'ბ', 'გ', 'ჰ'])
    expect(compareText('ვანო', 'ზურა')).toBeLessThan(0)
  })
  it('ignores case and compares digits as numbers', () => {
    expect(compareText('Alpha', 'alpha')).toBe(0)
    expect(['s10', 's9', 's1'].sort(compareText)).toEqual(['s1', 's9', 's10'])
  })
})

describe('sortRows', () => {
  const rows: Row[] = [
    { id: 'a', name: 'ნიკა', at: '2026-12-15T10:00:00Z', n: 3 },
    { id: 'b', name: 'ანა', at: '2026-12-16T09:00:00Z', n: 3 },
    { id: 'c', name: '', at: undefined, n: undefined },
    { id: 'd', name: 'ბექა', at: '2026-12-14T08:00:00+04:00', n: 10 },
  ]
  it('keeps the loaded order without a sort', () => {
    expect(sortRows(rows, columns, null)).toBe(rows)
  })
  it('sorts Georgian text and puts empty values last both ways', () => {
    expect(ids(sortRows(rows, columns, { key: 'name', dir: 'asc' }))).toBe('b d a c')
    expect(ids(sortRows(rows, columns, { key: 'name', dir: 'desc' }))).toBe('a d b c')
  })
  it('sorts times by instant, whatever the offset', () => {
    expect(ids(sortRows(rows, columns, { key: 'at', dir: 'desc' }))).toBe('b a d c')
    expect(ids(sortRows(rows, columns, { key: 'at', dir: 'asc' }))).toBe('d a b c')
  })
  it('is stable: equal values keep the loaded order in either direction', () => {
    expect(ids(sortRows(rows, columns, { key: 'n', dir: 'desc' }))).toBe('d a b c')
    expect(ids(sortRows(rows, columns, { key: 'n', dir: 'asc' }))).toBe('a b d c')
  })
  it('does not change the input', () => {
    const copy = [...rows]
    sortRows(rows, columns, { key: 'name', dir: 'asc' })
    expect(rows).toEqual(copy)
  })
})

describe('firstDir', () => {
  it('starts text A→Z, times and numbers high first, unless set', () => {
    expect(firstDir(columns.name)).toBe('asc')
    expect(firstDir(columns.at)).toBe('desc')
    expect(firstDir(columns.n)).toBe('desc')
    expect(firstDir({ kind: 'number', first: 'asc' })).toBe('asc')
  })
})

describe('nextSort', () => {
  it('without a default: first direction, flip, then back to the loaded order', () => {
    let s: SortState<K> | null = null
    s = nextSort(s, 'name', 'asc')
    expect(s).toEqual({ key: 'name', dir: 'asc' })
    s = nextSort(s, 'name', 'asc')
    expect(s).toEqual({ key: 'name', dir: 'desc' })
    expect(nextSort(s, 'name', 'asc')).toBeNull()
    expect(nextSort(s, 'at', 'desc')).toEqual({ key: 'at', dir: 'desc' })
  })
  it('on the default column the header toggles between the two directions', () => {
    const def: SortState<K> = { key: 'at', dir: 'desc' }
    const up = nextSort(def, 'at', 'desc', def)
    expect(up).toEqual({ key: 'at', dir: 'asc' })
    expect(nextSort(up, 'at', 'desc', def)).toBeNull() // null shows the default again
  })
  it('toggles too when the default is the column\'s second direction', () => {
    const def: SortState<K> = { key: 'at', dir: 'asc' } // a queue, oldest first
    const down = nextSort(def, 'at', 'desc', def)
    expect(down).toEqual({ key: 'at', dir: 'desc' })
    expect(nextSort(down, 'at', 'desc', def)).toBeNull()
  })
  it('another column then back to the default', () => {
    const def: SortState<K> = { key: 'at', dir: 'desc' }
    const byName = nextSort(def, 'name', 'asc', def)
    expect(byName).toEqual({ key: 'name', dir: 'asc' })
    expect(nextSort(nextSort(byName, 'name', 'asc', def), 'name', 'asc', def)).toBeNull()
  })
})

describe('ariaSort', () => {
  it('marks only the sorted column', () => {
    expect(ariaSort({ key: 'name', dir: 'asc' }, 'name')).toBe('ascending')
    expect(ariaSort({ key: 'name', dir: 'desc' }, 'name')).toBe('descending')
    expect(ariaSort({ key: 'name', dir: 'desc' }, 'at')).toBeUndefined()
    expect(ariaSort(null, 'at')).toBeUndefined()
  })
})
