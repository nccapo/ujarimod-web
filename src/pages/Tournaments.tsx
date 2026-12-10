import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { command, errorCode, type Gateway } from '../lib/gateway'
import { poolLabel, pools } from '../lib/chess'
import { categories } from '../lib/labels'
import { useHandles } from '../lib/players'
import { useGateway, useSession } from '../lib/session'
import {
  actions,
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
      {me?.roles?.includes('admin') && <CreateTournament />}
    </div>
  )
}

// Local time for a datetime-local input, 25 minutes ahead (minimum lead time
// is the server's: UJR_TOURNAMENT_MIN_LEAD_TIME).
function defaultStart() {
  const d = new Date(Date.now() + 25 * 60_000)
  d.setSeconds(0, 0)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

// The categories an admin can create in release 2 (Christmas Cup needs the
// knockout, later); Tournament checks them again.
const createCategories = [
  { value: 'OPEN_100', label: 'Open 100' },
  { value: 'MASTERS', label: 'Masters' },
  { value: 'GRAND_SLAM', label: 'Grand Slam' },
  { value: 'CHALLENGER', label: 'Challenger' },
] as const
type CreateCategory = (typeof createCategories)[number]['value']
const seriesPattern = '[a-z][a-z0-9\\-]{1,39}'
const validSeries = (s: string) => /^[a-z][a-z0-9-]{1,39}$/.test(s.trim())

export function CreateTournament() {
  const gw = useGateway()
  const nav = useNavigate()
  const [name, setName] = useState('')
  const [pool, setPool] = useState(3)
  const [rounds, setRounds] = useState(5)
  const [start, setStart] = useState(defaultStart)
  const [pause, setPause] = useState('')
  const [category, setCategory] = useState<CreateCategory>('OPEN_100')
  const [series, setSeries] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const p = pools[pool]
    const r = await command(gw, {
      type: 'tournament.create',
      name: name.trim(),
      pool: { initial_ms: p.initial_ms, increment_ms: p.increment_ms },
      rounds,
      starts_at: new Date(start).toISOString(),
      ...(pause ? { round_pause_ms: Number(pause) * 60_000 } : {}),
      category,
      ...(category === 'CHALLENGER' ? {} : { series_id: series.trim() }),
    })
    setBusy(false)
    if (!r) return setError('კავშირი შეწყდა — შეამოწმე სია, სანამ თავიდან სცდი.')
    const c = errorCode(r)
    if (c) return setError(failure(c))
    const t = (r.payload as { tournament?: Tournament }).tournament
    if (t) nav(`/tournament/${t.tournament_id}`)
  }

  return (
    <form className="card create" onSubmit={(e) => void submit(e)}>
      <h2>ახალი ტურნირი (ადმინისტრატორი)</h2>
      <label>სახელი<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="row">
        <label>კონტროლი
          <select value={pool} onChange={(e) => setPool(Number(e.target.value))}>
            {pools.map((p, i) => <option key={i} value={i}>{poolLabel(p.initial_ms, p.increment_ms)} · {p.category}</option>)}
          </select>
        </label>
        <label>ტურები<input type="number" min={1} max={20} value={rounds} onChange={(e) => setRounds(Number(e.target.value))} /></label>
        <label>პაუზა ტურებს შორის, წთ<input type="number" min={0} max={30} placeholder="ნაგულისხმევი" value={pause} onChange={(e) => setPause(e.target.value)} /></label>
      </div>
      <div className="row">
        <label>კატეგორია
          <select value={category} onChange={(e) => setCategory(e.target.value as CreateCategory)}>
            {createCategories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>
        {category !== 'CHALLENGER' && (
          <label>სერია
            <input required pattern={seriesPattern} maxLength={40} placeholder="მაგ. kalanda" value={series}
              onChange={(e) => setSeries(e.target.value.toLowerCase())} />
          </label>
        )}
      </div>
      <small>
        {category === 'CHALLENGER'
          ? 'Challenger-ს სერია არ აქვს; მისი ქულები 365 დღეში იწურება.'
          : 'ერთი სერიის მომდევნო გათამაშება წინა გათამაშების ქულებს ჩაანაცვლებს (მაგ. kalanda, rtveli, birthday-masters). სახელის ან თარიღის შეცვლისას აირჩიე ის სერია, რომელსაც ტურნირი ანაცვლებს.'}
      </small>
      <label>დაწყება<input type="datetime-local" required value={start} onChange={(e) => setStart(e.target.value)} /></label>
      <small>რეგისტრაცია იხურება დაწყებამდე 15 წუთით ადრე.</small>
      <button disabled={busy || !name.trim() || (category !== 'CHALLENGER' && !validSeries(series))}>{busy ? 'იქმნება…' : 'შექმნა'}</button>
      {error && <p className="error">{error}</p>}
    </form>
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
        <div className="stat"><span className="label">ტური</span><span className="value">{t.current_round ? `${t.current_round}/${t.rounds}` : t.rounds}</span><span className="muted small">შვეიცარიული სისტემა</span></div>
        <div className="stat"><span className="label">დაწყება</span><span className="value small-value">{when(t.starts_at)}</span><span className="muted small">რეგისტრაცია {when(t.registration_closes_at)}-მდე</span></div>
        <div className="stat"><span className="label">მონაწილე</span><span className="value">{t.accepted_entries ?? 0}{t.max_entries ? `/${t.max_entries}` : ''}</span>{t.organizer_id && <span className="muted small">Challenger · ორგანიზატორი {who(t.organizer_id)}{t.min_entries ? ` · მინ. ${t.min_entries}` : ''}</span>}</div>
      </div>

      {holdText(t) && <div className="banner paused-banner" role="status">{holdText(t)} მიმდინარე პარტიები შეჩერებულია და გაგრძელდება იმავე პოზიციით და დროით.</div>}
      {me?.roles?.includes('admin') && <TournamentAdmin t={t} reload={load} />}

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
                    <td><b>{score(p.result) || (p.game_id ? 'მიმდინარეობს' : '…')}</b></td>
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
    setBusy(false)
    if (!r) setNote('კავშირი შეწყდა — ვამოწმებთ ტურნირის მდგომარეობას.')
    else if (errorCode(r)) setNote(failure(errorCode(r)))
    else setNote('შესრულდა.')
    void reload()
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
