import { useCallback, useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { command, errorCode, type Gateway } from '../lib/gateway'
import { poolLabel } from '../lib/chess'
import { categories } from '../lib/labels'
import { isDeletedId, useHandles } from '../lib/players'
import { DELETED_LABEL } from '../lib/deleted'
import { useGateway, useSession } from '../lib/session'
import {
  actions,
  correctable,
  engineLabel,
  reinstatable,
  resultChoices,
  type CorrectedResult,
  place,
  playable,
  points,
  roundLabels,
  score,
  seat,
  statusLabels,
  tabs,
  type Assignment,
  type Entry,
  type Pairing,
  type Round,
  type Standings,
  type Tournament,
} from '../lib/tournament'
import { holdText } from '../lib/incident'

type Detail = { tournament?: Tournament; rounds?: Round[]; entries?: Entry[]; my_entry?: Entry }

const failures: Record<string, string> = {
  ERROR_CODE_REGISTRATION_CLOSED: 'რეგისტრაცია უკვე დახურულია.',
  ERROR_CODE_NOT_REGISTERED: 'ამ ტურნირზე დარეგისტრირებული არ ხარ.',
  ERROR_CODE_INVALID_STATE: 'ტურნირის ახლანდელ მდგომარეობაში ეს ვერ მოხერხდება.',
  ERROR_CODE_PLAYER_RESTRICTED: 'Fair Play-ის გადაწყვეტილებით ტურნირებში მონაწილეობა შეზღუდული გაქვს.',
  ERROR_CODE_FORBIDDEN: 'ამის უფლება არ გაქვს.',
  ERROR_CODE_FULL: 'ყველა ადგილი დაკავებულია.',
  // Neutral on purpose: a player blocked by the Organizer is not told (Q31).
  ERROR_CODE_ENTRY_REFUSED: 'ამ ტურნირზე რეგისტრაცია შეუძლებელია.',
  FORBIDDEN: 'ამის უფლება არ გაქვს.',
  ERROR_CODE_INVALID_ARGUMENT: 'მონაცემები არასწორია (დრო, ტურები, კონტროლი, კატეგორია ან სერია).',
  ERROR_CODE_NOT_FOUND: 'ტურნირი ვერ მოიძებნა.',
  ERROR_CODE_DEPENDENCY_UNAVAILABLE: 'ტურნირები დროებით მიუწვდომელია, სცადე მოგვიანებით.',
  DEPENDENCY_UNAVAILABLE: 'ტურნირები დროებით მიუწვდომელია, სცადე მოგვიანებით.',
  ERROR_CODE_OVERLOADED: 'სერვერი გადატვირთულია, სცადე მოგვიანებით.',
  ERROR_CODE_VERSION_CONFLICT: 'ტურნირი ამასობაში შეიცვალა — ნაჩვენებია ახალი მდგომარეობა, სცადე თავიდან.',
  VERSION_CONFLICT: 'ტურნირი ამასობაში შეიცვალა — ნაჩვენებია ახალი მდგომარეობა, შეამოწმე და სცადე თავიდან.',
  INVALID_STATE: 'ტურნირის ან წყვილის ახლანდელ მდგომარეობაში ეს ვერ მოხერხდება.',
  NOT_REGISTERED: 'ეს მოთამაშე ტურნირის შემადგენლობაში არ არის.',
  NOT_FOUND: 'ტურნირი ან წყვილი ვერ მოიძებნა.',
  INVALID_ARGUMENT: 'მონაცემები არასწორია — მიზეზი სავალდებულოა (მაქს. 500 სიმბოლო).',
  OVERLOADED: 'სერვერი გადატვირთულია, სცადე მოგვიანებით.',
}
export const failure = (c: string) => failures[c] ?? `შეცდომა: ${c}`
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('ka-GE', { dateStyle: 'medium', timeStyle: 'short' }) : '—')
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
      setHeld(holdText((r.payload as Detail | undefined)?.tournament))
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
        <p className="muted">ამ ჩანართში ტურნირი არ არის.</p>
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
                  {t.status !== 'TOURNAMENT_STATUS_REGISTRATION_OPEN' && <span className="muted small"> · {statusLabels[t.status] ?? t.status}</span>}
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

