import { useEffect, useRef } from 'react'
import { moveRows, type MoveCell } from '../lib/moveLog'
import './MoveList.css'

/**
 * MoveList is a game's moves in numbered pairs (1. e4 e5), the newest kept
 * in view and marked. ply is the position's ply: the move made at it is the
 * last one; plies that are not in moves show as a "…" row, with note below.
 */
export function MoveList({ moves, ply, note }: { moves: MoveCell[]; ply: number; note?: string }) {
  const rows = moveRows(moves, ply)
  const list = useRef<HTMLOListElement>(null)

  // Keep the newest move in view, scrolling the list only (not the page).
  useEffect(() => {
    const el = list.current
    if (el) el.scrollTop = el.scrollHeight
  }, [moves.length, ply])

  const cell = (m: MoveCell | undefined, empty: string) => <span className={m && m.ply === ply ? 'is-last' : ''}>{m?.san ?? empty}</span>
  return (
    <>
      <ol className="mv-list" aria-label="სვლები" ref={list}>
        {rows.length === 0 && <li className="mv-empty">სვლა ჯერ არ გაკეთებულა.</li>}
        {rows.map((r, i) =>
          'gap' in r ? (
            <li key={i} className="mv-gap" aria-label="უცნობი სვლები">…</li>
          ) : (
            <li key={i}>
              <span className="mv-num">{r.n}.</span>
              {cell(r.white, r.black ? '…' : '')}
              {cell(r.black, '')}
            </li>
          ),
        )}
      </ol>
      {note && <p className="pn-muted mv-note">{note}</p>}
    </>
  )
}
