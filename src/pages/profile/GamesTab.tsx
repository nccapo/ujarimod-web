import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { terminations } from '../../lib/labels'
import { moveCount, poolName, poolOfGame, POOLS, shortDate, type PoolId } from '../../lib/profile'
import type { GameRow } from '../../lib/reads'
import { IconBoard, IconMenu } from '../../shell/icons'
import { BoardThumb, GameTable, Players, PoolIcon, ReviewCell, Score } from './parts'
import { useProfile } from './Profile'

type Result = '' | 'WIN' | 'DRAW' | 'LOSS'
const resultLabels: Record<Result, string> = { '': 'ყველა შედეგი', WIN: 'მოგებები', DRAW: 'ფრეები', LOSS: 'წაგებები' }

/**
 * GamesTab is the full game archive: pool tabs, a result filter, the board
 * view (final position per game) or the compact list, and paging. Projections
 * pages games newest first without a pool or result filter, so the filters
 * apply to the games loaded so far (the count says so).
 */
export function GamesTab() {
  const p = useProfile()
  const { games, gamesReady, handle, title, allLoaded, loadingMore, more, card } = p
  const [pool, setPool] = useState<PoolId | ''>('')
  const [result, setResult] = useState<Result>('')
  const [view, setView] = useState<'boards' | 'list'>('boards')
  const shown = useMemo(
    () => games.filter((g) => (!pool || poolOfGame(g) === pool) && (!result || g.outcome === result)),
    [games, pool, result],
  )
  const total = Number(card.record?.games ?? 0)
  const filtered = pool || result

  return (
    <section className="pf-section pf-archive">
      <div className="pf-archive-head">
        <div className="pf-subtabs" role="tablist">
          <button type="button" role="tab" aria-selected={!pool} className={`pf-subtab${!pool ? ' is-active' : ''}`} onClick={() => setPool('')}>ყველა</button>
          {POOLS.map((x) => (
            <button key={x} type="button" role="tab" aria-selected={pool === x} className={`pf-subtab${pool === x ? ' is-active' : ''}`} onClick={() => setPool(x)}>
              {poolName[x]}
            </button>
          ))}
        </div>
      </div>
      <div className="pf-archive-sub">
        <div className="pf-archive-filters">
          <label className="pf-dropdown">
            <span className="sr-only">შედეგი</span>
            <select value={result} onChange={(e) => setResult(e.target.value as Result)}>
              {(Object.keys(resultLabels) as Result[]).map((r) => <option key={r} value={r}>{resultLabels[r]}</option>)}
            </select>
          </label>
          <span className="pf-archive-count">
            {filtered ? `${shown.length} / ${games.length} ჩატვირთულიდან` : `${total.toLocaleString('ka-GE')} პარტია`}
          </span>
        </div>
        <div className="pf-archive-actions">
          <span className="pf-divider" />
          <button type="button" className={`pf-icon-btn${view === 'boards' ? ' is-on' : ''}`} aria-pressed={view === 'boards'} title="დაფებით" onClick={() => setView('boards')}>
            <IconBoard size={20} />
          </button>
          <button type="button" className={`pf-icon-btn${view === 'list' ? ' is-on' : ''}`} aria-pressed={view === 'list'} title="სიით" onClick={() => setView('list')}>
            <IconMenu size={20} />
          </button>
        </div>
      </div>

      {!gamesReady ? (
        <p className="pf-empty">იტვირთება…</p>
      ) : shown.length === 0 ? (
        <p className="pf-empty">{games.length === 0 ? 'ჯერ პარტია არ არის.' : 'ამ ფილტრით ჩატვირთულ პარტიებში არაფერია.'}</p>
      ) : view === 'list' ? (
        <GameTable games={shown} handle={handle} title={title} />
      ) : (
        <div className="pf-gb">
          {shown.map((g) => <BoardRow key={g.game_id} g={g} handle={handle} title={title} />)}
        </div>
      )}

      {gamesReady && !allLoaded && (
        <button type="button" className="pf-foot" disabled={loadingMore} onClick={() => void more()}>
          {loadingMore ? 'იტვირთება…' : 'მეტის ჩატვირთვა'} <span aria-hidden>›</span>
        </button>
      )}
    </section>
  )
}

function BoardRow({ g, handle, title }: { g: GameRow; handle: string; title: string }) {
  const pool = poolOfGame(g)
  const tournament = g.origin_type === 'ORIGIN_TYPE_TOURNAMENT' || !!g.tournament_id
  return (
    <div className="pf-gb-row">
      <Link to={`/game/${g.game_id}/moves`} className="pf-gb-preview" aria-label="პარტიის სვლები">
        <BoardThumb gameId={g.game_id} flip={g.color === 'COLOR_BLACK'} />
      </Link>
      <div className="pf-gb-icon" title={pool ? poolName[pool] : undefined}><PoolIcon pool={pool} size={24} /></div>
      <Players g={g} handle={handle} title={title} />
      <Score g={g} />
      <div className="is-center"><ReviewCell g={g} /></div>
      <span className="pf-date is-end">{shortDate(g.finished_at)}</span>
      <div className="pf-gb-foot">
        {g.ply !== undefined && <span>{moveCount(g.ply)} სვლა</span>}
        {terminations[g.termination] && <span>{terminations[g.termination]}</span>}
        <span>{g.rated ? 'სარეიტინგო' : 'ამხანაგური'}</span>
        {tournament && (g.tournament_id ? <Link to={`/tournament/${g.tournament_id}`}>ტურნირი</Link> : <span>ტურნირი</span>)}
      </div>
    </div>
  )
}
