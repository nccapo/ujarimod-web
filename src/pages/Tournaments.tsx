import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { command, errorCode, type Gateway } from '../lib/gateway'
import { poolLabel } from '../lib/chess'
import { categories } from '../lib/labels'
import { isDeletedId, useHandles } from '../lib/players'
import { DELETED_LABEL } from '../lib/deleted'
import { useGateway, useSession } from '../lib/session'
import {
  actions,
  adminTournamentPath,
  byPairingNumber,
  engineLabel,
  failure,
  place,
  playable,
  points,
  roundLabels,
  score,
  seat,
  statusLabels,
  tabs,
  type Assignment,
  type Detail,
  type Tournament,
} from '../lib/tournament'
import { holdNotice, playerReason } from '../lib/tournamentReason'
import { useTournament } from '../lib/useTournament'
import { tbilisiDated } from '../admin/model'
import './tournaments.css'

// Tbilisi time with Georgian month names spelled out ("3 ნოე, 19:56"): a
// browser without Georgian locale data prints 'ka-GE' dates in English.
const when = (iso?: string) => (iso ? tbilisiDated(Date.parse(iso)) : '—')
const control = (t: Tournament) => poolLabel(t.time_control?.initial_ms ?? 0, t.time_control?.increment_ms ?? 0)

/** remember keeps the seat of a tournament game for the board page. */
function remember(a: Assignment) {
  sessionStorage.setItem(`game:${a.game_id}`, JSON.stringify({ ...seat(a), tournament: a.tournament_id }))
}

/** useAssignments is the player's current tournament games, kept up to date. */
export function useAssignments(gw: Gateway): Assignment[] {
  const [list, setList] = useState<Assignment[]>([])
  useEffect(() => {
    const read = () =>
      gw.request({ type: 'tournament.assignments' }).then((r) => {
        if (!errorCode(r)) setList((r.payload as { assignments?: Assignment[] } | undefined)?.assignments ?? [])
      }).catch(() => undefined)
    void read()
    const offReady = gw.on('ready', () => void read())
    // The push is a best-effort hint; re-read the authoritative list.
    const offPush = gw.on('tournament.assignments', () => void read())
    return () => {
      offReady()
      offPush()
    }
  }, [gw])
  return list
}

/** TournamentGameBanner points to a tournament game wherever the player is. */
export function TournamentGameBanner() {
  const gw = useGateway()
  const { pathname } = useLocation()
  const games = playable(useAssignments(gw)).filter((a) => pathname !== `/game/${a.game_id}`)
  const tid = games[0]?.tournament_id ?? ''
  const [held, setHeld] = useState('')
  // A held tournament's games are paused: say so instead of "waiting".
  useEffect(() => {
    setHeld('')
    if (!tid) return
    void gw.request({ type: 'tournament.get', tournament_id: tid }).then((r) => {
      const t = (r.payload as Detail | undefined)?.tournament
      setHeld(t?.status === 'TOURNAMENT_STATUS_ON_HOLD' ? (playerReason(t)?.text ?? '') : '')
    }).catch(() => undefined)
  }, [gw, tid])
  if (games.length === 0) return null
  const a = games[0]
  return (
    <div className="banner tournament-banner">
      {held ? `${held} ` : `ტურნირის პარტია (ტური ${a.round}) გელოდება — `}
      <Link to={`/game/${a.game_id}`} onClick={() => remember(a)}>დაფაზე გადასვლა</Link>
    </div>
  )
}

