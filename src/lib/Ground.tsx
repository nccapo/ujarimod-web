import { useEffect, useMemo, useRef } from 'react'
import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Config } from '@lichess-org/chessground/config'
import type { Color, Key } from '@lichess-org/chessground/types'
import '@lichess-org/chessground/assets/chessground.base.css'
import './ground.css'
import { checkOf, pieceCss } from './cg'
import { usePieceSet } from './pieces'

// Ground is the board: chessground (lichess, GPL-3.0) in a React shell.
// React owns only the outer box; chessground owns the inner element and
// its classes, so React never re-renders them. The caller memoizes the
// config: a new object means "apply this", so passing a fresh one on every
// clock tick would redraw needlessly.

let piecesInjected = false

function injectPieces() {
  if (piecesInjected || typeof document === 'undefined') return
  piecesInjected = true
  const style = document.createElement('style')
  style.dataset.ujr = 'ground-pieces'
  style.textContent = pieceCss()
  document.head.append(style)
}

export function Ground({ config, apiRef, className = '' }: { config: Config; apiRef?: { current: Api | null }; className?: string }) {
  const el = useRef<HTMLDivElement>(null)
  const api = useRef<Api | null>(null)
  const { set } = usePieceSet()
  const first = useRef(config)

  useEffect(() => {
    injectPieces()
    const a = Chessground(el.current!, first.current)
    api.current = a
    if (apiRef) apiRef.current = a
    return () => {
      a.destroy()
      api.current = null
      if (apiRef) apiRef.current = null
    }
  }, [apiRef])

  useEffect(() => {
    const a = api.current
    if (!a) return
    // A position the board already shows is not set again: that would
    // clear the arrows the person drew and replay no animation anyway.
    const next = { ...config }
    if (next.fen && next.fen.split(' ')[0] === a.getFen()) delete next.fen
    a.set(next)
  }, [config])

  return (
    <div className={`ujr-ground pieces-${set} ${className}`.trim()}>
      <div ref={el} />
    </div>
  )
}

/**
 * BoardView is a board to look at: a position, the last move and a check,
 * no moves. With draw the person can still draw arrows (game review).
 */
export function BoardView({
  fen,
  orientation = 'white',
  lastMove,
  coordinates = true,
  animate = true,
  draw = false,
  className,
}: {
  fen: string
  orientation?: Color
  lastMove?: Key[]
  coordinates?: boolean
  animate?: boolean
  draw?: boolean
  className?: string
}) {
  const moved = lastMove?.join(',') ?? ''
  const config = useMemo<Config>(
    () => ({
      fen,
      orientation,
      lastMove: moved ? (moved.split(',') as Key[]) : undefined,
      check: checkOf(fen),
      coordinates,
      ranksPosition: 'left',
      viewOnly: !draw,
      animation: { enabled: animate, duration: 200 },
      movable: { free: false, color: undefined },
      premovable: { enabled: false },
      draggable: { enabled: false },
      selectable: { enabled: false },
      drawable: { enabled: draw, visible: true },
    }),
    [fen, orientation, moved, coordinates, animate, draw],
  )
  return <Ground config={config} className={className} />
}