export function TournamentPage() {
  const { id = '' } = useParams()
  const gw = useGateway()
  const { me } = useSession()
  const [detail, setDetail] = useState<Detail | null>(null)
  const [standings, setStandings] = useState<Standings | null>(null)
  const [round, setRound] = useState(0) // 0: the current round
  const [pairings, setPairings] = useState<{ round?: Round; pairings?: Pairing[] } | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const mine = useAssignments(gw).filter((a) => a.tournament_id === id)
  const admin = !!me?.roles?.includes('admin')
  const [fix, setFix] = useState<Fix | null>(null)

  const load = useCallback(async () => {
    const r = await gw.request({ type: 'tournament.get', tournament_id: id }).catch(() => null)
    if (!r) return
    const c = errorCode(r)
    if (c) return setError(failure(c))
    const d = r.payload as Detail
    setDetail(d)
    if (!d.tournament?.current_round) return
    const [s, p] = await Promise.all([
      gw.request({ type: 'tournament.standings', tournament_id: id }).catch(() => null),
      gw.request({ type: 'tournament.pairings', tournament_id: id, ...(round ? { round } : {}) }).catch(() => null),
    ])
    if (s && !errorCode(s)) setStandings((s.payload as { standings?: Standings }).standings ?? null)
    if (p && !errorCode(p)) setPairings(p.payload as { round?: Round; pairings?: Pairing[] })
  }, [gw, id, round])

  // Re-read on reconnect, on an assignment hint, and every few seconds while
  // the tournament can still change: other boards' results are not pushed.
  const status = detail?.tournament?.status ?? ''
  useEffect(() => {
    void load()
    const offReady = gw.on('ready', () => void load())
    const offPush = gw.on('tournament.assignments', () => void load())
    const live = ['TOURNAMENT_STATUS_REGISTRATION_OPEN', 'TOURNAMENT_STATUS_REGISTRATION_CLOSED', 'TOURNAMENT_STATUS_RUNNING', 'TOURNAMENT_STATUS_ON_HOLD', ''].includes(status)
    const t = live ? setInterval(() => void load(), 10_000) : undefined
    return () => {
      offReady()
      offPush()
      clearInterval(t)
    }
  }, [gw, load, status])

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

  if (error && !detail) return <p className="error">{error}</p>
  const t = detail?.tournament
  if (!t) return <p className="muted">იტვირთება…</p>
  const can = actions(t, detail.my_entry)
  const entries = [...(detail.entries ?? [])].sort((a, b) => (a.pairing_number || 1e9) - (b.pairing_number || 1e9))
  const rounds = detail.rounds ?? []
  const shown = pairings?.round?.number ?? t.current_round ?? 0

  return (
    <div className="tournament">
      <p className="muted small"><Link to="/tournaments">← ტურნირები</Link></p>
      <h1>{t.name}</h1>
      {t.category && categories[t.category] && (
        <p className="muted">{categories[t.category]}{t.series_id ? ` · სერია ${t.series_id}` : ''}</p>
      )}
      <div className="stats">
        <div className="stat"><span className="label">სტატუსი</span><span className="value small-value">{statusLabels[t.status] ?? t.status}</span>{t.status_reason && <span className="muted small">{t.status_reason}</span>}</div>
        <div className="stat"><span className="label">კონტროლი</span><span className="value">{control(t)}</span></div>
        <div className="stat"><span className="label">ტური</span><span className="value">{t.current_round ? `${t.current_round}/${t.rounds}` : t.rounds}</span><span className="muted small">{engineLabel(t.pairing_engine)}</span></div>
        <div className="stat"><span className="label">დაწყება</span><span className="value small-value">{when(t.starts_at)}</span><span className="muted small">რეგისტრაცია {when(t.registration_closes_at)}-მდე</span></div>
        <div className="stat"><span className="label">მონაწილე</span><span className="value">{t.accepted_entries ?? 0}{t.max_entries ? `/${t.max_entries}` : ''}</span>{t.organizer_id && <span className="muted small">Challenger · ორგანიზატორი {who(t.organizer_id)}{t.min_entries ? ` · მინ. ${t.min_entries}` : ''}</span>}</div>
      </div>

      {holdText(t) && <div className="banner paused-banner" role="status">{holdText(t)} მიმდინარე პარტიები შეჩერებულია და გაგრძელდება იმავე პოზიციით და დროით.</div>}
      {admin && <TournamentAdmin t={t} reload={load} />}
      {fix && <AdminFix t={t} fix={fix} who={who} onClose={() => setFix(null)} onDone={(msg) => { setFix(null); setNotice(msg); void load() }} reload={load} />}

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
                        <span className="corrected-mark" title={admin && p.correction_reason ? `მიზეზი: ${p.correction_reason}` : undefined}>
                          · შესწორებული{p.original_result ? ` (თავდაპირველად ${score(p.original_result) || '—'})` : ''}
                        </span>
                      )}
                      {admin && correctable(t, p) && (
                        <button className="secondary inline-admin" onClick={() => setFix({ kind: 'result', pairing: p })}>შედეგის შესწორება</button>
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
              {admin && reinstatable(t, e) && (
                <button className="secondary inline-admin" onClick={() => setFix({ kind: 'reinstate', playerId: e.player_id })}>დისკვალიფიკაციის გაუქმება</button>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

type Fix = { kind: 'reinstate'; playerId: string } | { kind: 'result'; pairing: Pairing }

const choiceLabels: Record<CorrectedResult, string> = { WHITE_WIN: '1–0 · თეთრებმა მოიგეს', BLACK_WIN: '0–1 · შავებმა მოიგეს', DRAW: '½–½ · ფრე' }

/**
 * AdminFix is the admin's dialog for tournament.reinstate (undo a
 * disqualification) and tournament.correct-result (standings only: the game
 * record and ratings are untouched, pairings already made stand). A reason
 * is mandatory (≤ 500) and goes to Tournament's audit. A version conflict
 * reloads the tournament and asks to check and retry.
 */
function AdminFix({ t, fix, who, onClose, onDone, reload }: {
  t: Tournament
  fix: Fix
  who: (pid?: string) => ReactNode
  onClose: () => void
  onDone: (msg: string) => void
  reload: () => Promise<void>
}) {
  const gw = useGateway()
  const { status } = useSession()
  const ids = { reason: useId(), result: useId(), title: useId() }
  const choices = fix.kind === 'result' ? resultChoices(fix.pairing.result) : []
  const [result, setResult] = useState<CorrectedResult | ''>(choices[0] ?? '')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const n = [...reason.trim()].length
  const ok = n > 0 && n <= 500 && (fix.kind === 'reinstate' || !!result) && status === 'ready'

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [busy, onClose])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const base = { tournament_id: t.tournament_id, expected_version: t.version, reason: reason.trim() }
    const r = await command(gw, fix.kind === 'reinstate'
      ? { type: 'tournament.reinstate', ...base, player_id: fix.playerId }
      : { type: 'tournament.correct-result', ...base, pairing_id: fix.pairing.pairing_id, result })
    const c = r ? errorCode(r) : ''
    if (!r || c) {
      // A retry sends the version this re-read brings; the button waits for it.
      await reload()
      setBusy(false)
      setError(r ? failure(c) : 'კავშირი შეწყდა — ვამოწმებთ ტურნირის მდგომარეობას; შეამოწმე, შესრულდა თუ არა, სანამ თავიდან სცდი.')
      return
    }
    setBusy(false)
    onDone(fix.kind === 'reinstate' ? 'დისკვალიფიკაცია გაუქმდა; ცხრილი განახლდება.' : 'შედეგი შესწორდა; ცხრილი გადაითვლება.')
  }

  return (
    <div className="tadmin-dialog" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <form className="card" role="dialog" aria-modal="true" aria-labelledby={ids.title} onSubmit={(e) => void submit(e)}>
        {fix.kind === 'reinstate' ? (
          <>
            <h2 id={ids.title}>დისკვალიფიკაციის გაუქმება</h2>
            <p>მოთამაშე: <b>{who(fix.playerId)}</b></p>
            <p className="muted small">მოთამაშე დაბრუნდება ტურნირში: მიმდინარე ტურნირში შემდეგი ტურიდან დაწყვილდება (გამოტოვებული ტურები ისე რჩება). ბოლო ცხრილი ხელახლა გამოქვეყნდება და პრიზისა და Ranking-ის ქულების უფლება აღდგება.</p>
          </>
        ) : (
          <>
            <h2 id={ids.title}>შედეგის შესწორება</h2>
            <p>ტური {fix.pairing.round}, დაფა {fix.pairing.board}: <b>{who(fix.pairing.white_player_id)}</b> – <b>{who(fix.pairing.black_player_id)}</b></p>
            <p>ახლანდელი შედეგი: <b>{score(fix.pairing.result)}</b>{fix.pairing.corrected && fix.pairing.original_result ? <span className="muted"> (თავდაპირველად {score(fix.pairing.original_result)})</span> : null}</p>
            <label htmlFor={ids.result}>ახალი შედეგი</label>
            <select id={ids.result} value={result} onChange={(e) => setResult(e.target.value as CorrectedResult)}>
              {choices.map((c) => <option key={c} value={c}>{choiceLabels[c]}</option>)}
            </select>
            <p className="muted small">იცვლება მხოლოდ ცხრილი: ამ ტურის და ყველა შემდეგი დახურული ტურის ქულები და დამატებითი მაჩვენებლები გადაითვლება. უკვე შედგენილი წყვილები რჩება; პარტიის ჩანაწერი და რეიტინგი არ იცვლება.</p>
          </>
        )}
        <label htmlFor={ids.reason}>მიზეზი · სავალდებულო</label>
        <textarea id={ids.reason} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        <span className="muted small">{n} / 500 · ჩაიწერება აუდიტში</span>
        {status !== 'ready' && <p className="error">კავშირი არ არის — ქმედებას კავშირის აღდგენის შემდეგ გაგზავნი.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button className="danger" disabled={!ok || busy}>
            {busy ? 'იგზავნება…' : fix.kind === 'reinstate' ? 'დისკვალიფიკაციის გაუქმება' : 'შედეგის შესწორება'}
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={onClose}>უკან დაბრუნება</button>
        </div>
      </form>
    </div>
  )
}

/** TournamentAdmin holds, resumes or cancels a tournament (admins). */
function TournamentAdmin({ t, reload }: { t: Tournament; reload: () => Promise<void> }) {
  const gw = useGateway()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const running = t.status === 'TOURNAMENT_STATUS_RUNNING'
  const held = t.status === 'TOURNAMENT_STATUS_ON_HOLD'
  const cancellable = held || t.status === 'TOURNAMENT_STATUS_REGISTRATION_OPEN' || t.status === 'TOURNAMENT_STATUS_REGISTRATION_CLOSED'
  if (!running && !held && !cancellable) return null

  const act = async (type: 'tournament.hold' | 'tournament.resume' | 'tournament.cancel') => {
    const needsReason = type !== 'tournament.resume'
    if (needsReason && !reason.trim()) return setNote('მიზეზი სავალდებულოა.')
    const ask = {
      'tournament.hold': 'ტურნირი შეჩერდება და მისი მიმდინარე პარტიების საათები გაჩერდება. გავაგრძელო?',
      'tournament.resume': 'ტურნირი გაგრძელდება; შეჩერებული პარტიები იმავე დროით განახლდება. გავაგრძელო?',
      'tournament.cancel': held
        ? 'ტურნირი გაუქმდება: შეჩერებული პარტიები გაუქმდება შედეგის გარეშე და საბოლოო ცხრილი არ გამოქვეყნდება. გავაგრძელო?'
        : 'ტურნირი გაუქმდება. გავაგრძელო?',
    }[type]
    if (!confirm(ask)) return
    setBusy(true)
    setNote('')
    const r = await command(gw, { type, tournament_id: t.tournament_id, expected_version: t.version, ...(needsReason ? { reason: reason.trim() } : {}) })
    await reload()
    setBusy(false)
    if (!r) setNote('კავშირი შეწყდა — ვამოწმებთ ტურნირის მდგომარეობას.')
    else if (errorCode(r)) setNote(failure(errorCode(r)))
    else setNote('შესრულდა.')
  }

  return (
    <section className="card tournament-admin">
      <h2>ადმინისტრირება</h2>
      {(running || cancellable) && (
        <label>მიზეზი<input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="მაგ. სერვერის ხარვეზი" /></label>
      )}
      <div className="row">
        {running && <button className="danger" disabled={busy} onClick={() => void act('tournament.hold')}>შეჩერება</button>}
        {held && <button disabled={busy} onClick={() => void act('tournament.resume')}>გაგრძელება</button>}
        {cancellable && <button className="danger" disabled={busy} onClick={() => void act('tournament.cancel')}>გაუქმება</button>}
      </div>
      {note && <p className="muted">{note}</p>}
    </section>
  )
}
