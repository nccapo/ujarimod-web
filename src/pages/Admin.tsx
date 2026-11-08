import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { command, errorCode, type Msg } from '../lib/gateway'
import { useHandles } from '../lib/players'
import { useGateway, useSession } from '../lib/session'
import {
  actionStatusLabels,
  auditLabels,
  caseKindLabels,
  caseStatusLabels,
  categoryLabels,
  failure,
  findingLabels,
  findings,
  isAdmin,
  MaxText,
  sanctionActions,
  sanctionStatusLabels,
  scopeLabels,
  textError,
  type Case,
  type CaseDetail,
  type Sanction,
} from '../lib/fairplay'
import { gameStatusLabels, incidentActionLabels, summary, type ControlledGame, type IncidentGame } from '../lib/incident'

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('ka-GE', { dateStyle: 'medium', timeStyle: 'short' }) : '—')
const lostText = 'კავშირი შეწყდა — განაახლე გვერდი და შეამოწმე, შესრულდა თუ არა.'

/** AdminOnly hides a page from accounts without the admin role. */
export function AdminOnly({ children }: { children: ReactNode }) {
  const { me } = useSession()
  if (!isAdmin(me)) return <p className="muted">ეს გვერდი მხოლოდ ადმინისტრატორისთვისაა.</p>
  return <>{children}</>
}

