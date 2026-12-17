import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FreshnessNote } from '../components/Freshness'
import { errorCode, type Gateway } from '../lib/gateway'
import type { Freshness } from '../lib/freshness'
import { awardReasons, awardStatuses, categories, date } from '../lib/labels'
import type { RankingRow } from '../lib/reads'
import { useSession } from '../lib/session'
import { useReader } from '../lib/useReader'
import { PlayerName } from '../components/PlayerName'

const PAGE = 50

function Row({ r, mine }: { r: RankingRow; mine?: boolean }) {
  return (
    <tr className={mine ? 'mine' : ''}>
      <td>{r.rank}</td>
      <td><PlayerName p={r.player} /></td>
      <td><b>{r.points ?? 0}</b></td>
      <td className="muted">{r.grand_slam_points ?? 0}</td>
      <td className="muted">{r.masters_points ?? 0}</td>
      <td className="muted">{r.open100_points ?? 0}</td>
      <td className="muted hide-narrow">{r.challenger_points ?? 0}</td>
      <td className="muted hide-narrow">{r.friendly_games ?? 0}</td>
    </tr>
  )
}

/** Ranking is the Ujarimod Ranking table, paged by the opaque keyset cursor. */
export function Ranking() {
  const reader = useReader()
  const { me } = useSession()
  const [rows, setRows] = useState<RankingRow[] | null>(null)
  const [cursor, setCursor] = useState('')
  const [freshness, setFreshness] = useState<Freshness | undefined>()
  const [mine, setMine] = useState<RankingRow | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!reader) return
    setRows(null)
    setError('')
    reader
      .ranking(undefined, PAGE)
      .then((p) => {
        setRows(p.rows)
        setCursor(p.next_cursor ?? '')
        setFreshness(p.freshness)
      })
      .catch(() => setError('Ranking ვერ ჩაიტვირთა. სცადე მოგვიანებით.'))
    // The player's own line, wherever it is in the table.
    if (me)
      reader
        .card(me.handle)
        .then((c) => setMine(c.card.ranking ?? null))
        .catch(() => setMine(null))
  }, [reader, me])

  const more = async () => {
    if (!reader || !cursor) return
    setBusy(true)
    try {
      const p = await reader.ranking(cursor, PAGE)
      setRows((r) => [...(r ?? []), ...p.rows])
      setCursor(p.next_cursor ?? '')
      setFreshness(p.freshness)
    } catch {
      setError('შემდეგი გვერდი ვერ ჩაიტვირთა.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ranking">
      <h1>Chessing Ranking</h1>
      <p className="muted small">
        ქულები ტურნირების საბოლოო ცხრილებიდან. თანაბარი ქულისას რიგს წყვეტს Grand Slam-ის, Masters-ისა და Open 100-ის ქულები, შემდეგ Friendly პარტიების რაოდენობა. 0 ქულის მქონე ყველა მოთამაშეს საერთო ადგილი აქვს; პარტიების რაოდენობა მხოლოდ მათ ჩამონათვალში რიგს განსაზღვრავს.{' '}
        <Link to="/rules#ranking">წესები</Link>
      </p>
      <FreshnessNote freshness={freshness} sources={['ranking_through']} />
      {mine && (
        <div className="card mine-line">
          <span>შენი ადგილი: <b>{mine.rank}</b> · {mine.points ?? 0} ქულა</span>
          <Link to={`/player/${mine.player.handle}#ranking`}>ქულების დეტალები</Link>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {rows === null ? (
        !error && <p className="muted">იტვირთება…</p>
      ) : rows.length === 0 ? (
        <p className="muted">Ranking ჯერ ცარიელია.</p>
      ) : (
        <>
          <div className="scroll-x">
            <table>
              <thead>
                <tr>
                  <th>#</th><th>მოთამაშე</th><th>ქულა</th><th title="Grand Slam">GS</th><th>Masters</th><th>Open 100</th>
                  <th className="hide-narrow">Challenger</th><th className="hide-narrow" title="Friendly პარტიები">პარტიები</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => <Row key={r.player.player_id} r={r} mine={r.player.player_id === mine?.player.player_id} />)}
              </tbody>
            </table>
          </div>
          {cursor && <button className="secondary" disabled={busy} onClick={() => void more()}>{busy ? 'იტვირთება…' : 'მეტის ჩატვირთვა'}</button>}
        </>
      )}
    </div>
  )
}

type Standing = {
  points?: number
  grand_slam_points?: number
  masters_points?: number
  open100_points?: number
  challenger_points?: number
  next_expiry_at?: string
}
type Award = {
  tournament_id: string
  tournament_name?: string
  category?: string
  series_id?: string
  place?: number
  place_to?: number
  points?: number
  reason?: string
  status?: string
  earned_at?: string
  expires_at?: string
}

const place = (a: Award) => (a.place ? (a.place_to && a.place_to !== a.place ? `${a.place}–${a.place_to}` : String(a.place)) : '—')

/**
 * RankingBreakdown is a player's points per tournament with their expiry
 * (Rating's ranking-player, computed at Rating's clock), signed in only.
 */
export function RankingBreakdown({ gw, playerId }: { gw: Gateway; playerId: string }) {
  const [history, setHistory] = useState(false)
  const [data, setData] = useState<{ standing?: Standing; awards?: Award[] } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setError('')
    void gw
      .request({ type: 'ranking.player', player_id: playerId, include_history: history })
      .then((r) => {
        const c = errorCode(r)
        if (c && !c.endsWith('NOT_FOUND')) return setError('Ranking-ის დეტალები ვერ ჩაიტვირთა.')
        setData((r.payload as typeof data) ?? {})
      })
      .catch(() => setError('Ranking-ის დეტალები ვერ ჩაიტვირთა.'))
  }, [gw, playerId, history])

  if (error) return <p className="error">{error}</p>
  if (!data) return <p className="muted">იტვირთება…</p>
  const s = data.standing ?? {}
  const awards = data.awards ?? []
  return (
    <div className="breakdown">
      <div className="stats">
        <div className="stat"><span className="label">სულ</span><span className="value">{s.points ?? 0}</span></div>
        <div className="stat"><span className="label">Grand Slam</span><span className="value">{s.grand_slam_points ?? 0}</span></div>
        <div className="stat"><span className="label">Masters</span><span className="value">{s.masters_points ?? 0}</span></div>
        <div className="stat"><span className="label">Open 100</span><span className="value">{s.open100_points ?? 0}</span></div>
        <div className="stat"><span className="label">Challenger</span><span className="value">{s.challenger_points ?? 0}</span></div>
      </div>
      {s.next_expiry_at && <p className="muted small">შემდეგი ქულების ვადა იწურება: {date(s.next_expiry_at, true)}</p>}
      {awards.length === 0 ? (
        <p className="muted">{history ? 'ტურნირის ქულები ჯერ არ არის.' : 'მოქმედი ქულები ჯერ არ არის.'}</p>
      ) : (
        <div className="scroll-x">
          <table>
            <thead>
              <tr><th>ტურნირი</th><th>კატეგორია</th><th>ადგილი</th><th>ქულა</th><th>სტატუსი</th><th>მოქმედებს</th></tr>
            </thead>
            <tbody>
              {awards.map((a) => (
                <tr key={`${a.tournament_id}-${a.status}-${a.earned_at}`} className={a.status === 'AWARD_STATUS_ACTIVE' ? '' : 'muted'}>
                  <td><Link to={`/tournament/${a.tournament_id}`}>{a.tournament_name || 'ტურნირი'}</Link></td>
                  <td>{categories[a.category ?? ''] ?? '—'}</td>
                  <td>{place(a)}{a.reason && a.reason !== 'AWARD_REASON_PLACE' ? ` · ${awardReasons[a.reason] ?? ''}` : ''}</td>
                  <td><b>{a.points ?? 0}</b></td>
                  <td>{awardStatuses[a.status ?? ''] ?? ''}</td>
                  <td className="muted small">{date(a.earned_at)} – {date(a.expires_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={history} onChange={(e) => setHistory(e.target.checked)} /> ისტორიის ჩვენება (ჩანაცვლებული და ვადაგასული ქულები)
      </label>
    </div>
  )
}
