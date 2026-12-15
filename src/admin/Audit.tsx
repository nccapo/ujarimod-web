import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { actionLabel, actorKind } from '../lib/accounts'
import {
  adminReadMessage,
  AdminReadError,
  AuditPageLimit,
  collectAudit,
  detailSummary,
  ExportCap,
  readAudit,
  serviceLabels,
  subjectLink,
  tbilisiDay,
  toCSV,
  type AuditEntry,
  type AuditFilter,
} from '../lib/adminGateway'
import { useGateway } from '../lib/session'
import { type Columns } from '../lib/sort'
import { Actor, actorText } from './people'
import { useAccountRefs } from './refs'
import { SortNote, SortTh, useSort } from './Sort'
import { Empty, Field, Notice, PageHead, SkeletonRows, useOnline, when } from './ui'

// Audit (bible: admin-design-brief.md §5 "Audit"): who did what, when, on
// which object and why, across Identity, Game, Fair Play and Tournament
// (Gateway admin.audit merges them). Filters live in the URL; days are
// Asia/Tbilisi days. The export pages through the same filter on the
// client, at most 10 000 rows.

const PAGE = 50

// Actors seen during the visit, so the admin filter keeps its choices while a filter is on.
const knownActors = new Set<string>()
const knownActions = new Set<string>()

const subjectLabels: Record<string, string> = {
  account: 'ანგარიში',
  game: 'პარტია',
  incident: 'ინციდენტი',
  case: 'Fair Play საქმე',
  tournament: 'ტურნირი',
}

const serviceShort: Record<string, string> = { identity: 'Identity', game: 'Game', fairplay: 'Fair Play', tournament: 'Tournament' }

function Subject({ e, name }: { e: AuditEntry; name?: string }) {
  if (!e.subject_id) return <span className="ua-muted">—</span>
  const to = subjectLink(e.subject_type, e.subject_id)
  const label = <>{subjectLabels[e.subject_type] ?? e.subject_type} {name ? <strong>{name}</strong> : <span className="ua-mono ua-small">{e.subject_id.slice(0, 8)}</span>}</>
  return to ? <Link to={to} title={e.subject_id}>{label}</Link> : <span title={e.subject_id}>{label}</span>
}

type ACol = 'time' | 'service' | 'actor' | 'action'
// The Gateway merges the services newest first, a page at a time; sorting covers the loaded pages.
const auditColumns = (actor: (a: string) => string): Columns<AuditEntry, ACol> => ({
  time: { label: 'დრო', kind: 'time', get: (e) => e.occurred_at },
  service: { label: 'სერვისი', kind: 'text', get: (e) => serviceShort[e.service] ?? e.service },
  actor: { label: 'ვინ', kind: 'text', get: (e) => actor(e.actor) },
  action: { label: 'ქმედება', kind: 'text', get: (e) => actionLabel(e.action) },
})

