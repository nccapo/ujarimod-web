import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorCode } from '../../lib/gateway'
import { awardReasons, awardStatuses, categories, date } from '../../lib/labels'
import { useSession } from '../../lib/session'
import { IconMedal } from '../../shell/icons'
import type { Award } from './Overview'
import { SectionHead } from './parts'
import { useProfile } from './Profile'

type FullAward = Award & { reason?: string; expires_at?: string }
type Standing = { points?: number; grand_slam_points?: number; masters_points?: number; open100_points?: number; challenger_points?: number; next_expiry_at?: string }

const order = ['TOURNAMENT_CATEGORY_GRAND_SLAM', 'TOURNAMENT_CATEGORY_MASTERS', 'TOURNAMENT_CATEGORY_OPEN_100', 'TOURNAMENT_CATEGORY_CHALLENGER', 'TOURNAMENT_CATEGORY_CHRISTMAS_CUP']
const tone: Record<string, string> = {
  TOURNAMENT_CATEGORY_GRAND_SLAM: 'gold',
  TOURNAMENT_CATEGORY_MASTERS: 'purple',
  TOURNAMENT_CATEGORY_OPEN_100: 'blue',
  TOURNAMENT_CATEGORY_CHALLENGER: 'green',
  TOURNAMENT_CATEGORY_CHRISTMAS_CUP: 'red',
}

const place = (a: Award) => (a.place ? `${a.place}${a.place_to && a.place_to !== a.place ? `–${a.place_to}` : ''}` : '')

/**
 * AwardsTab is the player's Ujarimod Ranking: points per category and every
 * tournament award (Rating's ranking.player, signed in). Signed out it shows
 * the public Ranking line only.
 */
export function AwardsTab() {
  const { card, signedIn } = useProfile()
  const { gateway } = useSession()
  const [data, setData] = useState<{ standing?: Standing; awards?: FullAward[] } | null>(null)
  const [error, setError] = useState('')
  const [cat, setCat] = useState('')
  const id = card.player.player_id

  useEffect(() => {
    if (!gateway || !id) return
    let live = true
    setError('')
    void gateway
      .request({ type: 'ranking.player', player_id: id, include_history: true })
      .then((r) => {
        if (!live) return
        const c = errorCode(r)
        if (c && !c.endsWith('NOT_FOUND')) return setError('Ranking-ის დეტალები ვერ ჩაიტვირთა.')
        setData((r.payload as typeof data) ?? {})
      })
      .catch(() => live && setError('Ranking-ის დეტალები ვერ ჩაიტვირთა.'))
    return () => {
      live = false
    }
  }, [gateway, id])

  const awards = useMemo(() => data?.awards ?? [], [data])
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const a of awards) m.set(a.category ?? '', (m.get(a.category ?? '') ?? 0) + 1)
    return m
  }, [awards])
  const row = card.ranking
  const s: Standing = data?.standing ?? row ?? {}
  const shown = cat ? awards.filter((a) => a.category === cat) : awards

  return (
    <div className="pf-layout">
      <div className="pf-col-main">
        <section className="pf-section">
          <SectionHead title="Ujarimod Ranking" extra={row ? <span className="pf-sh-right">#{row.rank}</span> : undefined} />
          <div className="pf-points">
            <Points label="სულ" value={s.points} big />
            <Points label="Grand Slam" value={s.grand_slam_points} />
            <Points label="Masters" value={s.masters_points} />
            <Points label="Open 100" value={s.open100_points} />
            <Points label="Challenger" value={s.challenger_points} />
          </div>
          {s.next_expiry_at && <p className="pf-side-note is-left">შემდეგი ქულების ვადა იწურება: {date(s.next_expiry_at, true)}</p>}
        </section>

        <section className="pf-section">
          <SectionHead title={cat ? (categories[cat] ?? 'ტურნირები') : 'ტურნირის ჯილდოები'} count={shown.length} />
          {!signedIn ? (
            <p className="pf-empty">ტურნირების ჯილდოები ჩანს <Link to="/login">შესვლის</Link> შემდეგ.</p>
          ) : error ? (
            <p className="pf-empty is-error">{error}</p>
          ) : !data ? (
            <p className="pf-empty">იტვირთება…</p>
          ) : shown.length === 0 ? (
            <p className="pf-empty">ჯილდოები ჯერ არ არის.</p>
          ) : (
            <>
              <div className="pf-achievements">
                {shown.map((a) => (
                  <Link key={`${a.tournament_id}-${a.status}-${a.earned_at}`} to={`/tournament/${a.tournament_id}`} className="pf-ach" title={a.tournament_name}>
                    <span className={`pf-ach-tile is-${tone[a.category ?? ''] ?? 'blue'}${a.status && a.status !== 'AWARD_STATUS_ACTIVE' ? ' is-faded' : ''}`}>
                      <IconMedal size={44} />
                      {place(a) && <b>{place(a)}</b>}
                    </span>
                    <span className="pf-ach-name">{a.tournament_name || 'ტურნირი'}</span>
                  </Link>
                ))}
              </div>
              <div className="pf-award-list">
                {shown.map((a) => (
                  <div key={`${a.tournament_id}-${a.status}-${a.earned_at}-row`} className={`pf-award-row${a.status === 'AWARD_STATUS_ACTIVE' ? '' : ' is-faded'}`}>
                    <div className="pf-award-main">
                      <Link to={`/tournament/${a.tournament_id}`}>{a.tournament_name || 'ტურნირი'}</Link>
                      <span>
                        {categories[a.category ?? ''] ?? '—'}
                        {place(a) ? ` · ${place(a)} ადგილი` : ''}
                        {a.reason && a.reason !== 'AWARD_REASON_PLACE' ? ` · ${awardReasons[a.reason] ?? ''}` : ''}
                      </span>
                    </div>
                    <div className="pf-award-side">
                      <b>{a.points ?? 0}</b>
                      <span>{awardStatuses[a.status ?? ''] ?? ''}{a.expires_at ? ` · ${date(a.expires_at)}-მდე` : ''}</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      <aside className="pf-col-side">
        <section className="pf-section">
          <SectionHead title="ჯილდოები" count={awards.length} />
          <ul className="pf-award-cats">
            <li>
              <button type="button" className={!cat ? 'is-active' : ''} onClick={() => setCat('')}>ყველა ({awards.length})</button>
            </li>
            {order.map((c) => (
              <li key={c}>
                <button type="button" className={cat === c ? 'is-active' : ''} onClick={() => setCat(c)}>
                  {categories[c]} ({counts.get(c) ?? 0})
                </button>
              </li>
            ))}
          </ul>
        </section>
        <p className="pf-side-note is-left">
          ქულები ითვლება Ujarimod-ის წესებით: <Link to="/ranking">Ranking-ის ცხრილი</Link> · <Link to="/rules">წესები</Link>
        </p>
      </aside>
    </div>
  )
}

function Points({ label, value, big }: { label: string; value?: number; big?: boolean }) {
  return (
    <div className={`pf-pts${big ? ' is-big' : ''}`}>
      <span className="pf-pts-label">{label}</span>
      <span className="pf-pts-value">{Number(value ?? 0).toLocaleString('ka-GE')}</span>
    </div>
  )
}
