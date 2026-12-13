import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { NavLink, useParams } from 'react-router-dom'
import { date } from '../../lib/labels'
import { details, fromRecord, percent, poolFromSlug, poolName, poolOfGame, POOLS, ratingOf, since, statusLabel, tally, trend, type Side, type Tally } from '../../lib/profile'
import { IconBars, IconBoard } from '../../shell/icons'
import { poolLink, PoolIcon, Sparkline } from './parts'
import { useProfile } from './Profile'

// The stats tab counts from up to SAMPLE of the newest games: Projections has
// one overall record per player and no per-pool or per-colour totals yet.
const SAMPLE = 200

export function StatsTab() {
  const p = useProfile()
  const { pool: slug } = useParams()
  const pool = poolFromSlug(slug)
  const { card, handle, games, loadUpTo, allLoaded } = p
  const [side, setSide] = useState<Side>('all')

  useEffect(() => {
    void loadUpTo(SAMPLE)
  }, [loadUpTo])

  const sample = useMemo(() => games.slice(0, SAMPLE), [games])
  const inPool = useMemo(() => (pool ? sample.filter((g) => poolOfGame(g) === pool) : sample), [sample, pool])
  const exactAll = !pool && side === 'all'
  const t: Tally = exactAll ? fromRecord(card.record) : tally(sample, pool, side)
  const complete = allLoaded && games.length <= SAMPLE
  const basis = exactAll || complete ? '' : `ბოლო ${sample.length} პარტიის მიხედვით`
  const line = useMemo(() => trend(inPool.slice(0, 50)), [inPool])
  const d = useMemo(() => details(inPool), [inPool])
  const r = pool ? ratingOf(card, pool) : undefined

  return (
    <div className="pf-stats">
      <aside className="pf-stats-side">
        <nav className="pf-aside" aria-label="სტატისტიკის ტიპი">
          <NavLink to={`/player/${handle}/stats`} end className={({ isActive }) => `pf-aside-item${isActive ? ' is-active' : ''}`}>
            <IconBars size={24} />
            <span>მიმოხილვა</span>
          </NavLink>
          {POOLS.map((x) => (
            <NavLink key={x} to={poolLink(handle, x)} className={({ isActive }) => `pf-aside-item${isActive ? ' is-active' : ''}`}>
              <PoolIcon pool={x} size={24} />
              <span>{poolName[x]}</span>
              <b>{ratingOf(card, x)?.display_rating ?? '—'}</b>
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="pf-stats-main">
        <header className="pf-type-head">
          <div className="pf-type-block">
            {pool ? <PoolIcon pool={pool} size={32} /> : <IconBars size={32} />}
            <h2 className="pf-type-name">{pool ? poolName[pool] : 'ყველა კონტროლი'}</h2>
          </div>
          <div className="pf-type-block">
            <span className="pf-type-rating">{pool ? (r?.display_rating ?? '—') : Number(card.record?.games ?? 0).toLocaleString('ka-GE')}</span>
            {!pool && <span className="pf-type-unit">პარტია</span>}
          </div>
        </header>

        <figure className="pf-chart">
          {inPool.length >= 2 ? (
            <>
              <Sparkline points={line} height={180} labels />
              <figcaption>შედეგების დინამიკა: ბოლო {Math.min(inPool.length, 50)} პარტია (მოგება +1, წაგება −1)</figcaption>
            </>
          ) : (
            <p className="pf-chart-empty">ამ კონტროლში ჯერ საკმარისი პარტია არ არის.</p>
          )}
        </figure>

        <div className="pf-ranks">
          {pool ? (
            <>
              <Rank label="სტატუსი" value={r ? (statusLabel[r.status] ?? '—') : '—'} />
              <Rank label="სარეიტ. პარტიები" value={r ? String(Number(r.games ?? 0)) : '0'} />
              <Rank label="სიზუსტე (RD)" value={r?.deviation !== undefined ? `±${Math.round(Number(r.deviation))}` : '—'} />
              <Rank label="ბოლო პარტია" value={r?.last_played_at ? since(r.last_played_at) : '—'} title={r?.last_played_at ? date(r.last_played_at, true) : undefined} />
            </>
          ) : (
            <>
              <Rank label="Ranking" value={card.ranking ? `#${card.ranking.rank}` : '—'} />
              <Rank label="Ranking ქულები" value={String(card.ranking?.points ?? 0)} />
              <Rank label="ბოლო პარტია" value={card.last_game_at ? since(card.last_game_at) : '—'} title={card.last_game_at ? date(card.last_game_at, true) : undefined} />
            </>
          )}
        </div>

        <div className="pf-wdl">
          <div className="pf-wdl-tabs" role="tablist">
            {(['all', 'white', 'black'] as Side[]).map((s) => (
              <button key={s} type="button" role="tab" aria-selected={side === s} className={`pf-wdl-tab${side === s ? ' is-active' : ''}`} onClick={() => setSide(s)}>
                {s === 'all' ? 'ყველა პარტია' : s === 'white' ? 'თეთრებით' : 'შავებით'}
              </button>
            ))}
          </div>
          <div className="pf-wdl-grid">
            <Stat icon={<IconBoard size={16} />} label="პარტიები" value={t.games} />
            <Stat icon={<Mark sign="+" />} tone="win" label="მოგება" extra={percent(t.wins, t.games)} value={t.wins} />
            <Stat icon={<Mark sign="=" />} tone="draw" label="ფრე" extra={percent(t.draws, t.games)} value={t.draws} />
            <Stat icon={<Mark sign="−" />} tone="loss" label="წაგება" extra={percent(t.losses, t.games)} value={t.losses} />
          </div>
          {t.games > 0 && (
            <div className="pf-wdl-bar" aria-hidden>
              <i className="is-win" style={{ width: `${(t.wins / t.games) * 100}%` }} />
              <i className="is-draw" style={{ width: `${(t.draws / t.games) * 100}%` }} />
              <i className="is-loss" style={{ width: `${(t.losses / t.games) * 100}%` }} />
            </div>
          )}
          {basis && <p className="pf-side-note">{basis}</p>}
        </div>

        <section className="pf-details-box">
          <h3 className="pf-details-head">დეტალური სტატისტიკა</h3>
          <Detail label="საშუალოდ სვლა პარტიაში" value={d.avgMoves || '—'} />
          <Detail label="ყველაზე გრძელი მოგებების სერია" value={String(d.longestWinStreak)} />
          <Detail label="მოგება მატით" value={String(d.checkmateWins)} />
          <Detail label="მოგება დანებებით" value={String(d.resignationWins)} />
          <Detail label="მოგება დროით" value={String(d.timeoutWins)} />
          <Detail label="სარეიტინგო პარტიები" value={String(d.rated)} />
          <Detail label="სატურნირო პარტიები" value={String(d.tournament)} />
          <p className="pf-details-note">{complete ? `${inPool.length} პარტიის მიხედვით` : `ბოლო ${sample.length} პარტიიდან ${inPool.length}-ის მიხედვით`}</p>
        </section>
      </div>
    </div>
  )
}

function Rank({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="pf-rank" title={title}>
      <span className="pf-rank-label">{label}</span>
      <span className="pf-rank-value">{value}</span>
    </div>
  )
}

function Stat({ icon, label, value, extra, tone }: { icon: ReactNode; label: string; value: number; extra?: string; tone?: 'win' | 'draw' | 'loss' }) {
  return (
    <div className={`pf-stat${tone ? ` is-${tone}` : ''}`}>
      <span className="pf-stat-head">
        <span className="pf-stat-icon">{icon}</span>
        <span className="pf-stat-label">{label}</span>
        {extra && <span className="pf-stat-extra">{extra}</span>}
      </span>
      <span className="pf-stat-value">{value.toLocaleString('ka-GE')}</span>
    </div>
  )
}

/** Mark is the result square: + for a win, = for a draw, − for a loss. */
function Mark({ sign }: { sign: string }) {
  return <span className="pf-mark" aria-hidden>{sign}</span>
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="pf-detail-row">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  )
}