export function Audit() {
  const gw = useGateway()
  const online = useOnline()
  const [params, setParams] = useSearchParams()
  const filter = {
    actor: params.get('actor') ?? '',
    action: params.get('action') ?? '',
    fromDay: params.get('from') ?? '',
    toDay: params.get('to') ?? '',
  }
  const wire: AuditFilter = {
    actor: filter.actor,
    action: filter.action,
    from: tbilisiDay(filter.fromDay),
    to: tbilisiDay(filter.toDay, true),
  }
  const key = JSON.stringify(wire)
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  const [cursor, setCursor] = useState('')
  const [unavailable, setUnavailable] = useState<string[]>([])
  const [error, setError] = useState('')
  const [more, setMore] = useState(false)
  const [, setTick] = useState(0)
  const [exporting, setExporting] = useState<number | null>(null)
  const [exportNote, setExportNote] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null)
  const [otherActor, setOtherActor] = useState('')
  const live = useRef(0)
  const ids = { actor: useId(), action: useId(), from: useId(), to: useId(), other: useId() }

  const remember = (list: AuditEntry[], actions: string[]) => {
    list.forEach((e) => e.actor && knownActors.add(e.actor))
    actions.forEach((a) => knownActions.add(a))
    setTick((t) => t + 1)
  }

  const load = useCallback(async () => {
    const run = ++live.current
    setEntries(null)
    setError('')
    setCursor('')
    try {
      const p = await readAudit(gw, JSON.parse(key) as AuditFilter, '', PAGE, true)
      if (run !== live.current) return
      remember(p.entries, p.actions)
      setEntries(p.entries)
      setCursor(p.next_cursor)
      setUnavailable(p.unavailable)
    } catch (e) {
      if (run !== live.current) return
      setError(adminReadMessage(e instanceof AdminReadError ? e.code : 'ERROR', 'აუდიტი'))
      setEntries([])
    }
  }, [gw, key])
  useEffect(() => { void load() }, [load])

  const loadMore = async () => {
    const run = live.current
    setMore(true)
    try {
      const p = await readAudit(gw, wire, cursor, PAGE)
      if (run !== live.current) return
      remember(p.entries, p.actions)
      setEntries((x) => [...(x ?? []), ...p.entries])
      setCursor(p.next_cursor)
      setUnavailable((u) => [...new Set([...u, ...p.unavailable])])
    } catch (e) {
      setError(adminReadMessage(e instanceof AdminReadError ? e.code : 'ERROR', 'აუდიტი'))
    } finally {
      setMore(false)
    }
  }

  const refOf = useAccountRefs([
    ...knownActors,
    ...(entries ?? []).filter((e) => e.subject_type === 'account').map((e) => e.subject_id),
  ])

  // From the address bar, not this render's params (React Router hands even
  // a setParams callback the rendered ones): a change right after "clear
  // filter" must not bring the cleared filters back.
  const set = (k: 'actor' | 'action' | 'from' | 'to', v: string) => {
    const next = new URLSearchParams(window.location.search)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next)
  }

  const exportCSV = async () => {
    setExportNote(null)
    setExporting(0)
    try {
      const res = await collectAudit((c, limit) => readAudit(gw, wire, c, limit), ExportCap, (n) => setExporting(n))
      const csv = toCSV(res.entries, (a) => actorText(a, refOf))
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `ujarimod-audit-${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      const parts = [`ჩამოიტვირთა ${res.entries.length} ჩანაწერი.`]
      if (res.capped) parts.push(`ზღვარი ${ExportCap.toLocaleString('ka-GE')} ჩანაწერია — დააზუსტე ფილტრი დანარჩენისთვის.`)
      if (res.unavailable.length) parts.push(`მიუწვდომელი იყო: ${res.unavailable.map((s) => serviceShort[s] ?? s).join(', ')} — ფაილი არასრულია.`)
      setExportNote({ tone: res.capped || res.unavailable.length ? 'warning' : 'success', text: parts.join(' ') })
    } catch (e) {
      setExportNote({ tone: 'danger', text: `ექსპორტი ვერ დასრულდა: ${adminReadMessage(e instanceof AdminReadError ? e.code : 'ERROR', 'აუდიტი')}` })
    } finally {
      setExporting(null)
    }
  }

  const actors = [...new Set([...knownActors, ...(filter.actor ? [filter.actor] : [])])]
  const actorName = (a: string) => (actorKind(a) === 'account' ? actorText(a, refOf) || `${a.slice(0, 8)}…` : a)
  actors.sort((a, b) => actorName(a).localeCompare(actorName(b)))
  const actions = [...new Set([...knownActions, ...(filter.action ? [filter.action] : [])])].sort()
  const filtered = !!(filter.actor || filter.action || filter.fromDay || filter.toDay)
  const sorted = useSort(entries, auditColumns(actorName), { key: 'time', dir: 'desc' })
  const badRange = !!filter.fromDay && !!filter.toDay && filter.fromDay > filter.toDay

  return (
    <>
      <PageHead crumbs={['აუდიტი']} title="აუდიტი"
        lead="ადმინებისა და სისტემის ქმედებები ყველა სერვისიდან: ვინ, რა, როდის, რაზე და რატომ."
        action={
          <button type="button" className="ua-btn ua-btn--secondary" disabled={!online || exporting !== null || badRange} onClick={() => void exportCSV()}>
            {exporting !== null && <span className="ua-spin" aria-hidden="true" />}
            {exporting !== null ? `ექსპორტი… ${exporting}` : 'CSV ექსპორტი'}
          </button>
        } />
      {exportNote && <Notice tone={exportNote.tone} title={exportNote.text} action={<button type="button" className="ua-btn ua-btn--text ua-btn--sm" onClick={() => setExportNote(null)}>დახურვა</button>} />}

      <section className="ua-panel" aria-label="ფილტრი">
        <div className="ua-grid-3">
          <Field label="ადმინი / შემსრულებელი" id={ids.actor}>
            <select id={ids.actor} className="ua-select" value={filter.actor} onChange={(e) => set('actor', e.target.value)}>
              <option value="">ყველა</option>
              {actors.map((a) => <option key={a} value={a}>{actorName(a)}</option>)}
            </select>
          </Field>
          <Field label="ქმედება" id={ids.action}>
            <select id={ids.action} className="ua-select" value={filter.action} onChange={(e) => set('action', e.target.value)}>
              <option value="">ყველა</option>
              {actions.map((a) => <option key={a} value={a}>{actionLabel(a)}{actionLabel(a) !== a ? ` (${a})` : ''}</option>)}
            </select>
          </Field>
          <div className="ua-grid-2">
            <Field label="დან" id={ids.from}>
              <input id={ids.from} type="date" className="ua-input" value={filter.fromDay} onChange={(e) => set('from', e.target.value)} />
            </Field>
            <Field label="მდე (ჩათვლით)" id={ids.to}>
              <input id={ids.to} type="date" className="ua-input" value={filter.toDay} onChange={(e) => set('to', e.target.value)} />
            </Field>
          </div>
        </div>
        <div className="ua-row-actions">
          <label className="ua-small ua-muted" htmlFor={ids.other}>სხვა შემსრულებელი:</label>
          <input id={ids.other} className="ua-input ua-mono" style={{ flex: '1 1 280px' }} placeholder="ანგარიშის ID ან cli:მომხმარებელი" value={otherActor}
            onChange={(e) => setOtherActor(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && otherActor.trim()) set('actor', otherActor.trim()) }} />
          <button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" disabled={!otherActor.trim()} onClick={() => set('actor', otherActor.trim())}>გამოყენება</button>
          {filtered && <button type="button" className="ua-btn ua-btn--text ua-btn--sm" onClick={() => setParams({})}>ფილტრის გასუფთავება</button>}
        </div>
        <p className="ua-hint">დღეები Asia/Tbilisi-ის დროით. ექსპორტი იყენებს იმავე ფილტრს, მაქსიმუმ {ExportCap.toLocaleString('ka-GE')} ჩანაწერს.</p>
        {badRange && <Notice tone="warning" title="„დან“ თარიღი „მდე“ თარიღის შემდეგაა." />}
      </section>

      {unavailable.length > 0 && (
        <Notice tone="warning" title="აუდიტი არასრულია">
          ვერ ჩაიტვირთა: {unavailable.map((s) => serviceLabels[s] ?? s).join(', ')}. მათი ჩანაწერები აქ არ ჩანს, ხოლო აღდგენის შემდეგ მათი ძველი ჩანაწერები შეიძლება მომდევნო გვერდებზე, რიგის დარღვევით გამოჩნდეს. სრული სურათისთვის მოგვიანებით გადატვირთე.
        </Notice>
      )}
      {error && <Notice tone="danger" title={error} action={<button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" onClick={() => void load()}>თავიდან ცდა</button>} />}

      {entries !== null && entries.length === 0 && !error ? (
        <Empty title={filtered ? 'ამ ფილტრით ჩანაწერი არ არის' : 'აუდიტი ცარიელია'}>{filtered ? 'შეცვალე ან გაასუფთავე ფილტრი.' : 'ადმინის ქმედებები აქ გამოჩნდება.'}</Empty>
      ) : (
        <div className="ua-scroll">
          <table className="ua-table" style={{ minWidth: 1040 }}>
            <thead>
              <tr><SortTh s={sorted} k="time" /><SortTh s={sorted} k="service" /><SortTh s={sorted} k="actor" /><SortTh s={sorted} k="action" /><th scope="col">ობიექტი</th><th scope="col">დეტალები</th></tr>
            </thead>
            <tbody>
              {sorted.rows === null ? <SkeletonRows cols={6} rows={6} /> : sorted.rows.map((e) => (
                <tr key={`${e.service}-${e.audit_id}`}>
                  <td className="ua-num">{when(e.occurred_at)}</td>
                  <td className="ua-small">{serviceShort[e.service] ?? e.service}</td>
                  <td><Actor actor={e.actor} refOf={refOf} /></td>
                  <td>{actionLabel(e.action)}</td>
                  <td><Subject e={e} name={e.subject_type === 'account' ? actorText(e.subject_id, refOf) : undefined} /></td>
                  <td className="ua-small" style={{ maxWidth: 360 }}>{detailSummary(e.detail) || <span className="ua-muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <SortNote s={sorted} partial={!!cursor} />
      {cursor && entries && (
        <div className="ua-actions">
          <button type="button" className="ua-btn ua-btn--secondary" disabled={more || !online} onClick={() => void loadMore()}>
            {more && <span className="ua-spin" aria-hidden="true" />}მეტის ჩატვირთვა
          </button>
          <span className="ua-muted ua-small">ნაჩვენებია {entries.length}</span>
        </div>
      )}
      <p className="ua-hint">გვერდზე {PAGE} ჩანაწერი; ექსპორტი {AuditPageLimit}-იან გვერდებად.</p>
    </>
  )
}
