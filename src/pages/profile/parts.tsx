import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { errorCode, type Gateway } from '../../lib/gateway'
import { terminations } from '../../lib/labels'
import { pieceUrl, usePieceSet } from '../../lib/pieces'
import { timeName } from '../../lib/pools'
import { board, moveCount, poolName, poolOfGame, poolSlug, shortDate, statusLabel, type PoolId } from '../../lib/profile'
import type { GameRow, Rating } from '../../lib/reads'
import { useSession } from '../../lib/session'
import { Avatar } from '../../shell/Avatar'
import { IconBolt, IconBullet, IconChevron, IconMedal, IconStopwatch, type IconComponent } from '../../shell/icons'

export const poolIcon: Record<PoolId, IconComponent> = {
  RATING_POOL_BULLET: IconBullet,
  RATING_POOL_BLITZ: IconBolt,
  RATING_POOL_RAPID: IconStopwatch,
}

export function PoolIcon({ pool, size = 24 }: { pool?: PoolId; size?: number }) {
  const Icon = pool ? poolIcon[pool] : IconBolt
  return <Icon size={size} />
}

/** SectionHead is a section's 48px title row: "Title (count)" and an optional link. */
export function SectionHead({ title, count, to, extra }: { title: string; count?: number | string; to?: string; extra?: ReactNode }) {
  const inner = (
    <>
      <span className="pf-sh-name">
        {title}
        {count !== undefined && <span className="pf-sh-count">({typeof count === 'number' ? count.toLocaleString('ka-GE') : count})</span>}
      </span>
      {extra}
      {to && <IconChevron size={14} className="pf-sh-chev" />}
    </>
  )
  return to ? <Link to={to} className="pf-sh is-link">{inner}</Link> : <div className="pf-sh">{inner}</div>
}

/**
 * Sparkline is the small area chart of a rating card and the stats tab:
 * a light-blue line over a soft fill, scaled to its own minimum and maximum.
 */
