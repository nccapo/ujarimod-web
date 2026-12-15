import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { poolLabel, pools } from '../lib/chess'
import { command, errorCode, type Msg } from '../lib/gateway'
import { gameStatusLabels, incidentActionLabels, summary, type ControlledGame, type IncidentGame } from '../lib/incident'
import { categories } from '../lib/labels'
import { useGateway } from '../lib/session'
import { statusLabels, tabs, type Tournament } from '../lib/tournament'
import { failure } from '../pages/Tournaments'
import { useCounts } from './AdminLayout'
import { tournamentActions } from './model'
import { Confirm, Empty, Field, Notice, PageHead, SkeletonRows, Tabs, TextArea, useOnline, when } from './ui'

// Incidents (game-service.md, OPEN-G01) and tournaments (tournament.md,
// OPEN-T06) in the panel (bible: admin-design-brief.md §5).

const lostText = 'კავშირი შეწყდა — განაახლე გვერდი და შეამოწმე, შესრულდა თუ არა.'
const MaxReason = 500

type Pending =
  | { kind: 'control'; action: 'PAUSE' | 'RESUME' }
  | { kind: 'abort' }

export function AdminIncidents() {
  const gw = useGateway()
  const online = useOnline()
  const { refresh } = useCounts()
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null)
  const [controlled, setControlled] = useState<ControlledGame[] | null>(null)
  const [incident, setIncident] = useState<{ dry: boolean; games: IncidentGame[] } | null>(null)
  const reasonOK = [...reason.trim()].length > 0

  // failed shows a lost or refused command and says whether it failed.
  const failed = (r: Msg | null): boolean => {
    const c = r ? errorCode(r) : ''
    if (!r) setNote({ tone: 'warning', text: lostText })
    else if (c) setNote({ tone: 'danger', text: c === 'ERROR_CODE_FORBIDDEN' ? 'ამის უფლება არ გაქვს.' : `შეცდომა: ${c}` })
    return !r || !!c
  }

  const control = async (action: 'PAUSE' | 'RESUME') => {
    setBusy(true)
    const r = await command(gw, { type: 'game.control-tournament', action, reason: reason.trim() })
    setBusy(false)
    setPending(null)
    if (failed(r)) return
    setControlled((r!.payload as { games?: ControlledGame[] } | undefined)?.games ?? [])
    setNote({ tone: 'success', text: action === 'PAUSE' ? 'ტურნირის პარტიები შეჩერდა; ტურნირები ავტომატურად შეჩერდება.' : 'ტურნირის პარტიები გაგრძელდა.' })
    refresh()
  }

  const declare = async (dry: boolean) => {
    setBusy(true)
    if (dry) setNote(null)
    const r = await command(gw, { type: 'game.declare-incident', reason: reason.trim(), dry_run: dry })
    setBusy(false)
    setPending(null)
    if (failed(r)) return
    setIncident({ dry, games: (r!.payload as { games?: IncidentGame[] } | undefined)?.games ?? [] })
    if (!dry) setNote({ tone: 'success', text: 'ამხანაგური პარტიები გაუქმდა შედეგისა და რეიტინგის გარეშე.' })
  }

  const counts = summary(controlled ?? [])
  const friendly = (incident?.games ?? []).filter((g) => g.origin_type !== 'ORIGIN_TYPE_TOURNAMENT')
  const toAbort = friendly.filter((g) => g.action !== 'INCIDENT_ACTION_LISTED')
  return (
    <>
      <PageHead crumbs={['ინციდენტები']} title="ინციდენტები"
        lead="პლატფორმის ხარვეზისას: ტურნირის პარტია ჩერდება და გრძელდება იმავე პოზიციით და დროით, ამხანაგური პარტია უქმდება (თამაშის წესები §13)." />
      {note && <Notice tone={note.tone} title={note.text} />}
      <section className="ua-panel">
        <TextArea label="ხარვეზის აღწერა" value={reason} onChange={setReason} max={MaxReason} required rows={2}
          hint="ჩაიწერება აუდიტში და ტურნირის შეჩერების ზოლში" />
      </section>
      <div className="ua-grid-2 ua-align-start">
        <section className="ua-panel" aria-labelledby="inc-t">
          <h2 id="inc-t">ტურნირის პარტიები</h2>
          <p className="ua-muted ua-small">ყველა ტურნირის ყველა მიმდინარე პარტიის საათი ჩერდება. გაგრძელებისას პარტიები იმავე დროით განახლდება.</p>
          <div className="ua-actions">
            <button type="button" className="ua-btn ua-btn--danger" disabled={busy || !online || !reasonOK} onClick={() => setPending({ kind: 'control', action: 'PAUSE' })}>ყველას შეჩერება</button>
            <button type="button" className="ua-btn ua-btn--secondary" disabled={busy || !online || !reasonOK} onClick={() => setPending({ kind: 'control', action: 'RESUME' })}>ყველას გაგრძელება</button>
          </div>
          {controlled && (
            <p className="ua-small ua-num">
              შეიცვალა {controlled.length} პარტია{Object.entries(counts).map(([k, n]) => ` · ${gameStatusLabels[k] ?? k}: ${n}`)}
            </p>
          )}
        </section>
        <section className="ua-panel" aria-labelledby="inc-f">
          <h2 id="inc-f">ამხანაგური პარტიები</h2>
          <p className="ua-muted ua-small">ორი ნაბიჯი: ჯერ დაზარალებული პარტიების სია, მერე გაუქმება შედეგისა და რეიტინგის გარეშე (<span className="ua-mono">ABORTED</span>).</p>
          <div className="ua-actions">
            <button type="button" className="ua-btn ua-btn--secondary" disabled={busy || !online || !reasonOK} onClick={() => void declare(true)}>
              {busy && !pending && <span className="ua-spin" aria-hidden="true" />}1. სიის ნახვა
            </button>
            <button type="button" className="ua-btn ua-btn--danger" disabled={busy || !online || !reasonOK || !incident?.dry || toAbort.length === 0} onClick={() => setPending({ kind: 'abort' })}>2. გაუქმება</button>
          </div>
          {incident && (
            incident.games.length === 0 ? <p className="ua-muted ua-small">დაუსრულებელი პარტია არ არის.</p> : (
              <div className="ua-scroll">
                <table className="ua-table">
                  <thead><tr><th scope="col">პარტია</th><th scope="col">სტატუსი</th><th scope="col">{incident.dry ? 'რა მოხდება' : 'შედეგი'}</th></tr></thead>
                  <tbody>
                    {incident.games.map((g) => (
                      <tr key={g.game_id}>
                        <td><Link className="ua-mono" to={`/game/${g.game_id}`}>{g.game_id.slice(0, 8)}</Link>{g.tournament_id && <span className="ua-muted"> · ტურნირი</span>}</td>
                        <td>{gameStatusLabels[g.status_before ?? ''] ?? g.status_before ?? '—'}</td>
                        <td>{incidentActionLabels[g.action ?? ''] ?? g.action ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </section>
      </div>
      {pending?.kind === 'control' && (
        <Confirm title={pending.action === 'PAUSE' ? 'ტურნირის პარტიების შეჩერება' : 'ტურნირის პარტიების გაგრძელება'}
          confirmLabel={pending.action === 'PAUSE' ? 'ყველას შეჩერება' : 'ყველას გაგრძელება'} tone={pending.action === 'PAUSE' ? 'danger' : 'primary'}
          busy={busy} subject="ყველა ტურნირის მიმდინარე პარტია" onConfirm={() => void control(pending.action)} onClose={() => setPending(null)}>
          <p className="ua-small">{pending.action === 'PAUSE'
            ? 'საათები გაჩერდება და პოზიცია შეინახება. ტურნირები ავტომატურად შეჩერდება; გაგრძელება აქედან ან ტურნირის გვერდიდან.'
            : 'ყველა შეჩერებული ტურნირის პარტია გაგრძელდება იმავე დროით.'}</p>
          <p className="ua-muted ua-small">მიზეზი: {reason.trim()}</p>
        </Confirm>
      )}
      {pending?.kind === 'abort' && (
        <Confirm title="ამხანაგური პარტიების გაუქმება" confirmLabel={`${toAbort.length} პარტიის გაუქმება`} busy={busy}
          subject={`${toAbort.length} დაუსრულებელი ამხანაგური პარტია`} onConfirm={() => void declare(false)} onClose={() => setPending(null)}>
          <p className="ua-small">პარტიები გაუქმდება შედეგისა და რეიტინგის გარეშე. ეს ვეღარ შეიცვლება.</p>
          <p className="ua-muted ua-small">მიზეზი: {reason.trim()}</p>
        </Confirm>
      )}
    </>
  )
}

const statusTone: Record<string, string> = {
  TOURNAMENT_STATUS_ON_HOLD: 'ua-badge--warning',
  TOURNAMENT_STATUS_RUNNING: 'ua-badge--success',
  TOURNAMENT_STATUS_CANCELLED: 'ua-badge--neutral ua-badge--hollow',
  TOURNAMENT_STATUS_COMPLETED: 'ua-badge--neutral',
}

type TAction = 'tournament.hold' | 'tournament.resume' | 'tournament.cancel'

export function AdminTournaments() {
  const gw = useGateway()
  const online = useOnline()
  const { refresh } = useCounts()
  const [params, setParams] = useSearchParams()
  const creating = params.has('create')
  const [tab, setTab] = useState<(typeof tabs)[number]['key']>('running')
  const [list, setList] = useState<Tournament[] | null>(null)
  const [error, setError] = useState('')
  const [act, setAct] = useState<{ t: Tournament; type: TAction } | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [actError, setActError] = useState('')
  const [note, setNote] = useState('')

  const read = useCallback(async () => {
    const statuses = tabs.find((t) => t.key === tab)!.statuses
    const r = await gw.request({ type: 'tournament.list', statuses, limit: 50 }).catch(() => null)
    if (!r) return null
    const c = errorCode(r)
    if (c) {
      setError(failure(c))
      return null
    }
    const fresh = (r.payload as { tournaments?: Tournament[] } | undefined)?.tournaments ?? []
    setError('')
    setList(fresh)
    return fresh
  }, [gw, tab])

  useEffect(() => {
    setList(null)
    void read()
    return gw.on('ready', () => void read())
  }, [gw, read])

  const open = (t: Tournament, type: TAction) => {
    setReason('')
    setActError('')
    setAct({ t, type })
  }
  const run = async () => {
    if (!act) return
    const needsReason = act.type !== 'tournament.resume'
    setBusy(true)
    setActError('')
    const r = await command(gw, { type: act.type, tournament_id: act.t.tournament_id, expected_version: act.t.version, ...(needsReason ? { reason: reason.trim() } : {}) })
    const c = r ? errorCode(r) : ''
    if (!r || c) {
      // A retry from the open dialog sends the version just read, not the
      // one that was refused; the button waits for it.
      const t = (await read())?.find((x) => x.tournament_id === act.t.tournament_id)
      if (t) setAct((a) => (a && a.t.tournament_id === t.tournament_id ? { ...a, t } : a))
      setActError(r ? failure(c) : 'კავშირი შეწყდა — ვამოწმებთ ტურნირის მდგომარეობას.')
      setBusy(false)
      return
    }
    setBusy(false)
    setNote(`${act.t.name}: ${act.type === 'tournament.hold' ? 'შეჩერდა' : act.type === 'tournament.resume' ? 'გაგრძელდა' : 'გაუქმდა'}.`)
    setAct(null)
    void read()
    refresh()
  }

  const held = act?.t.status === 'TOURNAMENT_STATUS_ON_HOLD'
  const copy: Record<TAction, { title: string; label: string; body: string }> = {
    'tournament.hold': { title: 'ტურნირის შეჩერება', label: 'ტურნირის შეჩერება', body: 'ტურნირი შეჩერდება და მისი მიმდინარე პარტიების საათები გაჩერდება.' },
    'tournament.resume': { title: 'ტურნირის გაგრძელება', label: 'ტურნირის გაგრძელება', body: 'ტურნირი გაგრძელდება; შეჩერებული პარტიები იმავე დროით განახლდება.' },
    'tournament.cancel': {
      title: 'ტურნირის გაუქმება', label: 'ტურნირის გაუქმება',
      body: held ? 'შეჩერებული პარტიები გაუქმდება შედეგის გარეშე და საბოლოო ცხრილი არ გამოქვეყნდება. ეს ვეღარ შეიცვლება.' : 'რეგისტრაციები გაუქმდება. ეს ვეღარ შეიცვლება.',
    },
  }

  return (
    <>
      <PageHead crumbs={['ტურნირები']} title="ტურნირები" lead="მთავარი ტურნირების შექმნა და მართვა. Challenger-ს ვერიფიცირებული ორგანიზატორი ქმნის."
        action={!creating && <button type="button" className="ua-btn ua-btn--primary" onClick={() => setParams({ create: '1' })}>ტურნირის შექმნა</button>} />
      {creating && <CreateTournament onClose={() => setParams({})} onCreated={(t) => { setParams({}); setNote(`${t.name}: ტურნირი შეიქმნა.`); setTab('open'); refresh() }} />}
      {note && <Notice tone="success" title={note} action={<button type="button" className="ua-btn ua-btn--text ua-btn--sm" onClick={() => setNote('')}>დახურვა</button>} />}
      <Tabs label="ტურნირის სტატუსი" value={tab} onChange={setTab} tabs={tabs.map((t) => ({ key: t.key, label: t.label }))} />
      {error ? <Notice tone="danger" title={error} /> : list?.length === 0 ? <Empty title="ამ ჩანართში ტურნირი არ არის" /> : (
        <div className="ua-scroll">
          <table className="ua-table" style={{ minWidth: 960 }}>
            <thead>
              <tr>
                <th scope="col">სახელი</th><th scope="col">კატეგორია</th><th scope="col">სტატუსი</th><th scope="col">კონტროლი</th>
                <th scope="col">ტური</th><th scope="col">დაწყება</th><th scope="col">მონაწილე</th><th scope="col"><span className="ua-visually-hidden">ქმედებები</span></th>
              </tr>
            </thead>
            <tbody>
              {list === null ? <SkeletonRows cols={8} /> : list.map((t) => {
                const can = tournamentActions(t.status)
                return (
                  <tr key={t.tournament_id}>
                    <td>
                      <Link to={`/tournament/${t.tournament_id}`}>{t.name}</Link>
                      {t.status === 'TOURNAMENT_STATUS_ON_HOLD' && t.status_reason && <div className="ua-muted ua-small">{t.status_reason}</div>}
                    </td>
                    <td>{(t.category && categories[t.category]) || '—'}{t.organizer_id ? <span className="ua-muted"> · ორგანიზატორი</span> : null}</td>
                    <td><span className={`ua-badge ${statusTone[t.status] ?? 'ua-badge--info ua-badge--hollow'}`}>{statusLabels[t.status] ?? t.status}</span></td>
                    <td className="ua-num">{poolLabel(t.time_control?.initial_ms ?? 0, t.time_control?.increment_ms ?? 0)}</td>
                    <td className="ua-num">{t.current_round ? `${t.current_round}/${t.rounds}` : t.rounds}</td>
                    <td className="ua-num">{when(t.starts_at)}</td>
                    <td className="ua-num">{t.accepted_entries ?? 0}{t.max_entries ? `/${t.max_entries}` : ''}</td>
                    <td>
                      <div className="ua-row-actions">
                        {can.hold && <button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" disabled={!online} onClick={() => open(t, 'tournament.hold')}>შეჩერება</button>}
                        {can.resume && <button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" disabled={!online} onClick={() => open(t, 'tournament.resume')}>გაგრძელება</button>}
                        {can.cancel && <button type="button" className="ua-btn ua-btn--text ua-btn--sm ua-danger-text" disabled={!online} onClick={() => open(t, 'tournament.cancel')}>გაუქმება</button>}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {act && (
        <Confirm title={copy[act.type].title} confirmLabel={copy[act.type].label} subject={act.t.name}
          tone={act.type === 'tournament.resume' ? 'primary' : 'danger'} busy={busy} error={actError}
          canConfirm={act.type === 'tournament.resume' || !!reason.trim()} onConfirm={() => void run()} onClose={() => setAct(null)}>
          <p className="ua-small">{copy[act.type].body}</p>
          {act.type !== 'tournament.resume' && <TextArea label="მიზეზი" value={reason} onChange={setReason} max={MaxReason} required rows={3} hint="ჩანს ტურნირის გვერდზე და აუდიტში" />}
        </Confirm>
      )}
    </>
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
// knockout, later). A Challenger is only ever an Organizer's, with its seat cap,
// on /organizer (OPEN-T06, decided 2026-12-15); Tournament refuses it from an
// admin too.
const createCategories = [
  { value: 'OPEN_100', label: 'Open 100' },
  { value: 'MASTERS', label: 'Masters' },
  { value: 'GRAND_SLAM', label: 'Grand Slam' },
] as const
type CreateCategory = (typeof createCategories)[number]['value']
const validSeries = (s: string) => /^[a-z][a-z0-9-]{1,39}$/.test(s.trim())

function CreateTournament({ onClose, onCreated }: { onClose: () => void; onCreated: (t: Tournament) => void }) {
  const gw = useGateway()
  const online = useOnline()
  const ids = { name: useId(), pool: useId(), rounds: useId(), pause: useId(), category: useId(), series: useId(), start: useId() }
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
      series_id: series.trim(),
    })
    setBusy(false)
    if (!r) return setError('კავშირი შეწყდა — შეამოწმე სია, სანამ თავიდან სცდი.')
    const c = errorCode(r)
    if (c) return setError(failure(c))
    const t = (r.payload as { tournament?: Tournament }).tournament
    if (t) onCreated(t)
  }

  const ready = !!name.trim() && validSeries(series)
  return (
    <form className="ua-panel" onSubmit={(e) => void submit(e)} aria-labelledby="create-t">
      <h2 id="create-t">ახალი ტურნირი</h2>
      <Field label="სახელი" id={ids.name} required>
        <input id={ids.name} className="ua-input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="ua-grid-3">
        <Field label="კონტროლი" id={ids.pool}>
          <select id={ids.pool} className="ua-select" value={pool} onChange={(e) => setPool(Number(e.target.value))}>
            {pools.map((p, i) => <option key={i} value={i}>{poolLabel(p.initial_ms, p.increment_ms)} · {p.category}</option>)}
          </select>
        </Field>
        <Field label="ტურები" id={ids.rounds}>
          <input id={ids.rounds} className="ua-input" type="number" min={1} max={20} value={rounds} onChange={(e) => setRounds(Number(e.target.value))} />
        </Field>
        <Field label="პაუზა ტურებს შორის, წთ" id={ids.pause} hint="0–30; ცარიელი — ნაგულისხმევი">
          <input id={ids.pause} className="ua-input" type="number" min={0} max={30} value={pause} onChange={(e) => setPause(e.target.value)} />
        </Field>
      </div>
      <div className="ua-grid-3">
        <Field label="კატეგორია" id={ids.category}>
          <select id={ids.category} className="ua-select" value={category} onChange={(e) => setCategory(e.target.value as CreateCategory)}>
            {createCategories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="სერია" id={ids.series} required hint="მაგ. kalanda, rtveli, birthday-masters">
          <input id={ids.series} className="ua-input ua-mono" maxLength={40} value={series} onChange={(e) => setSeries(e.target.value.toLowerCase())} />
        </Field>
        <Field label="დაწყება" id={ids.start} required hint="რეგისტრაცია იხურება 15 წუთით ადრე">
          <input id={ids.start} className="ua-input" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
      </div>
      <p className="ua-hint">
        ერთი სერიის მომდევნო გათამაშება წინა გათამაშების ქულებს ჩაანაცვლებს. სახელის ან თარიღის შეცვლისას აირჩიე ის სერია, რომელსაც ტურნირი ანაცვლებს. Challenger-ს მხოლოდ ორგანიზატორი ქმნის.
      </p>
      {error && <Notice tone="danger" title={error} />}
      <div className="ua-actions">
        <button type="submit" className="ua-btn ua-btn--primary" disabled={busy || !ready || !online}>
          {busy && <span className="ua-spin" aria-hidden="true" />}შექმნა
        </button>
        <button type="button" className="ua-btn ua-btn--text" onClick={onClose}>დახურვა</button>
      </div>
    </form>
  )
}
