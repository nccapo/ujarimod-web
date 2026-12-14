import { useCallback, useEffect, useId, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { command, errorCode, type Msg } from '../lib/gateway'
import { isDeletedId, useHandles, whoOf } from '../lib/players'
import { DELETED_LABEL } from '../lib/deleted'
import { PlayerName } from '../components/PlayerName'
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
  MaxText,
  sanctionActions,
  sanctionStatusLabels,
  scopeLabels,
  textError,
  type Case,
  type CaseDetail,
  type Sanction,
} from '../lib/fairplay'
import { useCounts } from './AdminLayout'
import { isParty } from './model'
import { Confirm, Empty, Field, Notice, PageHead, SkeletonRows, Tabs, TextArea, useOnline, when } from './ui'

// Fair Play review (bible: moderation-fair-play.md, admin-design-brief.md §5):
// one admin decides finally, without appeal; an admin who is party to a case
// is recused. The server decides every rule; the page explains them.

const lostText = 'კავშირი შეწყდა — განაახლე გვერდი და შეამოწმე, შესრულდა თუ არა.'

const findingTone: Record<string, string> = {
  FINDING_VIOLATION_CONFIRMED: 'ua-badge--danger',
  FINDING_NO_VIOLATION_FOUND: 'ua-badge--success',
  FINDING_INSUFFICIENT_EVIDENCE: 'ua-badge--neutral',
}

function Finding({ f }: { f?: string }) {
  if (!f) return <span className="ua-muted">—</span>
  return <span className={`ua-badge ${findingTone[f] ?? 'ua-badge--neutral'}`}>{findingLabels[f] ?? f}</span>
}