export function AdminFairPlay() {
  const gw = useGateway()
  const [filter, setFilter] = useState<'OPEN' | 'DECIDED'>('OPEN')
  const [cases, setCases] = useState<Case[] | null>(null)
  const [error, setError] = useState('')

  const read = useCallback(async () => {
    const r = await gw.request({ type: 'fairplay.cases', statuses: [filter], limit: 100 }).catch(() => null)
    if (!r) return
    const c = errorCode(r)
    if (c) return setError(failure(c))
    setError('')
    setCases((r.payload as { cases?: Case[] } | undefined)?.cases ?? [])
  }, [gw, filter])

  useEffect(() => {
    setCases(null)
    void read()
    return gw.on('ready', () => void read())
  }, [gw, read])

  const handles = useHandles(gw, (cases ?? []).map((c) => c.accused_id))
  return (
    <div className="admin">
      <h1>Fair Play — საქმეები</h1>
      <div className="toggle" role="tablist">
        {(['OPEN', 'DECIDED'] as const).map((k) => (
          <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
            {caseStatusLabels[`CASE_STATUS_${k}`]}
          </button>
        ))}
      </div>
      {error ? (
        <p className="error">{error}</p>
      ) : cases === null ? (
        <p className="muted">იტვირთება…</p>
      ) : cases.length === 0 ? (
        <p className="muted">საქმე არ არის.</p>
      ) : (
        <table>
          <thead><tr><th>გახსნა</th><th>სახე</th><th>ბრალდებული</th><th>საჩივრები</th><th>გადაწყვეტილება</th></tr></thead>
          <tbody>
            {cases.map((c) => (
              <tr key={c.case_id}>
                <td><Link to={`/admin/fairplay/case/${c.case_id}`}>{when(c.opened_at)}</Link></td>
                <td>{caseKindLabels[c.kind] ?? c.kind}</td>
                <td>{handles.get(c.accused_id) ?? <span className="muted">…</span>}</td>
                <td>{c.report_count ?? 0}</td>
                <td>{c.decision ? findingLabels[c.decision.finding] ?? c.decision.finding : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <RemoveLive />
      <Incidents />
    </div>
  )
}

function RemoveLive() {
  const gw = useGateway()
  const [tournament, setTournament] = useState('')
  const [player, setPlayer] = useState('')
  const [rationale, setRationale] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const bad = textError(rationale, 'დასაბუთება')
    if (bad) return setNote(bad)
    if (!confirm('მოთამაშე მოიხსნება მიმდინარე ტურნირიდან, მისი სვლები დაიბლოკება და ტურნირებზე რეგისტრაცია 2 თვით აეკრძალება. გავაგრძელო?')) return
    setBusy(true)
    setNote('')
    const r = await command(gw, { type: 'fairplay.remove-live', tournament_id: tournament.trim(), player_id: player.trim(), rationale: rationale.trim() })
    setBusy(false)
    if (!r) return setNote(lostText)
    const c = errorCode(r)
    const cs = (r.payload as { case?: Case } | undefined)?.case
    if (c) return setNote(failure(c))
    setNote('მოხსნის გადაწყვეტილება ჩაიწერა; ტურნირი მას უმალ შეასრულებს.')
    if (cs) setTournament('')
  }

  return (
    <form className="card" onSubmit={(e) => void submit(e)}>
      <h2>მოხსნა ტურნირის დროს</h2>
      <small>როცა თამაშის დროს თაღლითობა აშკარაა: მოთამაშე ტურნირიდან მაშინვე მოიხსნება და მეტოქეს მოგება ეთვლება.</small>
      <div className="row">
        <label>ტურნირის ID<input required value={tournament} onChange={(e) => setTournament(e.target.value)} /></label>
        <label>მოთამაშის ID<input required value={player} onChange={(e) => setPlayer(e.target.value)} /></label>
      </div>
      <label>დასაბუთება (მხოლოდ ადმინისტრაციისთვის)<textarea required maxLength={MaxText} rows={3} value={rationale} onChange={(e) => setRationale(e.target.value)} /></label>
      <button className="danger" disabled={busy || !tournament.trim() || !player.trim()}>{busy ? 'იგზავნება…' : 'მოხსნა'}</button>
      {note && <p className="muted">{note}</p>}
    </form>
  )
}

/** Incidents pauses or resumes every tournament game and aborts Friendly games. */
function Incidents() {
  const gw = useGateway()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [controlled, setControlled] = useState<ControlledGame[] | null>(null)
  const [incident, setIncident] = useState<{ dry: boolean; games: IncidentGame[] } | null>(null)

  const reasonError = () => {
    const n = [...reason.trim()].length
    return n === 0 ? 'მიზეზი სავალდებულოა.' : n > 500 ? 'მიზეზი 500 სიმბოლოზე გრძელია.' : ''
  }

  const control = async (action: 'PAUSE' | 'RESUME') => {
    const bad = reasonError()
    if (bad) return setNote(bad)
    const ask = action === 'PAUSE'
      ? 'ყველა ტურნირის ყველა მიმდინარე პარტია შეჩერდება (საათები გაჩერდება). გავაგრძელო?'
      : 'ყველა შეჩერებული ტურნირის პარტია გაგრძელდება იმავე დროით. გავაგრძელო?'
    if (!confirm(ask)) return
    setBusy(true)
    setNote('')
    const r = await command(gw, { type: 'game.control-tournament', action, reason: reason.trim() })
    setBusy(false)
    if (!r) return setNote(lostText)
    const c = errorCode(r)
    if (c) return setNote(c === 'ERROR_CODE_FORBIDDEN' ? 'ამის უფლება არ გაქვს.' : `შეცდომა: ${c}`)
    setControlled((r.payload as { games?: ControlledGame[] } | undefined)?.games ?? [])
    setNote(action === 'PAUSE' ? 'ტურნირის პარტიები შეჩერდა. ტურნირები ავტომატურად შეჩერდება; გაგრძელება — ტურნირის გვერდიდან ან აქედან.' : 'ტურნირის პარტიები გაგრძელდა.')
  }

  const declare = async (dry: boolean) => {
    const bad = reasonError()
    if (bad) return setNote(bad)
    if (!dry && !confirm('ყველა დაუსრულებელი ამხანაგური პარტია გაუქმდება შედეგისა და რეიტინგის გარეშე. გავაგრძელო?')) return
    setBusy(true)
    setNote('')
    const r = await command(gw, { type: 'game.declare-incident', reason: reason.trim(), dry_run: dry })
    setBusy(false)
    if (!r) return setNote(lostText)
    const c = errorCode(r)
    if (c) return setNote(`შეცდომა: ${c}`)
    setIncident({ dry, games: (r.payload as Msg & { games?: IncidentGame[] } | undefined)?.games ?? [] })
  }

  const counts = summary(controlled ?? [])
  const friendly = (incident?.games ?? []).filter((g) => g.origin_type !== 'ORIGIN_TYPE_TOURNAMENT')
  return (
    <section className="card incident">
      <h2>პლატფორმის ხარვეზი</h2>
      <small>ტურნირის პარტია ჩერდება და გრძელდება იმავე პოზიციით და დროით; ამხანაგური პარტია უქმდება (თამაშის წესები §13).</small>
      <label>მიზეზი (ჩაიწერება აუდიტში)<input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <div className="row">
        <button className="danger" disabled={busy} onClick={() => void control('PAUSE')}>ტურნირის პარტიების შეჩერება</button>
        <button disabled={busy} onClick={() => void control('RESUME')}>ტურნირის პარტიების გაგრძელება</button>
      </div>
      <div className="row">
        <button className="secondary" disabled={busy} onClick={() => void declare(true)}>ამხანაგური პარტიები: ჯერ ნახვა</button>
        <button className="danger" disabled={busy || !incident?.dry} onClick={() => void declare(false)}>ამხანაგური პარტიების გაუქმება</button>
      </div>
      {note && <p className="muted">{note}</p>}
      {controlled && (
        <p className="muted small">
          შეიცვალა {controlled.length} პარტია
          {Object.entries(counts).map(([k, n]) => ` · ${gameStatusLabels[k] ?? k}: ${n}`)}
        </p>
      )}
      {incident && (
        <p className="muted small">
          {incident.dry ? 'გაუქმდება' : 'გაუქმდა'} {friendly.filter((g) => g.action !== 'INCIDENT_ACTION_LISTED').length} ამხანაგური პარტია
          {incident.games.length - friendly.length > 0 && ` · ტურნირის პარტია: ${incident.games.length - friendly.length} (${incidentActionLabels.INCIDENT_ACTION_LISTED})`}
        </p>
      )}
    </section>
  )
}

export function AdminCase() {
  const { id = '' } = useParams()
  const gw = useGateway()
  const [detail, setDetail] = useState<CaseDetail | null>(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  const read = useCallback(async () => {
    const r = await gw.request({ type: 'fairplay.case', case_id: id }).catch(() => null)
    if (!r) return
    const c = errorCode(r)
    if (c) return setError(failure(c))
    setDetail(r.payload as CaseDetail)
  }, [gw, id])

  useEffect(() => {
    void read()
    return gw.on('ready', () => void read())
  }, [gw, read])

  const c = detail?.case
  const ids = [
    c?.accused_id ?? '',
    ...(detail?.reports ?? []).map((r) => r.reporter_id),
    ...(detail?.decisions ?? []).map((d) => d.decided_by ?? ''),
    ...(detail?.audit ?? []).map((a) => a.actor),
  ]
  const handles = useHandles(gw, ids)
  const who = (pid?: string) => (pid ? handles.get(pid) ?? pid.slice(0, 8) : '—')

  // after runs a mutation's reply: a message, and the fresh case.
  const after = (r: Msg | null, ok: string) => {
    if (!r) setNote(lostText)
    else if (errorCode(r)) setNote(failure(errorCode(r)))
    else setNote(ok)
    void read()
  }

  if (error) return <p className="error">{error}</p>
  if (!c) return <p className="muted">იტვირთება…</p>
  return (
    <div className="admin case">
      <p className="muted small"><Link to="/admin/fairplay">← საქმეები</Link></p>
      <h1>{caseKindLabels[c.kind] ?? c.kind}</h1>
      <div className="stats">
        <div className="stat"><span className="label">ბრალდებული</span><span className="value small-value">{handles.get(c.accused_id) ? <Link to={`/player/${handles.get(c.accused_id)}`}>{handles.get(c.accused_id)}</Link> : c.accused_id}</span></div>
        <div className="stat"><span className="label">სტატუსი</span><span className="value small-value">{caseStatusLabels[c.status] ?? c.status}</span><span className="muted small">ვერსია {c.version}</span></div>
        <div className="stat"><span className="label">გაიხსნა</span><span className="value small-value">{when(c.opened_at)}</span></div>
        <div className="stat">
          <span className="label">სად</span>
          <span className="value small-value">
            {c.tournament_id ? <Link to={`/tournament/${c.tournament_id}`}>ტურნირი</Link> : c.game_id ? <Link to={`/game/${c.game_id}`}>პარტია</Link> : '—'}
          </span>
        </div>
      </div>
      {note && <p className="notice">{note}</p>}

      <h2>საჩივრები ({(detail.reports ?? []).length})</h2>
      <p className="muted small">საჩივრის ტექსტი და მომჩივნის ვინაობა მხოლოდ ადმინისტრაციისთვისაა.</p>
      {(detail.reports ?? []).length === 0 ? <p className="muted">საჩივარი არ არის.</p> : (
        <ul className="items">
          {detail.reports!.map((r) => (
            <li key={r.report_id}>
              <div>
                <p><b>{categoryLabels[r.category] ?? r.category}</b> · {who(r.reporter_id)} · <span className="muted small">{when(r.submitted_at)}</span>
                  {r.game_id && <> · <Link to={`/game/${r.game_id}`}>პარტია</Link></>}</p>
                <p className="pre">{r.description}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {c.status === 'CASE_STATUS_OPEN' ? (
        <DecisionForm title="გადაწყვეტილება" type="fairplay.decide" c={c} after={after} />
      ) : (
        <DecisionForm title="გადაწყვეტილების ახალი რედაქცია" type="fairplay.revise-decision" c={c} after={after} revise />
      )}

      <h2>გადაწყვეტილებები</h2>
      {(detail.decisions ?? (c.decision ? [c.decision] : [])).length === 0 ? <p className="muted">ჯერ არ არის.</p> : (
        <ol className="items">
          {(detail.decisions ?? [c.decision!]).map((d) => (
            <li key={d.decision_id}>
              <div>
                <p><b>{findingLabels[d.finding] ?? d.finding}</b> · რედაქცია {d.revision ?? 1} · {who(d.decided_by)} · <span className="muted small">{when(d.decided_at)}</span></p>
                {d.rationale && <p className="pre">{d.rationale}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}

      <h2>სანქციები</h2>
      {(detail.sanctions ?? []).length === 0 ? <p className="muted">სანქცია არ არის.</p> : (
        <ul className="items">
          {detail.sanctions!.map((s) => <SanctionRow key={s.sanction_id} s={s} after={after} />)}
        </ul>
      )}

      {(detail.actions ?? []).length > 0 && (
        <>
          <h2>მოთხოვნები სხვა სერვისებისადმი</h2>
          <table>
            <thead><tr><th>სახე</th><th>სტატუსი</th><th>მცდელობა</th><th>განახლდა</th></tr></thead>
            <tbody>
              {detail.actions!.map((a) => (
                <tr key={a.action_id}>
                  <td>{a.kind === 'TOURNAMENT_DISQUALIFY' ? 'ტურნირიდან დისკვალიფიკაცია' : a.kind}</td>
                  <td>{actionStatusLabels[a.status] ?? a.status}{a.result_code ? ` (${a.result_code})` : ''}</td>
                  <td>{a.attempts ?? 0}</td>
                  <td className="muted">{when(a.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h2>აუდიტი</h2>
      {(detail.audit ?? []).length === 0 ? <p className="muted">ჩანაწერი არ არის.</p> : (
        <table>
          <thead><tr><th>დრო</th><th>ვინ</th><th>მოქმედება</th><th>დეტალები</th></tr></thead>
          <tbody>
            {detail.audit!.map((a, i) => (
              <tr key={i}>
                <td className="muted">{when(a.occurred_at)}</td>
                <td>{who(a.actor)}</td>
                <td>{auditLabels[a.action] ?? a.action}</td>
                <td className="muted small">{Object.entries(a.detail ?? {}).filter(([k]) => !k.endsWith('_id') || k === 'finding').map(([k, v]) => `${k}: ${v}`).join(' · ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function DecisionForm({ title, type, c, after, revise }: {
  title: string
  type: 'fairplay.decide' | 'fairplay.revise-decision'
  c: Case
  after: (r: Msg | null, ok: string) => void
  revise?: boolean
}) {
  const gw = useGateway()
  const [finding, setFinding] = useState('')
  const [rationale, setRationale] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const options = revise ? findings.filter((f) => f.key !== 'VIOLATION_CONFIRMED') : findings

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const bad = textError(rationale, 'დასაბუთება')
    if (bad) return setError(bad)
    if (!finding) return setError('აირჩიე დასკვნა.')
    const warn = finding === 'VIOLATION_CONFIRMED'
      ? 'დარღვევის დადასტურება: ტურნირის საქმეში მოთამაშე დისკვალიფიცირდება (პრიზი და ქულები არა), ტურნირებზე რეგისტრაცია 2 თვით აეკრძალება. გადაწყვეტილება საბოლოოა. გავაგრძელო?'
      : revise
        ? 'ახალი რედაქცია ჩაანაცვლებს წინას; დადასტურებული დარღვევის შეცვლისას საქმის მოქმედი სანქციები მოიხსნება (ტურნირის ქულები ცალკე აღდგება). გავაგრძელო?'
        : 'გადაწყვეტილება საბოლოოა. გავაგრძელო?'
    if (!confirm(warn)) return
    setBusy(true)
    setError('')
    const r = await command(gw, { type, case_id: c.case_id, expected_version: c.version, finding, rationale: rationale.trim() })
    setBusy(false)
    if (r && !errorCode(r)) {
      setRationale('')
      setFinding('')
    }
    after(r, revise ? 'ახალი რედაქცია ჩაიწერა.' : 'გადაწყვეტილება ჩაიწერა.')
  }

  return (
    <form className="card" onSubmit={(e) => void submit(e)}>
      <h2>{title}</h2>
      {revise && <small>შეცდომის გასწორება: დადასტურებულ დარღვევაზე შეცვლა არ შეიძლება — ამისთვის ახალი საქმეა საჭირო.</small>}
      <div className="toggle">
        {options.map((f) => (
          <button type="button" key={f.key} className={finding === f.key ? 'on' : ''} onClick={() => setFinding(f.key)}>{f.label}</button>
        ))}
      </div>
      <label>დასაბუთება (მხოლოდ ადმინისტრაციისთვის)<textarea required maxLength={MaxText} rows={4} value={rationale} onChange={(e) => setRationale(e.target.value)} /></label>
      <button disabled={busy || !finding || !rationale.trim()}>{busy ? 'იგზავნება…' : 'ჩაწერა'}</button>
      {error && <p className="error">{error}</p>}
    </form>
  )
}

function SanctionRow({ s, after }: { s: Sanction; after: (r: Msg | null, ok: string) => void }) {
  const gw = useGateway()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const can = sanctionActions(s)

  const change = async (type: 'fairplay.revoke-sanction' | 'fairplay.restore-sanction') => {
    const bad = textError(reason, 'მიზეზი')
    if (bad) return setError(bad)
    setBusy(true)
    setError('')
    const r = await command(gw, { type, sanction_id: s.sanction_id, expected_version: s.revision, reason: reason.trim() })
    setBusy(false)
    if (r && !errorCode(r)) setReason('')
    after(r, type === 'fairplay.revoke-sanction' ? 'სანქცია მოიხსნა.' : 'სანქცია აღდგა.')
  }

  return (
    <li>
      <div>
        <p>
          <b>{scopeLabels[s.scope] ?? s.scope}</b> · <span className="tag">{sanctionStatusLabels[s.status] ?? s.status}</span>
          {' '}· {when(s.starts_at)} — {when(s.ends_at)} · <span className="muted small">რევიზია {s.revision}</span>
        </p>
        {(can.revoke || can.restore) && (
          <div className="row">
            <input placeholder="მიზეზი (აუდიტისთვის)" maxLength={MaxText} value={reason} onChange={(e) => setReason(e.target.value)} />
            {can.revoke && <button className="secondary" disabled={busy} onClick={() => void change('fairplay.revoke-sanction')}>მოხსნა</button>}
            {can.restore && <button className="secondary" disabled={busy} onClick={() => void change('fairplay.restore-sanction')}>აღდგენა</button>}
          </div>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </li>
  )
}
