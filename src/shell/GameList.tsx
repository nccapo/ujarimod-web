import { Link } from 'react-router-dom'
import { terminations } from '../lib/labels'
import { byKey, timeName } from '../lib/pools'
import type { GameRow } from '../lib/reads'
import { Avatar } from './Avatar'
import { IconBolt, IconBullet, IconStopwatch, type IconComponent } from './icons'

export const categoryIcon: Record<string, IconComponent> = { Bullet: IconBullet, Blitz: IconBolt, Rapid: IconStopwatch }

const outcome: Record<string, { mark: string; label: string }> = {
  WIN: { mark: '+', label: 'მოგება' },
  DRAW: { mark: '=', label: 'ფრე' },
  LOSS: { mark: '−', label: 'წაგება' },
}

/** control is a game row's time control with its category icon. */
export function Control({ initial, increment }: { initial?: string | number; increment?: string | number }) {
  const p = { initial_ms: Number(initial ?? 0), increment_ms: Number(increment ?? 0) }
  const Icon = categoryIcon[byKey(`${p.initial_ms}+${p.increment_ms}`)?.category ?? ''] ?? IconBolt
  return (
    <span className="gl-control">
      <Icon size={18} />
      {timeName(p)}
    </span>
  )
}

const when = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('ka-GE', { timeZone: 'Asia/Tbilisi', day: 'numeric', month: 'short' }) : ''

/** GameList is the player's finished games as rows; compact drops the date column. */
export function GameList({ games, compact = false, empty }: { games: GameRow[]; compact?: boolean; empty: string }) {
  if (games.length === 0) return <p className="gl-empty">{empty}</p>
  return (
    <ul className={`gl${compact ? ' is-compact' : ''}`}>
      {games.map((g) => {
        const o = outcome[g.outcome] ?? { mark: '·', label: g.outcome }
        return (
          <li key={g.game_id} className="gl-row">
            <Control initial={g.time_control?.initial_ms} increment={g.time_control?.increment_ms} />
            <span className="gl-who">
              <span className={`gl-color is-${g.color === 'COLOR_WHITE' ? 'white' : 'black'}`} title={g.color === 'COLOR_WHITE' ? 'თეთრებით' : 'შავებით'} />
              <Avatar handle={g.opponent?.handle} size={22} />
              {g.opponent?.handle ? <Link to={`/player/${g.opponent.handle}`}>{g.opponent.handle}</Link> : <span>—</span>}
            </span>
            <span className={`gl-result is-${g.outcome.toLowerCase()}`} title={`${o.label}${terminations[g.termination] ? ` · ${terminations[g.termination]}` : ''}`}>
              <b aria-hidden>{o.mark}</b>
              <span className="gl-result-text">{o.label}</span>
            </span>
            {!compact && <span className="gl-date">{when(g.finished_at)}</span>}
            <Link to={`/game/${g.game_id}/moves`} className="gl-open">სვლები</Link>
          </li>
        )
      })}
    </ul>
  )
}