export function FairPlayCases() {
  const gw = useGateway()
  const [filter, setFilter] = useState<'OPEN' | 'DECIDED'>('OPEN')
  const [cases, setCases] = useState<Case[] | null>(null)
  const [error, setError] = useState('')
  const [remove, setRemove] = useState(false)
  const [done, setDone] = useState('')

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
    <>
      <PageHead crumbs={['Fair Play']} title="Fair Play — საქმეები"
        lead="საჩივრები ტურნირის დასრულებიდან 24 საათში შემოდის. გადაწყვეტილება საბოლოოა, გასაჩივრების გარეშე."
        action={<button type="button" className="ua-btn ua-btn--danger" onClick={() => setRemove(true)}>მოხსნა ტურნირის დროს</button>} />
      {done && <Notice tone="success" title={done} />}
      <Tabs label="საქმის სტატუსი" value={filter} onChange={setFilter}
        tabs={[{ key: 'OPEN', label: caseStatusLabels.CASE_STATUS_OPEN }, { key: 'DECIDED', label: caseStatusLabels.CASE_STATUS_DECIDED }]} />
      {error ? <Notice tone="danger" title={error} /> : cases?.length === 0 ? (
        <Empty title={filter === 'OPEN' ? 'ღია საქმე არ არის' : 'გადაწყვეტილი საქმე არ არის'} />
      ) : (
        <div className="ua-scroll">
          <table className="ua-table" style={{ minWidth: 760 }}>
            <thead>
              <tr><th scope="col">გაიხსნა</th><th scope="col">სახე</th><th scope="col">ბრალდებული</th><th scope="col">საჩივრები</th><th scope="col">გადაწყვეტილება</th></tr>
            </thead>
            <tbody>
              {cases === null ? <SkeletonRows cols={5} /> : cases.map((c) => (
                <tr key={c.case_id}>
                  <td className="ua-num"><Link to={`/admin/fairplay/case/${c.case_id}`}>{when(c.opened_at)}</Link></td>
                  <td>{caseKindLabels[c.kind] ?? c.kind}</td>
                  <td>{handles && <PlayerName p={whoOf(c.accused_id)} fallback="…" />}</td>
                  <td className="ua-num">{c.report_count ?? 0}</td>
                  <td><Finding f={c.decision?.finding} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {remove && <RemoveLive onClose={() => setRemove(false)} onDone={(m) => { setRemove(false); setDone(m); void read() }} />}
    </>
  )
}

/** RemoveLive removes a player from a running tournament when cheating is evident during play. */
function RemoveLive({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => void }) {
  const gw = useGateway()
  const tid = useId()
  const pid = useId()
  const [tournament, setTournament] = useState('')
  const [player, setPlayer] = useState('')
  const [rationale, setRationale] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    const bad = textError(rationale, 'დასაბუთება')
    if (bad) return setError(bad)
    setBusy(true)
    setError('')
    const r = await command(gw, { type: 'fairplay.remove-live', tournament_id: tournament.trim(), player_id: player.trim(), rationale: rationale.trim() })
    setBusy(false)
    if (!r) return setError(lostText)
    const c = errorCode(r)
    if (c) return setError(failure(c))
    onDone('მოხსნის გადაწყვეტილება ჩაიწერა; ტურნირი მას მალე შეასრულებს.')
  }

  return (
    <Confirm title="მოხსნა ტურნირის დროს" confirmLabel="მოთამაშის მოხსნა" busy={busy} error={error}
      canConfirm={!!tournament.trim() && !!player.trim() && !!rationale.trim()} onConfirm={() => void submit()} onClose={onClose}>
      <p className="ua-muted ua-small">როცა თაღლითობა თამაშის დროს აშკარაა: მოთამაშე ტურნირიდან მაშინვე მოიხსნება, სვლები დაებლოკება, მეტოქეს მოგება ეთვლება და ტურნირებზე რეგისტრაცია 2 თვით აეკრძალება.</p>
      <div className="ua-grid-2">
        <Field label="ტურნირის ID" id={tid} required><input id={tid} className="ua-input ua-mono" value={tournament} onChange={(e) => setTournament(e.target.value)} /></Field>
        <Field label="მოთამაშის ID" id={pid} required><input id={pid} className="ua-input ua-mono" value={player} onChange={(e) => setPlayer(e.target.value)} /></Field>
      </div>
      <TextArea label="დასაბუთება" value={rationale} onChange={setRationale} max={MaxText} required hint="მხოლოდ ადმინისტრაციისთვის" />
    </Confirm>
  )
}

export function FairPlayCase() {
  const { id = '' } = useParams()
  const gw = useGateway()
  const { me } = useSession()
  const { refresh } = useCounts()
  const [detail, setDetail] = useState<CaseDetail | null>(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null)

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
  const handles = useHandles(gw, [
    c?.accused_id ?? '',
    ...(detail?.reports ?? []).map((r) => r.reporter_id),
    ...(detail?.decisions ?? []).map((d) => d.decided_by ?? ''),
    ...(detail?.audit ?? []).map((a) => a.actor),
  ])
  const who = (pid?: string) => (pid ? (isDeletedId(pid) ? DELETED_LABEL : handles.get(pid) ?? pid.slice(0, 8)) : '—')

  // after shows a mutation's outcome and reads the fresh case; a version
  // conflict means another admin changed it meanwhile.
  const after = (r: Msg | null, ok: string) => {
    const code = r ? errorCode(r) : ''
    if (!r) setNote({ tone: 'warning', text: lostText })
    else if (code === 'ERROR_CODE_VERSION_CONFLICT') setNote({ tone: 'warning', text: failure(code) })
    else if (code) setNote({ tone: 'danger', text: failure(code) })
    else setNote({ tone: 'success', text: ok })
    void read()
    refresh()
  }

  const crumbs = [<Link key="fp" to="/admin/fairplay">Fair Play</Link>, 'საქმე']
  if (error) return <><PageHead crumbs={crumbs} title="საქმე" /><Notice tone="danger" title={error} /></>
  if (!c || !detail) return <><PageHead crumbs={crumbs} title="საქმე" /><p className="ua-muted">იტვირთება…</p></>

  const open = c.status === 'CASE_STATUS_OPEN'
  const recused = isParty(me?.account_id, c, detail.reports)
  const accused = handles.get(c.accused_id)
  const decisions = detail.decisions ?? (c.decision ? [c.decision] : [])
  return (
    <>
      <PageHead crumbs={crumbs} title={caseKindLabels[c.kind] ?? c.kind}
        badges={<span className={`ua-badge ${open ? 'ua-badge--info ua-badge--hollow' : 'ua-badge--neutral'}`}>{caseStatusLabels[c.status] ?? c.status}</span>} />

      <div className="ua-facts">
        <div><span>ბრალდებული</span><strong>{isDeletedId(c.accused_id) ? <span className="deleted-player">{DELETED_LABEL}</span> : accused ? <Link to={`/player/${accused}`}>{accused}</Link> : <span className="ua-mono">{c.accused_id}</span>}</strong> <Link className="ua-small" to={`/admin/users/${c.accused_id}`}>მომხმარებლის ბარათი</Link></div>
        <div><span>გაიხსნა</span><strong className="ua-num">{when(c.opened_at)}</strong></div>
        <div><span>სად</span><strong>{c.tournament_id ? <Link to={`/tournament/${c.tournament_id}`}>ტურნირი</Link> : c.game_id ? <Link to={`/game/${c.game_id}`}>პარტია</Link> : '—'}</strong></div>
        <div><span>ვერსია</span><strong className="ua-num">{c.version}</strong></div>
      </div>

      {note && <Notice tone={note.tone} title={note.text} />}

      <div className="ua-split ua-split--wide">
        <div className="ua-stack-32">
          <section className="ua-section">
            <div className="ua-section-head">
              <h2>საჩივრები <span className="ua-count">{(detail.reports ?? []).length}</span></h2>
              <span>ტექსტი და მომჩივნის ვინაობა მხოლოდ ადმინისტრაციისთვისაა</span>
            </div>
            {(detail.reports ?? []).length === 0 ? <Empty title="საჩივარი არ არის" /> : (
              <ul className="ua-list">
                {detail.reports!.map((r) => (
                  <li key={r.report_id}>
                    <div className="ua-list__meta">
                      <span className="ua-badge ua-badge--plain">{categoryLabels[r.category] ?? r.category}</span>
                      <span>{who(r.reporter_id)}</span>
                      <span className="ua-num">{when(r.submitted_at)}</span>
                      {r.game_id && <Link to={`/game/${r.game_id}`}>პარტია</Link>}
                    </div>
                    {r.description && <p className="ua-pre">{r.description}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="ua-section">
            <h2>გადაწყვეტილებები</h2>
            {decisions.length === 0 ? <Empty title="ჯერ არ არის" /> : (
              <ol className="ua-list">
                {decisions.map((d) => (
                  <li key={d.decision_id}>
                    <div className="ua-list__meta">
                      <Finding f={d.finding} />
                      <span>რედაქცია {d.revision ?? 1}</span>
                      <span>{who(d.decided_by)}</span>
                      <span className="ua-num">{when(d.decided_at)}</span>
                    </div>
                    {d.rationale && <p className="ua-pre">{d.rationale}</p>}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {(detail.actions ?? []).length > 0 && (
            <section className="ua-section">
              <h2>მოთხოვნები სხვა სერვისებისადმი</h2>
              <div className="ua-scroll">
                <table className="ua-table">
                  <thead><tr><th scope="col">სახე</th><th scope="col">სტატუსი</th><th scope="col">მცდელობა</th><th scope="col">განახლდა</th></tr></thead>
                  <tbody>
                    {detail.actions!.map((a) => (
                      <tr key={a.action_id}>
                        <td>{a.kind === 'TOURNAMENT_DISQUALIFY' ? 'ტურნირიდან დისკვალიფიკაცია' : a.kind}</td>
                        <td>{actionStatusLabels[a.status] ?? a.status}{a.result_code ? <span className="ua-mono ua-muted"> {a.result_code}</span> : null}</td>
                        <td className="ua-num">{a.attempts ?? 0}</td>
                        <td className="ua-num">{when(a.updated_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="ua-section">
            <h2>აუდიტი</h2>
            {(detail.audit ?? []).length === 0 ? <Empty title="ჩანაწერი არ არის" /> : (
              <div className="ua-scroll">
                <table className="ua-table">
                  <thead><tr><th scope="col">დრო</th><th scope="col">ვინ</th><th scope="col">ქმედება</th><th scope="col">დეტალები</th></tr></thead>
                  <tbody>
                    {detail.audit!.map((a, i) => (
                      <tr key={i}>
                        <td className="ua-num">{when(a.occurred_at)}</td>
                        <td>{who(a.actor)}</td>
                        <td>{auditLabels[a.action] ?? a.action}</td>
                        <td className="ua-muted ua-small">{Object.entries(a.detail ?? {}).filter(([k]) => !k.endsWith('_id') || k === 'finding').map(([k, v]) => `${k}: ${v}`).join(' · ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className="ua-stack-24">
          {recused && (
            <Notice tone="info" title="ამ საქმეში მონაწილე ხარ">გადაწყვეტილებას და სანქციის ცვლილებას სხვა ადმინისტრატორი მიიღებს.</Notice>
          )}
          <DecisionPanel c={c} revise={!open} locked={recused} after={after} />
          <section className="ua-panel" aria-label="სანქციები">
            <h2>სანქციები</h2>
            {(detail.sanctions ?? []).length === 0 ? <p className="ua-muted ua-small">სანქცია არ არის.</p> : (
              <ul className="ua-list">
                {detail.sanctions!.map((s) => <SanctionRow key={s.sanction_id} s={s} locked={recused} after={after} subject={accused ?? c.accused_id} />)}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  )
}

function DecisionPanel({ c, revise, locked, after }: { c: Case; revise: boolean; locked: boolean; after: (r: Msg | null, ok: string) => void }) {
  const gw = useGateway()
  const online = useOnline()
  const [finding, setFinding] = useState('')
  const [rationale, setRationale] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const options = revise ? findings.filter((f) => f.key !== 'VIOLATION_CONFIRMED') : findings
  const type = revise ? 'fairplay.revise-decision' : 'fairplay.decide'

  const ask = () => {
    const bad = textError(rationale, 'დასაბუთება')
    if (bad) return setError(bad)
    if (!finding) return setError('აირჩიე დასკვნა.')
    setError('')
    setConfirm(true)
  }
  const submit = async () => {
    setBusy(true)
    const r = await command(gw, { type, case_id: c.case_id, expected_version: c.version, finding, rationale: rationale.trim() })
    setBusy(false)
    setConfirm(false)
    if (r && !errorCode(r)) {
      setRationale('')
      setFinding('')
    }
    after(r, revise ? 'ახალი რედაქცია ჩაიწერა.' : 'გადაწყვეტილება ჩაიწერა.')
  }

  const warn = finding === 'VIOLATION_CONFIRMED'
    ? 'ტურნირის საქმეში მოთამაშე დისკვალიფიცირდება (პრიზი და ქულები არა) და ტურნირებზე რეგისტრაცია 2 თვით აეკრძალება. გადაწყვეტილება საბოლოოა, გასაჩივრება არ არსებობს.'
    : revise
      ? 'ახალი რედაქცია ჩაანაცვლებს წინას. დადასტურებული დარღვევის შეცვლისას საქმის მოქმედი სანქციები მოიხსნება; ტურნირის ქულები ცალკე აღდგება.'
      : 'გადაწყვეტილება საბოლოოა, გასაჩივრება არ არსებობს.'

  return (
    <section className="ua-panel" aria-label="გადაწყვეტილება">
      <h2>{revise ? 'გადაწყვეტილების ახალი რედაქცია' : 'გადაწყვეტილება'}</h2>
      {revise && <p className="ua-hint">შეცდომის გასწორება. დადასტურებულ დარღვევაზე შეცვლა არ შეიძლება — ამისთვის ახალი საქმეა საჭირო.</p>}
      <fieldset className="ua-choices" disabled={locked}>
        <legend className="ua-label">დასკვნა</legend>
        {options.map((f) => (
          <label key={f.key} className={`ua-choice${finding === f.key ? ' is-active' : ''}`}>
            <input type="radio" name="finding" value={f.key} checked={finding === f.key} onChange={() => setFinding(f.key)} />
            <span>{f.label}</span>
          </label>
        ))}
      </fieldset>
      <TextArea label="დასაბუთება" value={rationale} onChange={setRationale} max={MaxText} required hint="მხოლოდ ადმინისტრაციისთვის" />
      {error && <Notice tone="danger" title={error} />}
      <button type="button" className={`ua-btn ${finding === 'VIOLATION_CONFIRMED' ? 'ua-btn--danger' : 'ua-btn--primary'}`}
        disabled={locked || !online || !finding || !rationale.trim()} onClick={ask}>
        {revise ? 'რედაქციის ჩაწერა' : 'გადაწყვეტილების ჩაწერა'}
      </button>
      {confirm && (
        <Confirm title={findingLabels[`FINDING_${finding}`] ?? finding} confirmLabel={revise ? 'რედაქციის ჩაწერა' : 'გადაწყვეტილების ჩაწერა'}
          tone={finding === 'VIOLATION_CONFIRMED' ? 'danger' : 'primary'} busy={busy} onConfirm={() => void submit()} onClose={() => setConfirm(false)}>
          <p className="ua-small">{warn}</p>
        </Confirm>
      )}
    </section>
  )
}

function SanctionRow({ s, locked, after, subject }: { s: Sanction; locked: boolean; after: (r: Msg | null, ok: string) => void; subject: string }) {
  const gw = useGateway()
  const [open, setOpen] = useState<'' | 'fairplay.revoke-sanction' | 'fairplay.restore-sanction'>('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const can = sanctionActions(s)
  const active = s.status === 'SANCTION_STATUS_ACTIVE'

  const change = async () => {
    if (!open) return
    setBusy(true)
    const r = await command(gw, { type: open, sanction_id: s.sanction_id, expected_version: s.revision, reason: reason.trim() })
    setBusy(false)
    setOpen('')
    if (r && !errorCode(r)) setReason('')
    after(r, open === 'fairplay.revoke-sanction' ? 'სანქცია მოიხსნა.' : 'სანქცია აღდგა.')
  }

  return (
    <li>
      <div className="ua-list__meta">
        <span className={`ua-badge ${active ? 'ua-badge--danger' : 'ua-badge--neutral ua-badge--hollow'}`}>{sanctionStatusLabels[s.status] ?? s.status}</span>
        <span className="ua-muted">რევიზია {s.revision}</span>
      </div>
      <p><strong>{scopeLabels[s.scope] ?? s.scope}</strong></p>
      <p className="ua-muted ua-small ua-num">{when(s.starts_at)} — {when(s.ends_at)}</p>
      {(can.revoke || can.restore) && (
        <div className="ua-actions">
          {can.revoke && <button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" disabled={locked} onClick={() => setOpen('fairplay.revoke-sanction')}>მოხსნა</button>}
          {can.restore && <button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" disabled={locked} onClick={() => setOpen('fairplay.restore-sanction')}>აღდგენა</button>}
        </div>
      )}
      {open && (
        <Confirm title={open === 'fairplay.revoke-sanction' ? 'სანქციის მოხსნა' : 'სანქციის აღდგენა'} subject={`${subject} · ${scopeLabels[s.scope] ?? s.scope}`}
          confirmLabel={open === 'fairplay.revoke-sanction' ? 'სანქციის მოხსნა' : 'სანქციის აღდგენა'}
          tone={open === 'fairplay.restore-sanction' ? 'danger' : 'primary'} busy={busy}
          canConfirm={!textError(reason)} onConfirm={() => void change()} onClose={() => setOpen('')}>
          <TextArea label="მიზეზი" value={reason} onChange={setReason} max={MaxText} required hint="ჩაიწერება აუდიტში" rows={3} />
        </Confirm>
      )}
    </li>
  )
}