export function Tournaments() {
  const gw = useGateway()
  const { me } = useSession()
  const [tab, setTab] = useState<(typeof tabs)[number]['key']>('open')
  const [list, setList] = useState<Tournament[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setList(null)
    setError('')
    const statuses = tabs.find((t) => t.key === tab)!.statuses
    const read = () =>
      gw.request({ type: 'tournament.list', statuses, limit: 50 }).then((r) => {
        const c = errorCode(r)
        if (c) setError(failure(c))
        else setList((r.payload as { tournaments?: Tournament[] } | undefined)?.tournaments ?? [])
      }).catch(() => undefined)
    void read()
    return gw.on('ready', () => void read())
  }, [gw, tab])

  return (
    <div className="tournaments">
      <h1>ტურნირები</h1>
      <div className="toggle" role="tablist">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      {error ? (
        <p className="error">{error}</p>
      ) : list === null ? (
        <p className="muted">იტვირთება…</p>
      ) : list.length === 0 ? (
        <EmptyTab tab={tab} onOpenTab={() => setTab('open')} />
      ) : (
        <table>
          <thead>
            <tr><th>სახელი</th><th>კონტროლი</th><th>ტურები</th><th>დაწყება</th><th>მონაწილე</th></tr>
          </thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.tournament_id}>
                <td>
                  <Link to={`/tournament/${t.tournament_id}`}>{t.name}</Link>
                  {t.status === 'TOURNAMENT_STATUS_ON_HOLD' ? (
                    <> <span className="tag hold-tag" title={playerReason(t)?.text}>შეჩერებულია</span></>
                  ) : (
                    !['TOURNAMENT_STATUS_REGISTRATION_OPEN', 'TOURNAMENT_STATUS_RUNNING'].includes(t.status) && (
                      <span className="muted small"> · {statusLabels[t.status] ?? t.status}</span>
                    )
                  )}
                </td>
                <td>{control(t)}</td>
                <td>{t.current_round ? `${t.current_round}/${t.rounds}` : t.rounds}</td>
                <td className="muted">{when(t.starts_at)}</td>
                <td>{t.accepted_entries ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {me?.roles?.includes('admin') && <p className="muted"><Link to="/admin/tournaments?create=1">ტურნირის შექმნა</Link> — ადმინ პანელში.</p>}
    </div>
  )
}

type TabKey = (typeof tabs)[number]['key']

/** What each list tab holds, said when it is empty. */
const tabHelp: Record<TabKey, string> = {
  open: 'აქ ჩანს ტურნირები, რომლებზეც ახლა შეგიძლია დარეგისტრირდე — რეგისტრაცია დაწყებამდე 15 წუთით ადრე იხურება. ახლა ასეთი ტურნირი არ არის.',
  upcoming: 'აქ ჩანს ტურნირები, რომელთა რეგისტრაცია დაიხურა და დაწყებამდე 15 წუთზე ნაკლები რჩება. ახლა ასეთი ტურნირი არ არის.',
  running: 'აქ ჩანს მიმდინარე და დროებით შეჩერებული ტურნირები — მათი წყვილები და ცხრილი. ახლა ასეთი ტურნირი არ არის.',
  finished: 'აქ ჩანს დასრულებული და გაუქმებული ტურნირები და მათი საბოლოო ცხრილები. ჯერ ასეთი ტურნირი არ არის.',
}

/**
 * EmptyTab says what an empty tab will hold and where tournaments come
 * from. Notification does not announce new tournaments (it only writes to a
 * tournament's own participants), so it points to the rules' calendar
 * section instead of promising a notice.
 */
function EmptyTab({ tab, onOpenTab }: { tab: TabKey; onOpenTab: () => void }) {
  return (
    <div className="empty-tab">
      <p>{tabHelp[tab]}</p>
      <p className="muted">
        ტურნირები სეზონის კალენდრით ცხადდება და რეგისტრაციის გახსნისას „რეგისტრაცია ღიაა“ ჩანართში ჩნდება — იხილე{' '}
        <Link to="/rules#calendar">წესები: კალენდარი და ფორმატი</Link>.
      </p>
      {tab !== 'open' && (
        <button type="button" className="secondary" onClick={onOpenTab}>„რეგისტრაცია ღიაა“ ჩანართის ნახვა</button>
      )}
    </div>
  )
}

export function TournamentPage() {
  const { id = '' } = useParams()
  const gw = useGateway()
  const { me } = useSession()
  const { detail, standings, pairings, setRound, error: readError, reload: load } = useTournament(gw, id)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const mine = useAssignments(gw).filter((a) => a.tournament_id === id)
  const admin = !!me?.roles?.includes('admin')

  const ids = [
    detail?.tournament?.organizer_id ?? '',
    ...(detail?.entries ?? []).map((e) => e.player_id),
    ...(standings?.rows ?? []).map((s) => s.player_id),
    ...(pairings?.pairings ?? []).flatMap((p) => [p.white_player_id, p.black_player_id ?? '']),
  ]
  const handles = useHandles(gw, ids)
  const who = (pid?: string) => {
    if (!pid) return '—'
    if (isDeletedId(pid)) return <span className="deleted-player">{DELETED_LABEL}</span>
    const h = handles.get(pid)
    return h ? <Link to={`/player/${h}`}>{h}</Link> : <span className="muted">…</span>
  }

  const act = async (type: 'tournament.register' | 'tournament.withdraw') => {
    if (type === 'tournament.withdraw' && !confirm('ნამდვილად ტოვებ ტურნირს? მიმდინარე პარტია არ დანებდება, მაგრამ შემდეგ ტურებში აღარ დაგაწყვილებენ.')) return
    setBusy(true)
    setError('')
    setNotice('')
    const r = await command(gw, { type, tournament_id: id })
    setBusy(false)
    const c = r ? errorCode(r) : ''
    if (!r) setError('კავშირი შეწყდა — ვამოწმებთ შენს რეგისტრაციას.')
    else if (c) setError(failure(c))
    else setNotice(type === 'tournament.register' ? 'დარეგისტრირდი! 🎉' : 'ტურნირი დატოვე.')
    void load()
  }

  if (readError && !detail) return <p className="error">{readError}</p>
  const t = detail?.tournament
  if (!t) return <p className="muted">იტვირთება…</p>
  const can = actions(t, detail.my_entry)
  const entries = byPairingNumber(detail.entries)
  const rounds = detail.rounds ?? []
  const shown = pairings?.round?.number ?? t.current_round ?? 0
  const held = holdNotice(t)
  const reason = t.status === 'TOURNAMENT_STATUS_CANCELLED' ? playerReason(t)?.text : undefined

  return (
    <div className="tournament">
      <p className="muted small"><Link to="/tournaments">← ტურნირები</Link></p>
      <h1>{t.name}</h1>
      {t.category && categories[t.category] && (
        <p className="muted">{categories[t.category]}{t.series_id ? ` · სერია ${t.series_id}` : ''}</p>
      )}
      <div className="stats">
        {/* status_reason is operator text: a held tournament is explained in the banner below, a cancelled one here. */}
        <div className="stat status-stat"><span className="label">სტატუსი</span><span className="value small-value">{statusLabels[t.status] ?? '—'}</span>{reason && <span className="muted small">{reason}</span>}</div>
        <div className="stat"><span className="label">კონტროლი</span><span className="value">{control(t)}</span></div>
        <div className="stat"><span className="label">ტური</span><span className="value">{t.current_round ? `${t.current_round}/${t.rounds}` : t.rounds}</span><span className="muted small">{engineLabel(t.pairing_engine)}</span></div>
        <div className="stat date-stat"><span className="label">დაწყება</span><span className="value small-value">{when(t.starts_at)}</span><span className="muted small">რეგისტრაცია {when(t.registration_closes_at)}-მდე</span></div>
        <div className="stat"><span className="label">მონაწილე</span><span className="value">{t.accepted_entries ?? 0}{t.max_entries ? `/${t.max_entries}` : ''}</span>{t.organizer_id && <span className="muted small">Challenger · ორგანიზატორი {who(t.organizer_id)}{t.min_entries ? ` · მინ. ${t.min_entries}` : ''}</span>}</div>
      </div>

      {held && <div className="banner paused-banner" role="status">{held}</div>}
      {/* The admin's actions live in the panel only (admin-design-brief.md §5). */}
      {admin && <p className="muted small"><Link to={adminTournamentPath(t.tournament_id)}>ადმინისტრირება ადმინ პანელში →</Link></p>}

      {mine.filter((a) => a.color === 'BYE').map((a) => (
        <p key={a.pairing_id} className="notice">ტური {a.round}: ამ ტურში თავისუფალი ხარ (1 ქულა).</p>
      ))}
      {playable(mine).map((a) => (
        <div key={a.pairing_id} className="card my-game">
          <span>ტური {a.round}: შენი პარტია {a.color === 'WHITE' ? '♔ თეთრებით' : '♚ შავებით'} — მეტოქე {who(a.opponent_id)}</span>
          <Link className="button" to={`/game/${a.game_id}`} onClick={() => remember(a)}>დაფაზე გადასვლა</Link>
        </div>
      ))}

      <div className="row">
        {detail.my_entry?.status === 'ENTRY_STATUS_ACCEPTED' && <span className="tag">✓ დარეგისტრირებული ხარ</span>}
        {detail.my_entry?.status === 'ENTRY_STATUS_WITHDRAWN' && <span className="tag">ტურნირი დატოვე</span>}
        {detail.my_entry?.status === 'ENTRY_STATUS_DISQUALIFIED' && <span className="tag danger-tag">დისკვალიფიცირებული</span>}
        {can.register && <button disabled={busy} onClick={() => void act('tournament.register')}>რეგისტრაცია</button>}
        {can.withdraw && <button className="danger" disabled={busy} onClick={() => void act('tournament.withdraw')}>ტურნირის დატოვება</button>}
      </div>
      {notice && <p className="muted">{notice}</p>}
      {error && <p className="error">{error}</p>}

      {rounds.length > 0 && (
        <>
          <h2>წყვილები</h2>
          <div className="toggle" role="tablist" aria-label="ტური">
            {rounds.map((r) => (
              <button key={r.number} role="tab" aria-selected={shown === r.number} className={shown === r.number ? 'on' : ''} disabled={r.status === 'ROUND_STATUS_PLANNED'} onClick={() => setRound(r.number)}>
                {r.number}
              </button>
            ))}
          </div>
          {pairings?.round && <p className="muted small">ტური {pairings.round.number} · {roundLabels[pairings.round.status] ?? ''} · {when(pairings.round.starts_at)}</p>}
          {(pairings?.pairings ?? []).length === 0 ? (
            <p className="muted">ამ ტურის წყვილები ჯერ არ გამოქვეყნებულა.</p>
          ) : (
            <table>
              <thead><tr><th>დაფა</th><th>თეთრები</th><th>შედეგი</th><th>შავები</th></tr></thead>
              <tbody>
                {pairings!.pairings!.map((p) => (
                  <tr key={p.pairing_id}>
                    <td>{p.board}</td>
                    <td>{who(p.white_player_id)}</td>
                    <td>
                      <b>{score(p.result) || (p.game_id ? 'მიმდინარეობს' : '…')}</b>
                      {p.corrected && (
                        <span className="corrected-mark">
                          · შესწორებული{p.original_result ? ` (თავდაპირველად ${score(p.original_result) || '—'})` : ''}
                        </span>
                      )}
                    </td>
                    <td>{p.black_player_id ? who(p.black_player_id) : <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      {standings && (standings.rows ?? []).length > 0 && (
        <>
          <h2>{standings.final ? 'საბოლოო ცხრილი' : `ცხრილი ${standings.after_round ?? 0} ტურის შემდეგ`}</h2>
          <table>
            <thead><tr><th>ადგილი</th><th>მოთამაშე</th><th>ქულა</th><th title="ბუხჰოლცი უსუსტესი მეტოქის გარეშე">Bh-1</th><th>Bh</th><th>მოგება</th></tr></thead>
            <tbody>
              {standings.rows!.map((s) => (
                <tr key={s.player_id}>
                  <td>{place(s)}</td>
                  <td>
                    {who(s.player_id)}
                    {s.withdrawn && <span className="muted small"> · დატოვა</span>}
                    {s.disqualified && <span className="error small"> · დისკვალიფიცირებული</span>}
                  </td>
                  <td><b>{points(s.points_half)}</b></td>
                  <td className="muted">{points(s.buchholz_cut1_half)}</td>
                  <td className="muted">{points(s.buchholz_half)}</td>
                  <td className="muted">{s.wins ?? 0}/{s.games_played ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h2>მონაწილეები</h2>
      {entries.length === 0 ? (
        <p className="muted">ჯერ არავინ დარეგისტრირებულა.</p>
      ) : (
        <ol className="entries">
          {entries.map((e) => (
            <li key={e.player_id}>
              {who(e.player_id)}
              {e.status === 'ENTRY_STATUS_WITHDRAWN' && <span className="muted small"> · დატოვა</span>}
              {e.status === 'ENTRY_STATUS_DISQUALIFIED' && <span className="error small"> · დისკვალიფიცირებული</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
