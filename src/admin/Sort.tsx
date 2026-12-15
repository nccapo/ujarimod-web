import { useMemo, useState, type ReactNode } from 'react'
import { ariaSort, dirLabel, firstDir, nextSort, sortRows, type Columns, type SortState } from '../lib/sort'

// The admin tables' column sorting (bible: admin-design-brief.md §6): one
// hook, one header cell and one line of text, shared by every table.
// Sorting covers only the rows the table has loaded.

export type Sorter<T, K extends string> = {
  /** The rows in the order shown (the loaded order until a header is used). */
  rows: T[] | null
  /** The order on screen: the admin's choice, else the default. */
  shown: SortState<K> | null
  /** The admin's choice; null is the default order. */
  chosen: SortState<K> | null
  columns: Columns<T, K>
  toggle: (k: K) => void
  reset: () => void
}

/**
 * useSort sorts loaded rows by the column the admin picks. def is the
 * order the rows arrive in when it matches a column (for example the
 * server's newest start first), so the header can show it.
 */
export function useSort<T, K extends string>(rows: T[] | null, columns: Columns<T, K>, def: NoInfer<SortState<K>> | null = null): Sorter<T, K> {
  const [chosen, setChosen] = useState<SortState<K> | null>(null)
  const shown = chosen ?? def
  const sorted = useMemo(() => (rows ? sortRows(rows, columns, chosen) : null), [rows, columns, chosen])
  return {
    rows: sorted,
    shown,
    chosen,
    columns,
    toggle: (k) => setChosen(nextSort(shown, k, firstDir(columns[k]), def)),
    reset: () => setChosen(null),
  }
}

/** SortTh is a sortable column header: a button in the th, aria-sort on the th. */
export function SortTh<T, K extends string>({ s, k, title, children }: { s: Sorter<T, K>; k: K; title?: string; children?: ReactNode }) {
  const sort = ariaSort(s.shown, k)
  const mark = sort === 'ascending' ? '↑' : sort === 'descending' ? '↓' : '↕'
  return (
    <th scope="col" aria-sort={sort} title={title}>
      <button type="button" className={`ua-sort${sort ? ' is-active' : ''}`} onClick={() => s.toggle(k)}>
        {children ?? s.columns[k].label}
        <span className="ua-sort__mark" aria-hidden="true">{mark}</span>
      </button>
    </th>
  )
}

/**
 * SortNote says in words how the table is sorted once the admin picks a
 * column, with a way back to the default order; partial adds that only the
 * loaded rows are sorted (a capped list or one with "load more").
 */
export function SortNote<T, K extends string>({ s, partial }: { s: Sorter<T, K>; partial?: boolean }) {
  const c = s.chosen
  return (
    <p className="ua-hint ua-sort-note" aria-live="polite">
      {c && (
        <>
          დალაგებულია სვეტით „{s.columns[c.key].label}“, {dirLabel(c.dir)}.
          {partial && ' მხოლოდ ჩატვირთული სტრიქონები ლაგდება.'}{' '}
          <button type="button" className="ua-btn ua-btn--text ua-btn--sm" onClick={s.reset}>საწყისი რიგი</button>
        </>
      )}
    </p>
  )
}
