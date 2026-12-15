// Column sorting for the admin tables (bible: admin-design-brief.md §6,
// "sorting by column"). Sorting is client-side and covers only the rows a
// table has loaded. Georgian text compares with localeCompare(…, 'ka'),
// times by instant, numbers by value; an empty value goes last in either
// direction, and equal rows keep the order they came in (the server's).

export type Dir = 'asc' | 'desc'
export type SortState<K extends string = string> = { key: K; dir: Dir }

type Base = { label: string; first?: Dir }
export type Column<T> = Base & (
  | { kind: 'text'; get: (r: T) => string | null | undefined }
  | { kind: 'time'; get: (r: T) => string | null | undefined }
  | { kind: 'number'; get: (r: T) => number | null | undefined }
)
export type Columns<T, K extends string> = Record<K, Column<T>>

export const flip = (d: Dir): Dir => (d === 'asc' ? 'desc' : 'asc')

/** firstDir: text starts A→Z, times newest first, numbers largest first, unless the column says otherwise. */
export function firstDir(c: Pick<Column<unknown>, 'kind' | 'first'>): Dir {
  return c.first ?? (c.kind === 'text' ? 'asc' : 'desc')
}

export function compareText(a: string, b: string): number {
  return a.localeCompare(b, 'ka', { sensitivity: 'base', numeric: true })
}

/** key turns a cell into something comparable; null is "empty". */
function key<T>(c: Column<T>, r: T): string | number | null {
  switch (c.kind) {
    case 'text': {
      const v = (c.get(r) ?? '').trim()
      return v === '' ? null : v
    }
    case 'time': {
      const v = c.get(r)
      const t = v ? Date.parse(v) : NaN
      return Number.isNaN(t) ? null : t
    }
    case 'number': {
      const v = c.get(r)
      return v === null || v === undefined || Number.isNaN(v) ? null : v
    }
  }
}

/** sortRows returns the rows in the given order; with no sort, the same array (the loaded order). */
export function sortRows<T, K extends string>(rows: T[], columns: Columns<T, K>, sort: SortState<K> | null): T[] {
  if (!sort) return rows
  const c = columns[sort.key]
  const sign = sort.dir === 'asc' ? 1 : -1
  return rows
    .map((r, i) => ({ r, i, k: key(c, r) }))
    .sort((a, b) => {
      if (a.k === null || b.k === null) return a.k === b.k ? a.i - b.i : a.k === null ? 1 : -1
      const d = typeof a.k === 'string' ? compareText(a.k, b.k as string) : a.k - (b.k as number)
      return d !== 0 ? sign * d : a.i - b.i
    })
    .map((x) => x.r)
}

const same = (a: SortState | null, b: SortState | null) => !!a && !!b && a.key === b.key && a.dir === b.dir

/**
 * nextSort is what a click on a column's header does: another column sorts
 * in its first direction, the same column flips, and a second flip goes
 * back to the default order (null). shown is the order on screen (the
 * explicit sort, else the default); def is the default order when it
 * matches a column (the server's order), else null.
 */
export function nextSort<K extends string>(shown: SortState<K> | null, k: K, first: Dir, def: SortState<K> | null = null): SortState<K> | null {
  let next: SortState<K> | null
  if (!shown || shown.key !== k) next = { key: k, dir: first }
  else if (shown.dir === first) next = { key: k, dir: flip(first) }
  else next = same(def, shown) ? { key: k, dir: flip(shown.dir) } : null
  return same(next, def) ? null : next
}

/** ariaSort is the th's aria-sort for a column; only the column the table is sorted by has one. */
export function ariaSort<K extends string>(shown: SortState<K> | null, k: K): 'ascending' | 'descending' | undefined {
  if (!shown || shown.key !== k) return undefined
  return shown.dir === 'asc' ? 'ascending' : 'descending'
}

/** dirLabel names a direction in Georgian. */
export const dirLabel = (d: Dir) => (d === 'asc' ? 'ზრდადობით' : 'კლებადობით')
