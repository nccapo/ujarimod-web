import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { TotpQR } from '../components/TotpQR'
import {
  accessLabels,
  accounts,
  actionLabel,
  adminError,
  AdminRole,
  cardActions,
  MaxReason,
  organizerLabels,
  organizerSuspendError,
  OrganizerRole,
  reasonOK,
  roleLabels,
  SearchLimit,
  searchKind,
  statusLabels,
  type AccountCard,
  type AccountRow,
  type TOTPSecret,
} from '../lib/accounts'
import {
  adminReadMessage,
  AdminReadError,
  detailSummary,
  readPlayerBlocks,
  readPlayerSanctions,
  serviceLabels,
  type BlockRow,
  type PlayerBlocks,
  type PlayerSanctions,
} from '../lib/adminGateway'
import { DELETED_LABEL } from '../lib/deleted'
import { caseKindLabels, scopeLabels } from '../lib/fairplay'
import { groupKey } from '../lib/login'
import { useGateway, useSession } from '../lib/session'
import { type Columns } from '../lib/sort'
import { Actor, AccountName } from './people'
import { rememberRefs, useAccountRefs } from './refs'
import { SortNote, SortTh, useSort } from './Sort'
import { Confirm, Empty, Notice, PageHead, SkeletonRows, TextArea, useOnline, when } from './ui'

// Users (bible: admin-design-brief.md §5 "Users", "Account suspension",
// "Role and TOTP"): search by handle, email or id, and the user card with
// suspension, the admin role and TOTP. Identity is called over HTTP like the
// verification screens; the card's sanctions and blocks come through the
// Gateway. An admin never acts on their own account (Identity answers
// self_forbidden), and a closed account is read-only.

function StatusBadges({ a }: { a: Pick<AccountRow, 'status' | 'access' | 'closed'> }) {
  const s = statusLabels[a.status] ?? { label: a.status, tone: 'neutral' }
  const x = accessLabels[a.access] ?? { label: a.access, tone: 'neutral' }
  return (
    <span className="ua-row-actions">
      <span className={`ua-badge ua-badge--${s.tone}`}>{s.label}</span>
      {!a.closed && a.access !== 'ALLOWED' && <span className={`ua-badge ua-badge--${x.tone}`}>{x.label}</span>}
    </span>
  )
}

function Roles({ roles }: { roles: string[] }) {
  if (roles.length === 0) return <span className="ua-muted">—</span>
  return <span className="ua-row-actions">{roles.map((r) => <span key={r} className="ua-badge ua-badge--info ua-badge--plain">{roleLabels[r] ?? r}</span>)}</span>
}

function Totp({ a }: { a: Pick<AccountRow, 'totp_enrolled' | 'roles'> }) {
  if (a.totp_enrolled) return <span className="ua-badge ua-badge--success">ჩართულია</span>
  // A role that needs TOTP (admin, organizer) without it: the next sign-in asks to set it up.
  if (a.roles.length > 0) return <span className="ua-badge ua-badge--warning">საჭიროა, არ არის</span>
  return <span className="ua-badge ua-badge--neutral ua-badge--hollow">არ არის</span>
}

const handleOf = (a: Pick<AccountRow, 'handle' | 'closed'>) =>
  a.closed ? <span className="deleted-player">{DELETED_LABEL}</span> : a.handle || <span className="ua-muted">—</span>

type UCol = 'handle' | 'email' | 'status' | 'last' | 'created'
// Identity's order is the default: the newest accounts for an empty search
// (the created column), else the shortest matching handle first (no column).
const searchColumns: Columns<AccountRow, UCol> = {
  handle: { label: 'მეტსახელი', kind: 'text', get: (a) => (a.closed ? DELETED_LABEL : a.handle) },
  email: { label: 'ელფოსტა', kind: 'text', get: (a) => a.email },
  status: { label: 'სტატუსი', kind: 'text', get: (a) => statusLabels[a.status]?.label ?? a.status },
  last: { label: 'ბოლო შესვლა', kind: 'time', get: (a) => a.last_sign_in_at },
  created: { label: 'შეიქმნა', kind: 'time', get: (a) => a.created_at },
}

const newestFirst = { key: 'created', dir: 'desc' } as const

