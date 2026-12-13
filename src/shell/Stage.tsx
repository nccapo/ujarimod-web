import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { formatClock } from '../lib/chess'
import { Avatar } from './Avatar'
import type { IconComponent } from './icons'

export type Seat = {
  handle?: string
  /** Shown instead of the handle (e.g. "მეტოქე" while searching). */
  label?: string
  link?: boolean
  note?: ReactNode
  clock?: { ms: number; side: 'white' | 'black'; running: boolean }
  thinking?: boolean
}

/**
 * Stage is the play layout: the board between two player bars, sized to the
 * window's height, and a panel on the right (below the board on narrow
 * screens).
 */
export function Stage({ top, bottom, board, overlay, panel }: { top: Seat; bottom: Seat; board: ReactNode; overlay?: ReactNode; panel: ReactNode }) {
  return (
    <div className="st">
      <div className="st-board-col">
        <PlayerBar seat={top} />
        <div className="st-board">
          {board}
          {overlay}
        </div>
        <PlayerBar seat={bottom} />
      </div>
      <aside className="st-panel-col">{panel}</aside>
    </div>
  )
}

function PlayerBar({ seat }: { seat: Seat }) {
  const name = seat.handle ?? seat.label ?? ''
  const low = !!seat.clock && seat.clock.ms < 20_000
  return (
    <div className="st-bar">
      <Avatar handle={seat.handle} size={40} className="st-bar-avatar" />
      <div className="st-bar-who">
        <span className="st-bar-name">
          {seat.handle && seat.link !== false ? <Link to={`/player/${seat.handle}`}>{name}</Link> : name}
          {seat.thinking && <span className="st-thinking" aria-hidden><i /><i /><i /></span>}
        </span>
        {seat.note && <span className="st-bar-note">{seat.note}</span>}
      </div>
      {seat.clock && (
        <div
          className={`st-clock is-${seat.clock.side}${seat.clock.running ? ' is-running' : ''}${low ? ' is-low' : ''}`}
          role="timer"
          aria-label={`${seat.clock.side === 'white' ? 'თეთრების' : 'შავების'} საათი`}
        >
          {seat.clock.running && <span className="st-clock-tick" aria-hidden />}
          {formatClock(seat.clock.ms)}
        </div>
      )}
    </div>
  )
}

/** Panel is the right-hand panel: a title header or tabs, then its body. */
export function Panel({ title, icon: Icon, tabs, footer, children, onBack }: {
  title?: string
  icon?: IconComponent
  tabs?: ReactNode
  footer?: ReactNode
  children: ReactNode
  onBack?: () => void
}) {
  return (
    <section className="pn">
      {tabs ? (
        <div className="pn-tabs" role="tablist">{tabs}</div>
      ) : (
        <header className="pn-head">
          {onBack && (
            <button type="button" className="pn-back" onClick={onBack} aria-label="უკან">
              <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden><path d="M30 10 16 24l14 14" stroke="currentColor" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          )}
          {Icon && <Icon size={40} />}
          <h1 className="pn-title">{title}</h1>
        </header>
      )}
      <div className="pn-body">{children}</div>
      {footer && <div className="pn-foot">{footer}</div>}
    </section>
  )
}

/** Feature is one big entry of a panel: icon, title and a line under it. */
export function Feature({ to, onClick, icon: Icon, title, sub, badge }: {
  to?: string
  onClick?: () => void
  icon: IconComponent
  title: string
  sub: string
  badge?: ReactNode
}) {
  const inner = (
    <>
      <Icon size={48} className="ft-icon" />
      <span className="ft-text">
        <span className="ft-title">{title}{badge}</span>
        <span className="ft-sub">{sub}</span>
      </span>
    </>
  )
  return to ? (
    <Link to={to} className="ft">{inner}</Link>
  ) : (
    <button type="button" className="ft" onClick={onClick}>{inner}</button>
  )
}
