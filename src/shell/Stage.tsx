import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { formatClock } from '../lib/chess'
import { Avatar } from './Avatar'
import { IconBack, IconChevron, type IconComponent } from './icons'

export type Seat = {
  handle?: string
  /** Shown instead of the handle (e.g. "მეტოქე" while searching). */
  label?: string
  link?: boolean
  /** The signed-in player's own seat: a gold avatar. */
  me?: boolean
  /** A picture instead of the letter tile (a bot). */
  image?: string
  note?: ReactNode
  clock?: { ms: number; side: 'white' | 'black'; running: boolean }
  thinking?: boolean
  /** A line the player says, in a speech bubble beside the name (the bot). A new id pops a new bubble. */
  say?: { id: number; text: string }
  /** A player card: the avatar and name open it as a popover instead of linking to the profile. */
  card?: (close: () => void) => ReactNode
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
        <PlayerBar seat={bottom} below />
      </div>
      <aside className="st-panel-col">{panel}</aside>
    </div>
  )
}

function PlayerBar({ seat, below = false }: { seat: Seat; below?: boolean }) {
  const name = seat.handle ?? seat.label ?? ''
  const low = !!seat.clock && seat.clock.ms < 20_000
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const popId = useId()
  const card = seat.handle ? seat.card : undefined

  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => {
      // A modal opened from the card lives outside the bar; it closes the card itself.
      const t = e.target as Element
      if (!ref.current?.contains(t) && !t.closest?.('[aria-modal="true"]')) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', away)
    window.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  const who = (
    <>
      <span className="st-bar-name">
        {card || !seat.handle || seat.link === false ? name : <Link to={`/player/${seat.handle}`}>{name}</Link>}
        {card && <IconChevron size={14} className="st-bar-chev" />}
        {seat.thinking && <span className="st-thinking" aria-hidden><i /><i /><i /></span>}
      </span>
      {seat.note && <span className="st-bar-note">{seat.note}</span>}
    </>
  )
  return (
    <div className="st-bar" ref={ref}>
      {card ? (
        <button
          type="button"
          className="st-bar-hit"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? popId : undefined}
          onClick={() => setOpen((o) => !o)}
        >
          <Avatar handle={seat.handle} size={40} className="st-bar-avatar" me={seat.me} />
          <span className="st-bar-who">{who}</span>
        </button>
      ) : (
        <>
          <Avatar handle={seat.handle} size={40} className="st-bar-avatar" me={seat.me} src={seat.image} />
          <div className="st-bar-who">{who}</div>
        </>
      )}
      {seat.say && (
        <p key={seat.say.id} className="st-say" role="status" aria-live="polite">
          <span>{seat.say.text}</span>
        </p>
      )}
      {card && open && (
        <div id={popId} className={`st-bar-pop${below ? ' is-up' : ''}`} role="dialog" aria-label={name}>
          {card(() => setOpen(false))}
        </div>
      )}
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

/** Panel is the right-hand panel: a title with the gold swoosh (and
 *  optional chips under it) or tabs, then its body. */
export function Panel({ title, chips, tabs, footer, children, onBack }: {
  title?: string
  chips?: ReactNode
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
          <div className="pn-head-row">
            {onBack && (
              <button type="button" className="pn-back" onClick={onBack} aria-label="უკან">
                <IconBack size={20} />
              </button>
            )}
            <h1 className="pn-title">
              {title}
              <Swoosh />
            </h1>
          </div>
          {chips && <div className="sh-chips">{chips}</div>}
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
      <span className="sh-tile"><Icon size={24} /></span>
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

/** Swoosh is the gold brush stroke under a page or panel title. */
export function Swoosh({ className = 'pn-swoosh' }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg className={className} viewBox="0 0 200 10" preserveAspectRatio="none" aria-hidden focusable="false">
      <defs>
        <linearGradient id={id} x1="0" x2="1">
          <stop offset="0" stopColor="#B8862E" />
          <stop offset=".5" stopColor="#E2B35E" />
          <stop offset="1" stopColor="#C99236" />
        </linearGradient>
      </defs>
      <path d="M2 8C60 1 140 1 198 6" stroke={`url(#${id})`} strokeWidth="4" fill="none" strokeLinecap="round" />
    </svg>
  )
}