export function Sparkline({ points, height = 56, labels = false }: { points: number[]; height?: number; labels?: boolean }) {
  const id = useId().replace(/:/g, '')
  const w = 300
  const h = height
  if (points.length < 2) return null
  const lo = Math.min(...points)
  const hi = Math.max(...points)
  const pad = hi === lo ? 1 : (hi - lo) * 0.15
  const y = (v: number) => h - 2 - ((v - (lo - pad)) / (hi + pad - (lo - pad))) * (h - 4)
  const x = (i: number) => (i / (points.length - 1)) * w
  const line = points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  return (
    <svg className="pf-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--pf-chart)" stopOpacity="0.32" />
          <stop offset="1" stopColor="var(--pf-chart)" stopOpacity="0.06" />
        </linearGradient>
      </defs>
      {labels && [0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={w} y1={h * f} y2={h * f} className="pf-spark-grid" />)}
      <path d={`${line}L${w},${h}L0,${h}Z`} fill={`url(#${id})`} />
      <path d={line} className="pf-spark-line" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/**
 * RatingCard is one pool on the overview: icon, name, rating and a chart.
 * The chart wants the rating history (not served yet, see the backlog), so
 * until then the card's lower half says how many rated games the rating rests
 * on and whether it is provisional.
 */
export function RatingCard({ pool, rating, to, history }: { pool: PoolId; rating?: Rating; to: string; history?: number[] }) {
  return (
    <Link to={to} className="pf-rc">
      <div className="pf-rc-info">
        <PoolIcon pool={pool} size={40} />
        <div className="pf-rc-about">
          <span className="pf-rc-name">{poolName[pool]}</span>
          <span className="pf-rc-rating">{rating ? rating.display_rating : '—'}</span>
        </div>
      </div>
      <div className="pf-rc-chart">
        {history && history.length > 1 ? (
          <Sparkline points={history} />
        ) : (
          <div className="pf-rc-flat">
            <span>
              {rating ? `${Number(rating.games ?? 0)} პარტია · ${statusLabel[rating.status] ?? ''}` : 'ჯერ არ უთამაშია'}
            </span>
          </div>
        )}
      </div>
    </Link>
  )
}

/** Score is the stacked "1 / 0" of a game row (white on top) and the result square. */
export function Score({ g }: { g: GameRow }) {
  const white = g.color === 'COLOR_WHITE'
  const [mine, theirs] = g.outcome === 'WIN' ? ['1', '0'] : g.outcome === 'LOSS' ? ['0', '1'] : ['½', '½']
  const [top, bottom] = white ? [mine, theirs] : [theirs, mine]
  const label = g.outcome === 'WIN' ? 'მოგება' : g.outcome === 'LOSS' ? 'წაგება' : 'ფრე'
  return (
    <div className="pf-score" title={`${label}${terminations[g.termination] ? ` · ${terminations[g.termination]}` : ''}`}>
      <div className="pf-score-nums">
        <span>{top}</span>
        <span>{bottom}</span>
      </div>
      <span className={`pf-result is-${g.outcome.toLowerCase()}`} aria-label={label}>
        {g.outcome === 'WIN' ? '+' : g.outcome === 'LOSS' ? '−' : '='}
      </span>
    </div>
  )
}

/** Players is a game row's two lines: White on top, the winner's colour square ringed. */
export function Players({ g, handle, title }: { g: GameRow; handle: string; title?: string }) {
  const meWhite = g.color === 'COLOR_WHITE'
  const me = { handle, won: g.outcome === 'WIN', title }
  const them = { handle: g.opponent?.handle, won: g.outcome === 'LOSS', title: undefined as string | undefined }
  const lines = meWhite ? [{ ...me, white: true }, { ...them, white: false }] : [{ ...them, white: true }, { ...me, white: false }]
  const tournament = g.origin_type === 'ORIGIN_TYPE_TOURNAMENT' || !!g.tournament_id
  return (
    <div className="pf-players">
      {lines.map((p, i) => (
        <div className="pf-player" key={i}>
          <Avatar handle={p.handle} size={24} />
          <span className={`pf-side is-${p.white ? 'white' : 'black'}${p.won ? ' is-winner' : ''}`} title={p.white ? 'თეთრები' : 'შავები'} />
          {p.title && <span className="pf-title is-small">{p.title}</span>}
          {p.handle ? (
            <Link to={`/player/${p.handle}`} className="pf-player-name">{p.handle}</Link>
          ) : (
            <span className="pf-player-name is-unknown">უცნობი</span>
          )}
          {i === 0 && tournament && (
            g.tournament_id ? (
              <Link to={`/tournament/${g.tournament_id}`} className="pf-tour" title="სატურნირო პარტია"><IconMedal size={16} /></Link>
            ) : (
              <span className="pf-tour" title="სატურნირო პარტია"><IconMedal size={16} /></span>
            )
          )}
        </div>
      ))}
    </div>
  )
}

/** TimeCell is the category icon over "3 + 2". */
export function TimeCell({ g, withLabel = true }: { g: GameRow; withLabel?: boolean }) {
  const pool = poolOfGame(g)
  return (
    <div className="pf-time" title={pool ? poolName[pool] : undefined}>
      <PoolIcon pool={pool} size={24} />
      {withLabel && <span>{timeName({ initial_ms: Number(g.time_control?.initial_ms ?? 0), increment_ms: Number(g.time_control?.increment_ms ?? 0) })}</span>}
    </div>
  )
}

/** ReviewCell opens the finished game's move list (signed in only; Game serves it to members). */
export function ReviewCell({ g }: { g: GameRow }) {
  const { me } = useSession()
  if (!me) return <span className="pf-dim">—</span>
  return <Link to={`/game/${g.game_id}/moves`} className="sh-btn sh-btn-glass pf-review">განხილვა</Link>
}

/** GameTable is the overview's compact game history (the chess-site "Game History"). */
export function GameTable({ games, handle, title }: { games: GameRow[]; handle: string; title?: string }) {
  return (
    <div className="pf-gt" role="table" aria-label="პარტიების ისტორია">
      <div className="pf-gt-row is-head" role="row">
        <span role="columnheader" aria-label="კონტროლი" />
        <span role="columnheader">მოთამაშეები</span>
        <span role="columnheader">შედეგი</span>
        <span role="columnheader" className="is-center">განხილვა</span>
        <span role="columnheader" className="is-center">სვლები</span>
        <span role="columnheader" className="is-end">თარიღი</span>
      </div>
      {games.map((g) => (
        <div className="pf-gt-row" role="row" key={g.game_id}>
          <TimeCell g={g} />
          <Players g={g} handle={handle} title={title} />
          <Score g={g} />
          <div className="is-center"><ReviewCell g={g} /></div>
          <span className="pf-num is-center">{g.ply !== undefined ? moveCount(g.ply) : '—'}</span>
          <span className="pf-date is-end">{shortDate(g.finished_at)}</span>
        </div>
      ))}
    </div>
  )
}

// ---- Board thumbnails ----

// Final positions by game id. GameSummary carries no FEN yet (backlog), so
// the Games tab asks game.record for each visible row, two at a time, and
// keeps the answer for the visit.
const fens = new Map<string, string>()
const queue: { gw: Gateway; id: string; done: (fen: string) => void }[] = []
let running = 0

function pump() {
  while (running < 2 && queue.length) {
    const job = queue.shift()!
    running++
    void job.gw
      .request({ type: 'game.record', game_id: job.id })
      .then((r) => {
        const fen = errorCode(r) ? '' : ((r.payload as { record?: { final_fen?: string } }).record?.final_fen ?? '')
        fens.set(job.id, fen)
        job.done(fen)
      })
      .catch(() => job.done(''))
      .finally(() => {
        running--
        pump()
      })
  }
}

function useFinalFen(gameId: string, visible: boolean): string | undefined {
  const { gateway } = useSession()
  const [fen, setFen] = useState<string | undefined>(fens.get(gameId))
  useEffect(() => {
    if (!visible || !gateway || fens.has(gameId)) return
    let live = true
    queue.push({ gw: gateway, id: gameId, done: (f) => live && setFen(f) })
    pump()
    return () => {
      live = false
      const i = queue.findIndex((j) => j.id === gameId)
      if (i >= 0) queue.splice(i, 1)
    }
  }, [gameId, visible, gateway])
  return fen
}

/** BoardThumb is a game's final position, 148px, drawn from the FEN with the player's piece set. */
export function BoardThumb({ gameId, flip }: { gameId: string; flip?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const { set } = usePieceSet()
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return setVisible(true)
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setVisible(true), { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const fen = useFinalFen(gameId, visible)
  const cells = board(fen)
  const order = flip ? [...cells.keys()].reverse() : [...cells.keys()]
  return (
    <div ref={ref} className={`pf-thumb${fen ? '' : ' is-empty'}`} aria-hidden>
      {order.map((i) => {
        const r = Math.floor(i / 8)
        const c = i % 8
        const code = cells[i]
        return (
          <span key={i} className={(r + c) % 2 ? 'is-dark' : 'is-light'}>
            {code && <img src={pieceUrl(set, code)} alt="" draggable={false} />}
          </span>
        )
      })}
    </div>
  )
}

export const poolLink = (handle: string, pool: PoolId) => `/player/${handle}/stats/${poolSlug(pool)}`