const searchHints: Record<string, string> = {
  newest: 'ბოლოს შექმნილი ანგარიშები',
  id: 'ანგარიში ID-ით (დახურული ანგარიშიც)',
  email: 'ზუსტი ელფოსტა',
  handle: 'მეტსახელის დასაწყისი',
  invalid: 'მეტსახელი შეიცავს მხოლოდ ლათინურ ასოებს, ციფრებს და _-ს; ან ჩაწერე ელფოსტა ან ანგარიშის ID.',
}

export function Users() {
  const { token } = useSession()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const [typed, setTyped] = useState(q)
  const [rows, setRows] = useState<AccountRow[] | null>(null)
  const [error, setError] = useState('')
  const id = useId()

  const load = useCallback(async () => {
    setError('')
    setRows(null)
    if (searchKind(q) === 'invalid') {
      setRows([])
      return setError(searchHints.invalid)
    }
    try {
      const list = await accounts.search(await token(), q)
      rememberRefs(list)
      setRows(list)
    } catch (e) {
      setError(adminError(e))
      setRows([])
    }
  }, [q, token])
  useEffect(() => { void load() }, [load])
  useEffect(() => setTyped(q), [q])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const v = typed.trim()
    setParams(v ? { q: v } : {})
  }
  const kind = searchKind(typed)
  const sorted = useSort(rows, searchColumns, searchKind(q) === 'newest' ? newestFirst : null)

  return (
    <>
      <PageHead crumbs={['მომხმარებლები']} title="მომხმარებლები"
        lead="ძებნა მეტსახელით, ელფოსტით ან ანგარიშის ID-ით. დახურული ანგარიში მხოლოდ ID-ით მოიძებნება." />
      <form className="ua-panel" role="search" onSubmit={submit}>
        <label className="ua-label" htmlFor={id}>ძებნა</label>
        <div className="ua-row-actions">
          <input id={id} className="ua-input" style={{ flex: '1 1 320px' }} value={typed} maxLength={254} autoComplete="off"
            placeholder="მეტსახელი, ელფოსტა ან ID" onChange={(e) => setTyped(e.target.value)} />
          <button type="submit" className="ua-btn ua-btn--primary" disabled={kind === 'invalid'}>ძებნა</button>
          {q && <button type="button" className="ua-btn ua-btn--text" onClick={() => setParams({})}>გასუფთავება</button>}
        </div>
        <div className="ua-hint">{searchHints[kind]}</div>
      </form>
      {error && <Notice tone="danger" title="ძებნა ვერ შესრულდა" action={<button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" onClick={() => void load()}>თავიდან ცდა</button>}>{error}</Notice>}
      {rows !== null && rows.length === 0 && !error ? (
        <Empty title="ანგარიში ვერ მოიძებნა">{q ? 'შეამოწმე მეტსახელი ან ელფოსტა. ელფოსტა ზუსტად უნდა ემთხვეოდეს.' : 'ანგარიშები ჯერ არ არის.'}</Empty>
      ) : (
        <div className="ua-scroll">
          <table className="ua-table" style={{ minWidth: 1040 }}>
            <thead>
              <tr>
                <SortTh s={sorted} k="handle" /><SortTh s={sorted} k="email" /><SortTh s={sorted} k="status" /><th scope="col">როლები</th>
                <th scope="col">TOTP</th><SortTh s={sorted} k="last" /><SortTh s={sorted} k="created" />
              </tr>
            </thead>
            <tbody>
              {sorted.rows === null ? <SkeletonRows cols={7} /> : sorted.rows.map((a) => (
                <tr key={a.account_id} onClick={() => nav(`/admin/users/${a.account_id}`)}>
                  <td>
                    <Link className="ua-rowlink" to={`/admin/users/${a.account_id}`} onClick={(e) => e.stopPropagation()}>{handleOf(a)}</Link>
                  </td>
                  <td>{a.email || <span className="ua-muted">—</span>}</td>
                  <td><StatusBadges a={a} /></td>
                  <td><Roles roles={a.roles} /></td>
                  <td><Totp a={a} /></td>
                  <td className="ua-num">{when(a.last_sign_in_at ?? undefined)}</td>
                  <td className="ua-num">{when(a.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <SortNote s={sorted} partial={(rows?.length ?? 0) >= SearchLimit} />
      <p className="ua-hint">დრო Asia/Tbilisi-ით. ნაჩვენებია მაქსიმუმ {SearchLimit} შედეგი.</p>
    </>
  )
}

type ActKind = 'suspend' | 'restore' | 'grant' | 'revoke' | 'enroll' | 'reset' | 'organizer'

const acts: Record<ActKind, { title: string; label: string; tone: 'danger' | 'primary'; body: ReactNode }> = {
  suspend: {
    title: 'ანგარიშის შეჩერება', label: 'ანგარიშის შეჩერება', tone: 'danger',
    body: <>
      <p className="ua-small"><strong>ყველა სესია და ღია პარტიის კავშირი მაშინვე დაიხურება.</strong> მომხმარებელი ვეღარ შევა, სანამ ანგარიშს არ აღადგენ.</p>
      <p className="ua-muted ua-small">მიმდინარე პარტიები თავისით არ სრულდება: საათი გრძელდება თამაშის წესებით. ქმედება აუდიტში ჩაიწერება.</p>
    </>,
  },
  restore: {
    title: 'ანგარიშის აღდგენა', label: 'ანგარიშის აღდგენა', tone: 'primary',
    body: <p className="ua-small">მომხმარებელი ისევ შეძლებს შესვლას. ძველი სესიები არ აღდგება — თავიდან შევა.</p>,
  },
  grant: {
    title: 'ადმინის როლის მინიჭება', label: 'ადმინის როლის მინიჭება', tone: 'danger',
    body: <p className="ua-small">როლი ძალაში შედის შემდეგი შესვლისას, TOTP-ით. თუ TOTP არ აქვს, შესვლისას დაყენებას მოსთხოვს — ან ჩაურთე აქედან.</p>,
  },
  revoke: {
    title: 'ადმინის როლის ჩამორთმევა', label: 'როლის ჩამორთმევა', tone: 'danger',
    body: <p className="ua-small">მომხმარებელი ადმინის პანელს ვეღარ გამოიყენებს. ახლანდელი წვდომის ტოკენი მისი ვადის ამოწურვამდე (რამდენიმე წუთი) ძალაშია.</p>,
  },
  enroll: {
    title: 'TOTP-ის დაყენება', label: 'გასაღების შექმნა', tone: 'primary',
    body: <>
      <p className="ua-small">შეიქმნება ახალი TOTP გასაღები. ის <strong>ერთხელ</strong> გამოჩნდება — QR კოდი და ხელით ჩასაწერი გასაღები.</p>
      <p className="ua-muted ua-small">გადაეცი მხოლოდ პირადად ან სანდო არხით. არ შეინახო, არ გადაიღო ეკრანი და არ გაგზავნო ჩატში ან ელფოსტით.</p>
    </>,
  },
  reset: {
    title: 'TOTP-ის გაუქმება', label: 'TOTP-ის გაუქმება', tone: 'danger',
    body: <p className="ua-small">ძველი გასაღები აღარ იმუშავებს. თუ მომხმარებელს როლი აქვს, შემდეგ შესვლაზე ახალი TOTP-ის დაყენებას მოსთხოვს.</p>,
  },
  // identity-profile.md §10, Q12: administration may suspend Organizer status; awarded points remain.
  organizer: {
    title: 'ორგანიზატორის სტატუსის შეჩერება', label: 'ორგანიზატორის სტატუსის შეჩერება', tone: 'danger',
    body: <>
      <p className="ua-small"><strong>ორგანიზატორის როლი ჩამოერთმევა:</strong> ვეღარ შექმნის და ვეღარ გააუქმებს Challenger-ს და ვეღარ დაბლოკავს მოთამაშეებს.</p>
      <p className="ua-small">მინიჭებული ქულები რჩება. უკვე შექმნილი Challenger-ები არ უქმდება. ანგარიში და TOTP ხელუხლებელია.</p>
      <p className="ua-muted ua-small">უკვე გაცემული წვდომის ტოკენი როლს მისი ვადის ამოწურვამდე (რამდენიმე წუთი) ინარჩუნებს. სტატუსის დასაბრუნებლად მომხმარებელი ხელახლა მოითხოვს მას — ლოდინის გარეშე — და განაცხადს ადმინი განიხილავს.</p>
    </>,
  },
}

export function UserCard() {
  const { accountId = '' } = useParams()
  const { me, token } = useSession()
  const online = useOnline()
  const [card, setCard] = useState<AccountCard | null>(null)
  const [error, setError] = useState('')
  const [act, setAct] = useState<ActKind | ''>('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [actError, setActError] = useState('')
  const [note, setNote] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null)
  const [secret, setSecret] = useState<TOTPSecret | null>(null)
  // Only the newest card read lands: a re-read after an action may race the first one.
  const seq = useRef(0)

  const load = useCallback(async () => {
    const n = ++seq.current
    setError('')
    try {
      const c = await accounts.card(await token(), accountId)
      if (n !== seq.current) return
      rememberRefs([c])
      setCard(c)
    } catch (e) {
      if (n === seq.current) setError(adminError(e))
    }
  }, [accountId, token])
  useEffect(() => {
    setCard(null)
    setSecret(null)
    setNote(null)
    void load()
  }, [load])

  const refOf = useAccountRefs((card?.audit ?? []).map((a) => a.actor))
  const crumbs = [<Link key="u" to="/admin/users">მომხმარებლები</Link>, 'ბარათი']

  if (error && !card)
    return (
      <>
        <PageHead crumbs={crumbs} title="მომხმარებელი" />
        <Notice tone="danger" title={error} action={<button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" onClick={() => void load()}>თავიდან ცდა</button>} />
      </>
    )
  if (!card) return <><PageHead crumbs={crumbs} title="მომხმარებელი" /><p className="ua-muted">იტვირთება…</p></>

  const can = cardActions(card, me?.account_id)
  const subject = card.closed ? DELETED_LABEL : `@${card.handle}`
  const open = (k: ActKind) => {
    setReason('')
    setActError('')
    setAct(k)
  }

  const run = async () => {
    if (!act) return
    setBusy(true)
    setActError('')
    try {
      const t = await token()
      const r = reason.trim()
      let text = ''
      let tone: 'success' | 'warning' = 'success'
      switch (act) {
        case 'suspend': {
          const x = await accounts.suspend(t, card.account_id, r)
          text = x.changed ? `${subject}: ანგარიში შეჩერდა; სესიები დაიხურა.` : `${subject}: ანგარიში უკვე შეჩერებული იყო.`
          break
        }
        case 'restore': {
          const x = await accounts.restore(t, card.account_id, r)
          text = x.changed ? `${subject}: ანგარიში აღდგა.` : `${subject}: ანგარიში უკვე აქტიური იყო.`
          break
        }
        case 'grant':
        case 'revoke': {
          const x = await accounts.role(t, card.account_id, AdminRole, act === 'grant', r)
          text = !x.changed ? `${subject}: ცვლილება არ იყო საჭირო.` : act === 'grant' ? `${subject}: ადმინის როლი მიენიჭა.` : `${subject}: ადმინის როლი ჩამოერთვა.`
          if (x.totp_required) {
            tone = 'warning'
            text += ' TOTP არ აქვს — შემდეგ შესვლაზე დაყენებას მოსთხოვს, ან ჩაურთე აქედან.'
          }
          break
        }
        case 'enroll': {
          // The secret lives in this component's state only, until "Done".
          setSecret(await accounts.enrollTOTP(t, card.account_id, r))
          text = `${subject}: TOTP გასაღები შეიქმნა. გადაეცი და დახურე ფანჯარა.`
          break
        }
        case 'reset': {
          const x = await accounts.resetTOTP(t, card.account_id, r)
          text = x.changed ? `${subject}: TOTP გაუქმდა.` : `${subject}: TOTP არ ჰქონდა.`
          break
        }
        case 'organizer': {
          await accounts.suspendOrganizer(t, card.account_id, r)
          text = `${subject}: ორგანიზატორის სტატუსი შეჩერდა; როლი ჩამოერთვა. მინიჭებული ქულები რჩება.`
          break
        }
      }
      setNote({ tone, text })
      setAct('')
      void load()
    } catch (e) {
      setActError(act === 'organizer' ? organizerSuspendError(e) : adminError(e))
      void load()
    } finally {
      setBusy(false)
    }
  }

  const title = card.closed ? <span className="deleted-player">{DELETED_LABEL}</span> : card.handle
  const btn = (k: ActKind, show: boolean, cls = 'ua-btn--secondary') => show && (
    <button type="button" className={`ua-btn ${cls}`} disabled={!online || can.locked !== ''} onClick={() => open(k)}>{acts[k].label}</button>
  )
  return (
    <>
      <PageHead crumbs={crumbs} title={title}
        badges={<><StatusBadges a={card} /><Roles roles={card.roles} /></>}
        lead={<span className="ua-mono ua-small">{card.account_id}</span>}
        action={!card.closed && <Link to={`/player/${card.handle}`} className="ua-btn ua-btn--text">საჯარო პროფილი</Link>} />

      {note && <Notice tone={note.tone} title={note.text} action={<button type="button" className="ua-btn ua-btn--text ua-btn--sm" onClick={() => setNote(null)}>დახურვა</button>} />}
      {error && <Notice tone="warning" title={`ბარათი ვერ განახლდა: ${error}`} />}
      {can.locked === 'self' && (
        <Notice tone="info" title="ეს შენი ანგარიშია">საკუთარ ანგარიშს ვერ შეაჩერებ, როლს ვერ შეცვლი და TOTP-ს ვერ დააყენებ ან გააუქმებ — ეს სხვა ადმინისტრატორმა უნდა გააკეთოს.</Notice>
      )}
      {can.locked === 'closed' && (
        <Notice tone="info" title="ანგარიში დახურულია">ელფოსტა, Google-ის მიბმა, TOTP, სახელი და ვერიფიკაციის დოკუმენტები წაშლილია. პარტიები და შედეგები რჩება სახელით „{DELETED_LABEL}“. ქმედებები მიუწვდომელია.</Notice>
      )}
      {secret && <OneTimeSecret secret={secret} who={subject} onDone={() => setSecret(null)} />}

      <div className="ua-facts">
        <div><span>ელფოსტა</span><strong>{card.email || '—'}{card.email && <span className="ua-muted ua-small"> · {card.email_verified ? 'დადასტურებული' : 'დაუდასტურებელი'}</span>}</strong></div>
        <div><span>TOTP</span><strong><Totp a={card} /></strong></div>
        <div><span>ორგანიზატორი</span><strong>{organizerLabels[card.organizer_status] ?? card.organizer_status}</strong></div>
        <div><span>FIDE ტიტული</span><strong>{card.title ? (card.title_fide_url ? <a href={card.title_fide_url} target="_blank" rel="noreferrer">{card.title}</a> : card.title) : '—'}</strong></div>
        <div><span>ბოლო შესვლა</span><strong className="ua-num">{when(card.last_sign_in_at ?? undefined)}</strong></div>
        <div><span>აქტიური სესიები</span><strong className="ua-num">{card.active_sessions}</strong></div>
        <div><span>შეიქმნა</span><strong className="ua-num">{when(card.created_at)}</strong></div>
      </div>

      {!card.closed && (
        <div className="ua-grid-2 ua-align-start">
          <section className="ua-panel" aria-labelledby="u-access">
            <h2 id="u-access">ანგარიშის შეჩერება</h2>
            <p className="ua-muted ua-small">{card.access === 'RESTRICTED' ? 'ანგარიში შეჩერებულია: შესვლა შეუძლებელია.' : 'შეჩერებისას ყველა სესია და ღია პარტიის კავშირი იხურება.'}</p>
            <div className="ua-actions">
              {btn('suspend', can.suspend || (can.locked !== '' && card.access !== 'RESTRICTED'), 'ua-btn--danger')}
              {btn('restore', can.restore || (can.locked !== '' && card.access === 'RESTRICTED'))}
            </div>
          </section>
          <section className="ua-panel" aria-labelledby="u-role">
            <h2 id="u-role">როლი და TOTP</h2>
            <p className="ua-muted ua-small">ადმინის როლს TOTP სჭირდება. საკუთარ თავს როლს ვერ მიანიჭებ.</p>
            <div className="ua-actions">
              {btn('grant', can.grantAdmin || (can.locked !== '' && !card.roles.includes(AdminRole)))}
              {btn('revoke', can.revokeAdmin || (can.locked !== '' && card.roles.includes(AdminRole)), 'ua-btn--text ua-danger-text')}
              {btn('enroll', can.enrollTOTP || (can.locked !== '' && !card.totp_enrolled))}
              {btn('reset', can.resetTOTP || (can.locked !== '' && card.totp_enrolled), 'ua-btn--text ua-danger-text')}
            </div>
            {can.locked === 'self' && <p className="ua-hint">საკუთარ ანგარიშზე გამორთულია.</p>}
          </section>
        </div>
      )}

      {!card.closed && <OrganizerPanel card={card} locked={can.locked} button={btn('organizer', card.roles.includes(OrganizerRole), 'ua-btn--danger')} />}

      <Sanctions playerId={card.account_id} />
      <Blocks playerId={card.account_id} />

      <section className="ua-section">
        <div className="ua-section-head"><h2>აუდიტი (Identity)</h2><span>ბოლო 20 · დრო Asia/Tbilisi{card.roles.includes(AdminRole) && <> · <Link to={`/admin/audit?actor=${card.account_id}`}>ამ ადმინის ქმედებები</Link></>}</span></div>
        {card.audit.length === 0 ? <Empty title="ჩანაწერი არ არის" /> : (
          <div className="ua-scroll">
            <table className="ua-table" style={{ minWidth: 720 }}>
              <thead><tr><th scope="col">დრო</th><th scope="col">ვინ</th><th scope="col">ქმედება</th><th scope="col">დეტალები</th></tr></thead>
              <tbody>
                {card.audit.map((a) => (
                  <tr key={a.audit_id}>
                    <td className="ua-num">{when(a.occurred_at)}</td>
                    <td><Actor actor={a.actor} refOf={refOf} /></td>
                    <td>{actionLabel(a.action)}</td>
                    <td className="ua-small">{detailSummary(a.detail ?? {}) || <span className="ua-muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {act && (
        <Confirm title={acts[act].title} confirmLabel={acts[act].label} subject={subject} tone={acts[act].tone} busy={busy} error={actError}
          canConfirm={reasonOK(reason)} onConfirm={() => void run()} onClose={() => setAct('')}>
          {acts[act].body}
          <TextArea label="მიზეზი" value={reason} onChange={setReason} max={MaxReason} required rows={3} hint="ჩაიწერება აუდიტში" />
        </Confirm>
      )}
    </>
  )
}

/**
 * OrganizerPanel is the card's Organizer block: the status, and the
 * suspension while the account holds the role. There is no way back from
 * the card: a suspended Organizer applies again (no waiting period) and an
 * admin approves in Verifications (identity-profile.md §10).
 */
function OrganizerPanel({ card, locked, button }: { card: AccountCard; locked: '' | 'self' | 'closed'; button: ReactNode }) {
  const organizer = card.roles.includes(OrganizerRole)
  const status = organizerLabels[card.organizer_status] ?? card.organizer_status
  let text: ReactNode
  if (organizer) text = 'ორგანიზატორია: ქმნის Challenger ტურნირებს და მართავს მათ მონაწილეებს. შეჩერება როლს ჩამოართმევს; მინიჭებული ქულები რჩება.'
  else if (card.organizer_status === 'SUSPENDED') text = <>სტატუსი შეჩერებულია. დასაბრუნებლად მომხმარებელი ხელახლა მოითხოვს მას ვერიფიკაციის გვერდზე (ლოდინის გარეშე), ხოლო ადმინი განაცხადს <Link to="/admin/verifications">ვერიფიკაციებში</Link> დაადასტურებს.</>
  else if (card.organizer_status === 'PENDING') text = <>განაცხადი განხილვაშია — <Link to="/admin/verifications">ვერიფიკაციები</Link>.</>
  else if (card.organizer_status === 'REJECTED') text = 'განაცხადი უარყოფილია; ხელახლა მოთხოვნა უარიდან ერთი თვის შემდეგ შეუძლია.'
  else return null
  return (
    <section className="ua-panel" aria-labelledby="u-organizer">
      <h2 id="u-organizer">ორგანიზატორის სტატუსი <span className={`ua-badge ua-badge--${organizer ? 'info' : card.organizer_status === 'SUSPENDED' ? 'warning' : 'neutral'}`}>{status}</span></h2>
      <p className="ua-muted ua-small">{text}</p>
      {organizer && <div className="ua-actions">{button}</div>}
      {organizer && locked === 'self' && <p className="ua-hint">საკუთარ ანგარიშზე გამორთულია.</p>}
    </section>
  )
}

/** OneTimeSecret shows an operator-made TOTP key once: QR, grouped key, copy. Nothing is stored. */
function OneTimeSecret({ secret, who, onDone }: { secret: TOTPSecret; who: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard?.writeText(secret.secret).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  return (
    <section className="ua-panel" aria-labelledby="u-secret" style={{ borderColor: 'var(--color-warning)' }}>
      <h2 id="u-secret">TOTP გასაღები · {who}</h2>
      <Notice tone="warning" title="ნაჩვენებია მხოლოდ ერთხელ">
        გადაეცი მომხმარებელს პირადად ან სანდო არხით. არ შეინახო, არ გადაიღო ეკრანი და არ გაგზავნო ჩატში ან ელფოსტით. „დასრულება“ გასაღებს ამ გვერდიდანაც წაშლის.
      </Notice>
      <div className="ua-row-actions" style={{ alignItems: 'flex-start', gap: 24 }}>
        <TotpQR uri={secret.otpauth_uri} size={176} />
        <div className="ua-stack-4">
          <span className="ua-muted ua-small">ხელით ჩასაწერი გასაღები</span>
          <code className="ua-mono" style={{ fontSize: '1.1rem', letterSpacing: '0.04em' }}>{groupKey(secret.secret)}</code>
          <div className="ua-actions">
            <button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" onClick={copy}>{copied ? 'დაკოპირდა' : 'გასაღების კოპირება'}</button>
          </div>
          <p className="ua-hint">მომხმარებელი გასაღებს ავთენტიფიკატორ აპლიკაციაში დაამატებს და შემდეგ შესვლაზე კოდს შეიყვანს.</p>
        </div>
      </div>
      <div className="ua-actions">
        <button type="button" className="ua-btn ua-btn--primary" onClick={onDone}>დასრულება</button>
      </div>
    </section>
  )
}

function useAdminRead<T>(read: () => Promise<T>, deps: unknown[]): { data: T | null; error: string; retry: () => void } {
  const gw = useGateway()
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [n, setN] = useState(0)
  useEffect(() => {
    let live = true
    setData(null)
    setError('')
    read()
      .then((d) => live && setData(d))
      .catch((e) => live && setError(adminReadMessage(e instanceof AdminReadError ? e.code : 'ERROR')))
    return () => {
      live = false
    }
  }, [...deps, n]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => gw.on('ready', () => setN((x) => x + 1)), [gw])
  return { data, error, retry: () => setN((x) => x + 1) }
}

const stateBadge: Record<string, { label: string; tone: string }> = {
  SCHEDULED: { label: 'დაგეგმილი', tone: 'info ua-badge--hollow' },
  ACTIVE: { label: 'მოქმედებს', tone: 'danger' },
  EXPIRED: { label: 'ვადაგასული', tone: 'neutral' },
  REVOKED: { label: 'მოხსნილი', tone: 'neutral ua-badge--hollow' },
}

function Sanctions({ playerId }: { playerId: string }) {
  const gw = useGateway()
  const { data, error, retry } = useAdminRead<PlayerSanctions>(() => readPlayerSanctions(gw, playerId), [gw, playerId])
  const refOf = useAccountRefs((data?.entries ?? []).flatMap((e) => [e.revoked_by ?? '', e.restored_by ?? '']))
  return (
    <section className="ua-section">
      <div className="ua-section-head"><h2>სანქციები (Fair Play)</h2><span>ყველა, ახლიდან ძველისკენ</span></div>
      {error ? (
        <Notice tone="danger" title={error} action={<button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" onClick={retry}>თავიდან ცდა</button>} />
      ) : (
        <>
          {data && data.open_cases.length > 0 && (
            <Notice tone="info" title={`ღია საქმე, სადაც ბრალდებულია: ${data.open_cases.length}`}>
              {data.open_cases.map((c, i) => (
                <span key={c.case_id}>{i > 0 && ' · '}<Link to={`/admin/fairplay/case/${c.case_id}`}>{caseKindLabels[c.kind] ?? 'საქმე'} · {when(c.opened_at)}</Link></span>
              ))}
            </Notice>
          )}
          <div className="ua-scroll">
            <table className="ua-table" style={{ minWidth: 840 }}>
              <thead><tr><th scope="col">სანქცია</th><th scope="col">მდგომარეობა</th><th scope="col">ვადა</th><th scope="col">საქმე</th><th scope="col">ისტორია</th></tr></thead>
              <tbody>
                {data === null ? <SkeletonRows cols={5} rows={2} /> : data.entries.length === 0 ? (
                  <tr><td colSpan={5} className="ua-muted">სანქცია არ ჰქონია.</td></tr>
                ) : data.entries.map((e) => {
                  const b = stateBadge[e.state] ?? { label: e.state || '—', tone: 'neutral' }
                  return (
                    <tr key={e.sanction.sanction_id}>
                      <td>{scopeLabels[e.sanction.scope] ?? e.sanction.scope}</td>
                      <td><span className={`ua-badge ua-badge--${b.tone}`}>{b.label}</span></td>
                      <td className="ua-num ua-small">{when(e.sanction.starts_at)} – {when(e.sanction.ends_at)}</td>
                      <td>{e.sanction.case_id ? <Link to={`/admin/fairplay/case/${e.sanction.case_id}`}>{caseKindLabels[e.case_kind ?? ''] ?? 'საქმე'}</Link> : '—'}
                        {e.latest_decision_revision && e.decision_revision && e.latest_decision_revision > e.decision_revision
                          ? <div className="ua-hint">გადაწყვეტილება შეიცვალა (რედაქცია {e.latest_decision_revision})</div> : null}</td>
                      <td className="ua-small">
                        {e.revoked_at && <div>მოიხსნა {when(e.revoked_at)}{e.revoked_by && <> · <Actor actor={e.revoked_by} refOf={refOf} /></>}{e.revoke_reason && <> · {e.revoke_reason}</>}</div>}
                        {e.restored_at && <div>აღდგა {when(e.restored_at)}{e.restored_by && <> · <Actor actor={e.restored_by} refOf={refOf} /></>}{e.restore_reason && <> · {e.restore_reason}</>}</div>}
                        {!e.revoked_at && !e.restored_at && <span className="ua-muted">—</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {data?.truncated && <p className="ua-hint">ნაჩვენებია უახლესი 100.</p>}
        </>
      )}
    </section>
  )
}

function BlockList({ title, rows, other, empty }: { title: string; rows: BlockRow[]; other: (b: BlockRow) => string; empty: string }) {
  const refOf = useAccountRefs(rows.map(other))
  return (
    <div className="ua-stack-4">
      <h3 className="ua-small">{title} <span className="ua-muted">({rows.length})</span></h3>
      {rows.length === 0 ? <p className="ua-muted ua-small">{empty}</p> : (
        <ul className="ua-list">
          {rows.map((b) => {
            const id = other(b)
            const r = refOf(id)
            return (
              <li key={`${id}-${b.blocked_at ?? ''}`} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <span>
                  {!id ? <span className="ua-muted">—</span> : (
                    // The row's own handle/closed describe player_id; an Organizer is resolved through Identity.
                    <AccountName id={id} acct={r ?? (id === b.player_id && (b.closed || b.handle) ? { account_id: id, handle: b.handle, closed: !!b.closed } : r)} />
                  )}
                </span>
                <span className="ua-num ua-muted ua-small">{when(b.blocked_at)}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function Blocks({ playerId }: { playerId: string }) {
  const gw = useGateway()
  const { data, error, retry } = useAdminRead<PlayerBlocks>(() => readPlayerBlocks(gw, playerId), [gw, playerId])
  return (
    <section className="ua-section">
      <div className="ua-section-head"><h2>ბლოკები</h2><span>მოთამაშეებს შორის და ორგანიზატორის Challenger-ებზე</span></div>
      {error ? (
        <Notice tone="danger" title={error} action={<button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" onClick={retry}>თავიდან ცდა</button>} />
      ) : data === null ? (
        <div className="ua-panel" aria-busy="true"><span className="ua-skel" style={{ width: '40%' }} /><span className="ua-skel" style={{ width: '60%' }} /></div>
      ) : (
        <>
          {data.unavailable.length > 0 && (
            <Notice tone="warning" title="ნაწილი ვერ ჩაიტვირთა">{data.unavailable.map((s) => serviceLabels[s] ?? s).join(', ')} — სია შეიძლება არასრული იყოს.</Notice>
          )}
          <div className="ua-grid-2 ua-align-start">
            <div className="ua-panel">
              <BlockList title="დაბლოკა" rows={data.blockedByPlayer} other={(b) => b.player_id} empty="არავინ დაუბლოკავს." />
              <BlockList title="დაბლოკეს" rows={data.blockingPlayer} other={(b) => b.player_id} empty="არავის დაუბლოკავს." />
              {data.truncated && <p className="ua-hint">ნაჩვენებია უახლესი 200.</p>}
            </div>
            <div className="ua-panel">
              <BlockList title="ორგანიზატორებმა დაბლოკეს" rows={data.blockedByOrganizers} other={(b) => b.organizer_id ?? ''} empty="არცერთ ორგანიზატორს არ დაუბლოკავს." />
              <BlockList title="დაბლოკა, როგორც ორგანიზატორმა" rows={data.blocksMade} other={(b) => b.player_id} empty="ორგანიზატორის ბლოკი არ აქვს." />
            </div>
          </div>
        </>
      )}
    </section>
  )
}
