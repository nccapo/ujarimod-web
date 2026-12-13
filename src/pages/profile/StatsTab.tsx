import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { NavLink, useParams } from 'react-router-dom'
import { date } from '../../lib/labels'
import { details, lastChange, percent, poolFromSlug, poolName, poolOfGame, POOLS, RANGES, rangeName, rankOf, ratingOf, recordOf, shortDate, since, statusLabel, tally, trend, type PoolId, type Range, type Side, type Tally } from '../../lib/profile'
import { IconBars, IconBoard } from '../../shell/icons'
import { usePoolHistories } from './history'
import { Delta, poolLink, PoolIcon, RatingChart, Sparkline, type Series } from './parts'
import { useProfile } from './Profile'

// Results come from Projections' record per pool and colour (card.records).
// The detailed counts (moves, streaks, terminations) are not served, so they
// are counted from up to SAMPLE of the newest games, and say so; so are the
// results when the Gateway serves no records (a build before 2026-12-13).
const SAMPLE = 200

/** Line colours of the pools on the all-pools chart: the pool icons' colours. */
const poolColor: Record<PoolId, string> = { RATING_POOL_BULLET: '#E8913A', RATING_POOL_BLITZ: '#F2C94C', RATING_POOL_RAPID: '#81B64C' }

export function StatsTab() {
  const p = useProfile()
  const { pool: slug } = useParams()
  const pool = poolFromSlug(slug)
  const { card, handle, games, loadUpTo, allLoaded, reader } = p
  const [side, setSide] = useState<Side>('all')
  const [range, setRange] = useState<Range>('all')
  // Up to 90 days one point per game; longer ranges one point per Tbilisi day.
  const hist = usePoolHistories(reader, card, pool ? [pool] : [...POOLS], range, range === '1m' || range === '3m' ? undefined : 'DAY')

  useEffect(() => {
    void loadUpTo(SAMPLE)
  }, [loadUpTo])

  const sample = useMemo(() => games.slice(0, SAMPLE), [games])
  const inPool = useMemo(() => (pool ? sample.filter((g) => poolOfGame(g) === pool) : sample), [sample, pool])
  const exact = recordOf(card, pool, side)
  const t: Tally = exact ?? tally(sample, pool, side)
  const complete = allLoaded && games.length <= SAMPLE
  const basis = exact || complete ? '' : `ბოლო ${sample.length} პარტიის მიხედვით`
  const line = useMemo(() => trend(inPool.slice(0, 50)), [inPool])
  const series: Series[] = (pool ? [pool] : [...POOLS])
    .filter((x) => (hist.points[x]?.length ?? 0) > 0)
    .map((x) => ({ key: x, name: poolName[x], color: pool ? 'var(--pf-chart)' : poolColor[x], points: hist.points[x]!.map((h) => ({ at: h.at, value: h.display_rating })) }))
  const ranked = pool ? rankOf(card, pool) : undefined
  const delta = pool ? lastChange(games, pool) : undefined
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
            {pool && r && r.status !== 'RATING_STATUS_ESTABLISHED' && <span className="pf-type-status">{statusLabel[r.status] ?? ''}</span>}
            <span className="pf-type-rating">{pool ? (r?.display_rating ?? '—') : Number(card.record?.games ?? 0).toLocaleString('ka-GE')}</span>
            {pool && r && <Delta value={delta} className="is-big" />}
            {!pool && <span className="pf-type-unit">პარტია</span>}
          </div>
        </header>

        {hist.state !== 'unsupported' && (card.ratings?.length ?? 0) > 0 && (
          <div className="pf-ranges" role="tablist" aria-label="პერიოდი">
            {RANGES.map((x) => (
              <button key={x} type="button" role="tab" aria-selected={range === x} className={`pf-range${range === x ? ' is-active' : ''}`} onClick={() => setRange(x)}>
                {rangeName[x]}
              </button>
            ))}
          </div>
        )}
        <figure className={`pf-chart${series.length ? ' has-axes' : ''}`}>
          {series.length > 0 ? (
            <>
              <RatingChart series={series} height={214} />
              {!pool && series.length > 1 && (
                <figcaption className="pf-chart-legend">
                  {series.map((x) => (
                    <span key={x.key}><i style={{ background: x.color }} />{x.name}</span>
                  ))}
                </figcaption>
              )}
            </>
          ) : hist.state === 'loading' ? (
            <p className="pf-chart-empty">იტვირთება…</p>
          ) : hist.state === 'unsupported' && inPool.length >= 2 ? (
            <>
              <Sparkline points={line} height={180} labels />
              <figcaption>შედეგების დინამიკა: ბოლო {Math.min(inPool.length, 50)} პარტია (მოგება +1, წაგება −1)</figcaption>
            </>
          ) : (
            <p className="pf-chart-empty">{range === 'all' ? 'ამ კონტროლში ჯერ სარეიტინგო პარტია არ არის.' : 'ამ პერიოდში სარეიტინგო პარტია არ არის.'}</p>
          )}
        </figure>

        <div className="pf-ranks">
          {pool ? (
            <>
              <Rank
                label="საუკეთესო"
                value={r?.peak_display_rating ? String(r.peak_display_rating) : '—'}
                title={r?.peak_at ? `პირველად ${shortDate(r.peak_at)}` : undefined}
              />
              <Rank
                label="ადგილი"
                value={ranked ? `#${ranked.rank.toLocaleString('ka-GE')}` : '—'}
                title={ranked ? `${Number(ranked.ranked_players ?? 0).toLocaleString('ka-GE')} დამკვიდრებული მოთამაშიდან` : 'დამკვიდრებული რეიტინგის შემდეგ'}
              />
              <Rank
                label="პროცენტილი"
                value={ranked?.percentile !== undefined ? `${ranked.percentile}%` : '—'}
                title={ranked ? 'მოთამაშეების წილი, ვისი რეიტინგიც შენზე მაღალი არ არის' : 'დამკვიდრებული რეიტინგის შემდეგ'}
              />
              <Rank label="სიზუსტე (RD)" value={r?.deviation !== undefined ? `±${Math.round(Number(r.deviation))}` : '—'} />
              <Rank label="სარეიტ. პარტიები" value={r ? String(Number(r.games ?? 0)) : '0'} />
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

