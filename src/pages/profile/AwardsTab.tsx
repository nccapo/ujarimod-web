import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { awardReasons, awardStatuses, categories, date } from '../../lib/labels'
import { placeText, shortDate, tourLine } from '../../lib/profile'
import { notFound, unsupported, type PlayerTournament, type RankingAward, type RankingStanding } from '../../lib/reads'
import { IconMedal } from '../../shell/icons'
import { SectionHead } from './parts'
import { useProfile } from './Profile'

type FullAward = RankingAward
type Standing = RankingStanding

const order = ['TOURNAMENT_CATEGORY_GRAND_SLAM', 'TOURNAMENT_CATEGORY_MASTERS', 'TOURNAMENT_CATEGORY_OPEN_100', 'TOURNAMENT_CATEGORY_CHALLENGER', 'TOURNAMENT_CATEGORY_CHRISTMAS_CUP']
const tone: Record<string, string> = {
  TOURNAMENT_CATEGORY_GRAND_SLAM: 'gold',
  TOURNAMENT_CATEGORY_MASTERS: 'purple',
  TOURNAMENT_CATEGORY_OPEN_100: 'blue',
  TOURNAMENT_CATEGORY_CHALLENGER: 'green',
  TOURNAMENT_CATEGORY_CHRISTMAS_CUP: 'red',
}

const place = (a: FullAward) => placeText(a.place, a.place_to)

/**
 * AwardsTab is the player's Ujarimod Ranking: points per category and every
 * tournament award (Rating's ranking.player), then every tournament the
 * player entered (Tournament's player history). Both are public: signed out
 * they come from the Gateway's public routes.
 */
export function AwardsTab() {
  const { card, reader } = useProfile()
  const [data, setData] = useState<{ standing?: Standing; awards?: FullAward[] } | null>(null)
  const [error, setError] = useState('')
  const [cat, setCat] = useState('')

  useEffect(() => {
    let live = true
    setError('')
    void reader
      .playerRanking(card, true)
      .then((r) => live && setData(r))
      .catch((e) => {
        if (!live) return
        if (notFound(e)) setData({})
        else setError(unsupported(e) ? 'Ranking-ის ჯილდოები ჩანს შესვლის შემდეგ.' : 'Ranking-ის დეტალები ვერ ჩაიტვირთა.')
      })
    return () => {
      live = false
    }
  }, [reader, card])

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
          {error ? (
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

        <TournamentHistory />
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

/** TournamentHistory pages every tournament the player entered, newest start first. */
function TournamentHistory() {
  const { card, reader } = useProfile()
  const [rows, setRows] = useState<PlayerTournament[] | null>(null)
  const [cursor, setCursor] = useState('')
  const [busy, setBusy] = useState(false)
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    let live = true
    setRows(null)
    void reader
      .tournaments(card, undefined, 20)
      .then((p) => {
        if (!live) return
        setRows(p.tournaments)
        setCursor(p.next_cursor ?? '')
      })
      .catch((e) => {
        if (!live) return
        // A Gateway without the query: leave the section out.
        if (unsupported(e)) setHidden(true)
        setRows([])
      })
    return () => {
      live = false
    }
  }, [reader, card])

  const more = useCallback(() => {
    if (!cursor || busy) return
    setBusy(true)
    void reader
      .tournaments(card, cursor, 20)
      .then((p) => {
        setRows((cur) => [...(cur ?? []), ...p.tournaments])
        setCursor(p.next_cursor ?? '')
      })
      .catch(() => undefined)
      .finally(() => setBusy(false))
  }, [reader, card, cursor, busy])

  if (hidden) return null
  return (
    <section className="pf-section">
      <SectionHead title="ტურნირები" count={rows && !cursor ? rows.length : undefined} />
      {!rows ? (
        <p className="pf-empty">იტვირთება…</p>
      ) : rows.length === 0 ? (
        <p className="pf-empty">ტურნირში ჯერ არ უთამაშია.</p>
      ) : (
        <div className="pf-award-list">
          {rows.map((t) => (
            <div key={t.tournament_id} className={`pf-award-row${t.status === 'TOURNAMENT_STATUS_CANCELLED' || (t.entry_status && t.entry_status !== 'ENTRY_STATUS_ACCEPTED') ? ' is-faded' : ''}`}>
              <div className="pf-award-main">
                <Link to={`/tournament/${t.tournament_id}`}>{t.name || 'ტურნირი'}</Link>
                <span>{tourLine(t)}</span>
              </div>
              <div className="pf-award-side">
                <b>{t.games_played ? `${t.games_played} პარტია` : '—'}</b>
                <span>{shortDate(t.completed_at || t.starts_at)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      {rows && cursor && (
        <button type="button" className="pf-foot" disabled={busy} onClick={more}>
          {busy ? 'იტვირთება…' : 'მეტის ჩატვირთვა'} <span aria-hidden>›</span>
        </button>
      )}
    </section>
  )
}
