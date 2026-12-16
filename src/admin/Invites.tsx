import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { reasonOK } from '../lib/accounts'
import { ApiError } from '../lib/identity'
import {
  DefaultExpiryHours,
  expiryChoices,
  inviteError,
  invites,
  inviteStatusLabels,
  inviteTabs,
  MaxReason,
  MaxUses,
  NoteMax,
  noteOK,
  revocable,
  tabOf,
  usesOK,
  usesText,
  type CreatedInvite,
  type Invite,
} from '../lib/invites'
import { useSession } from '../lib/session'
import { type Columns } from '../lib/sort'
import { Actor } from './people'
import { useAccountRefs } from './refs'
import { SortNote, SortTh, useSort } from './Sort'
import { Confirm, Empty, Field, Notice, PageHead, SkeletonRows, Tabs, TextArea, when } from './ui'

// Invitations (admin plan Phase 2, item 1): the closed beta is invite-only
// (launch-scope.md §3 release 1), and until now codes came only from the
// operator CLI. Identity's admin HTTP lists, creates and revokes them; each
// change needs a reason and is audited (invite-created, invite-revoked). The
// code is shown once, right after creation, and lives only in this page's
// state: Identity keeps its digest, so a lost code is revoked and replaced.

type Msg = { tone: 'success' | 'warning'; text: string }

function StatusBadge({ i }: { i: Invite }) {
  const s = inviteStatusLabels[i.status] ?? { label: i.status, tone: 'neutral' }
  return <span className={`ua-badge ua-badge--${s.tone}`}>{s.label}</span>
}

type ICol = 'note' | 'status' | 'uses' | 'expires' | 'created'
// Identity lists invites newest first, a page at a time; sorting covers the loaded pages.
const inviteColumns: Columns<Invite, ICol> = {
  note: { label: 'ვისთვის', kind: 'text', get: (i) => i.note },
  status: { label: 'სტატუსი', kind: 'text', get: (i) => inviteStatusLabels[i.status]?.label ?? i.status },
  uses: { label: 'გამოყენება', kind: 'number', get: (i) => i.uses },
  // No expiry sorts last, like an empty cell.
  expires: { label: 'ვადა', kind: 'time', first: 'asc', get: (i) => i.expires_at },
  created: { label: 'შეიქმნა', kind: 'time', get: (i) => i.created_at },
}

export function Invites() {
  const { token } = useSession()
  const [params, setParams] = useSearchParams()
  const tab = tabOf(params.get('status'))
  const [rows, setRows] = useState<Invite[] | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<CreatedInvite | null>(null)
  const [target, setTarget] = useState<Invite | null>(null)
  const [msg, setMsg] = useState<Msg | null>(null)
  // A reply for a tab the admin already left is dropped.
  const seq = useRef(0)
  const refOf = useAccountRefs((rows ?? []).map((r) => r.created_by))

  const load = useCallback(async () => {
    const n = ++seq.current
    setError('')
    setRows(null)
    setCursor(null)
    try {
      const page = await invites.list(await token(), tab)
      if (n !== seq.current) return
      setRows(page.invites)
      setCursor(page.next_cursor)
    } catch (e) {
      if (n !== seq.current) return
      setError(inviteError(e))
      setRows([])
    }
  }, [tab, token])
  useEffect(() => { void load() }, [load])

  const loadMore = async () => {
    if (!cursor) return
    const n = seq.current
    setMore(true)
    try {
      const page = await invites.list(await token(), tab, cursor)
      if (n !== seq.current) return
      setRows((prev) => {
        const seen = new Set((prev ?? []).map((r) => r.invite_id))
        return [...(prev ?? []), ...page.invites.filter((r) => !seen.has(r.invite_id))]
      })
      setCursor(page.next_cursor)
    } catch (e) {
      if (n === seq.current) setError(inviteError(e))
    } finally {
      setMore(false)
    }
  }

  const choose = (k: typeof tab) => setParams(k === 'ACTIVE' ? {} : { status: k || 'all' })

  const onCreated = (r: CreatedInvite) => {
    setCreating(false)
    setCreated(r)
    setMsg(null)
    if (tab === 'ACTIVE' || tab === '') setRows((prev) => [r.invite, ...(prev ?? []).filter((x) => x.invite_id !== r.invite.invite_id)])
  }

  const onRevoked = (changed: boolean, inv: Invite) => {
    setTarget(null)
    setMsg(changed
      ? { tone: 'success', text: `მოწვევა გაუქმდა: ${inv.note}` }
      : { tone: 'warning', text: `მოწვევა უკვე გაუქმებული იყო: ${inv.note}` })
    setRows((prev) => (prev ?? []).flatMap((x) => {
      if (x.invite_id !== inv.invite_id) return [x]
      return tab === '' || tab === inv.status ? [inv] : []
    }))
  }

  const sorted = useSort(rows, inviteColumns, { key: 'created', dir: 'desc' })
  return (
    <>
      <PageHead crumbs={['მოწვევები']} title="მოწვევები"
        lead="დახურულ ბეტაზე ახალი ანგარიში მხოლოდ მოწვევის კოდით იქმნება. კოდი ერთხელ ჩანს — შექმნისთანავე გადაეცი ადრესატს."
        action={!creating && (
          <button type="button" className="ua-btn ua-btn--primary" onClick={() => { setCreating(true); setCreated(null) }}>ახალი მოწვევა</button>
        )} />
      {created && <OneTimeCode created={created} onDone={() => setCreated(null)} />}
      {creating && <CreateInvite onClose={() => setCreating(false)} onCreated={onCreated} />}
      {msg && <Notice tone={msg.tone} title={msg.text} action={<button type="button" className="ua-btn ua-btn--text ua-btn--sm" onClick={() => setMsg(null)}>დახურვა</button>} />}

      <Tabs label="მოწვევის სტატუსი" tabs={inviteTabs} value={tab} onChange={choose} />
      {error && <Notice tone="danger" title="სია ვერ ჩაიტვირთა" action={<button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" onClick={() => void load()}>თავიდან ცდა</button>}>{error}</Notice>}
      {rows !== null && rows.length === 0 && !error ? (
        <Empty title={tab === 'ACTIVE' ? 'აქტიური მოწვევა არ არის' : 'ამ სტატუსით მოწვევა არ არის'}>
          {tab === 'ACTIVE' ? 'ახალი კოდი „ახალი მოწვევით“ შექმენი.' : null}
        </Empty>
      ) : (
        <div className="ua-scroll">
          <table className="ua-table" style={{ minWidth: 960 }}>
            <thead>
              <tr>
                <SortTh s={sorted} k="note" /><SortTh s={sorted} k="status" /><SortTh s={sorted} k="uses" /><SortTh s={sorted} k="expires" />
                <SortTh s={sorted} k="created" /><th scope="col">შექმნა</th><th scope="col"><span className="ua-visually-hidden">ქმედება</span></th>
              </tr>
            </thead>
            <tbody>
              {sorted.rows === null ? <SkeletonRows cols={7} /> : sorted.rows.map((i) => (
                <tr key={i.invite_id}>
                  <td style={{ maxWidth: 320, overflowWrap: 'anywhere' }}>{i.note}</td>
                  <td>
                    <StatusBadge i={i} />
                    {i.revoked_at && <div className="ua-muted ua-small ua-num">{when(i.revoked_at)}</div>}
                  </td>
                  <td className="ua-num">{usesText(i)}</td>
                  <td className="ua-num">{i.expires_at ? when(i.expires_at) : <span className="ua-muted">უვადო</span>}</td>
                  <td className="ua-num">{when(i.created_at)}</td>
                  <td><Actor actor={i.created_by} refOf={refOf} /></td>
                  <td>
                    {revocable(i) && (
                      <button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" onClick={() => setTarget(i)}>გაუქმება</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <SortNote s={sorted} partial={!!cursor} />
      {cursor && rows !== null && (
        <div className="ua-actions">
          <button type="button" className="ua-btn ua-btn--secondary" disabled={more} onClick={() => void loadMore()}>
            {more && <span className="ua-spin" aria-hidden="true" />}მეტის ჩატვირთვა
          </button>
        </div>
      )}
      <p className="ua-hint">დრო Asia/Tbilisi-ით. კოდი სიაში არ ჩანს: Identity მხოლოდ მის ანაბეჭდს ინახავს. CLI-ით შექმნილი მოწვევებიც აქ ჩანს.</p>
      {target && <RevokeInvite invite={target} onClose={() => setTarget(null)} onDone={onRevoked} onGone={() => { setTarget(null); void load() }} />}
    </>
  )
}

function CreateInvite({ onClose, onCreated }: { onClose: () => void; onCreated: (r: CreatedInvite) => void }) {
  const { token } = useSession()
  const ids = { note: useId(), uses: useId(), expiry: useId() }
  const [note, setNote] = useState('')
  const [uses, setUses] = useState('1')
  const [expiry, setExpiry] = useState(DefaultExpiryHours)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = noteOK(note) && usesOK(uses) && reasonOK(reason)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setError('')
    try {
      onCreated(await invites.create(await token(), { note, reason, max_uses: Number(uses), expires_in_hours: expiry }))
    } catch (err) {
      setError(inviteError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="ua-panel" onSubmit={(e) => void submit(e)} aria-labelledby="inv-new">
      <h2 id="inv-new">ახალი მოწვევა</h2>
      <Field label="ვისთვისაა" id={ids.note} required hint={`სახელი ან კლუბი — სიაში ჩანს. ${[...note.trim()].length} / ${NoteMax}`}>
        <input id={ids.note} className="ua-input" maxLength={NoteMax} autoComplete="off" value={note}
          placeholder="მაგ. ნინო ბერიძე, ქუთაისის კლუბი" onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="ua-grid-2">
        <Field label="რამდენი რეგისტრაცია" id={ids.uses} required hint={usesOK(uses) ? 'ერთი კოდით ამდენი ანგარიში შეიქმნება.' : `1-დან ${MaxUses}-მდე.`}>
          <input id={ids.uses} className="ua-input ua-num" type="number" inputMode="numeric" min={1} max={MaxUses} step={1}
            value={uses} onChange={(e) => setUses(e.target.value)} />
        </Field>
        <Field label="ვადა" id={ids.expiry} required hint="შექმნიდან. ვადის გასვლის შემდეგ კოდი აღარ მუშაობს.">
          <select id={ids.expiry} className="ua-select" value={expiry} onChange={(e) => setExpiry(Number(e.target.value))}>
            {expiryChoices.map((c) => <option key={c.hours} value={c.hours}>{c.label}</option>)}
          </select>
        </Field>
      </div>
      <TextArea label="მიზეზი" value={reason} onChange={setReason} max={MaxReason} required rows={2} hint="აუდიტში ჩაიწერება." />
      {error && <Notice tone="danger" title={error} />}
      <div className="ua-actions">
        <button type="button" className="ua-btn ua-btn--secondary" disabled={busy} onClick={onClose}>დახურვა</button>
        <button type="submit" className="ua-btn ua-btn--primary" disabled={!ready || busy} aria-busy={busy}>
          {busy && <span className="ua-spin" aria-hidden="true" />}მოწვევის შექმნა
        </button>
      </div>
    </form>
  )
}

/** OneTimeCode shows a new invitation code once, with a copy button. Nothing is stored. */
function OneTimeCode({ created, onDone }: { created: CreatedInvite; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  const { code, invite } = created
  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  return (
    <section className="ua-panel" aria-labelledby="inv-code" style={{ borderColor: 'var(--color-warning)' }}>
      <h2 id="inv-code">მოწვევის კოდი · {invite.note}</h2>
      <Notice tone="warning" title="ნაჩვენებია მხოლოდ ერთხელ">
        გადაეცი მხოლოდ ადრესატს. კოდი სხვაგან არ ინახება: თუ დაიკარგა, გააუქმე და შექმენი ახალი. „დასრულება“ კოდს ამ გვერდიდანაც წაშლის.
      </Notice>
      <div className="ua-stack-4">
        <code className="ua-mono" style={{ fontSize: '1.4rem', letterSpacing: '0.06em' }} aria-label="მოწვევის კოდი">{code}</code>
        <dl className="ua-dl">
          <dt>რეგისტრაცია</dt><dd className="ua-num">{invite.max_uses}</dd>
          <dt>ვადა</dt><dd className="ua-num">{invite.expires_at ? when(invite.expires_at) : 'უვადო'}</dd>
        </dl>
        <p className="ua-hint">ადრესატი კოდს რეგისტრაციისას, მეტსახელის ნაბიჯზე შეიყვანს.</p>
      </div>
      <div className="ua-actions">
        <button type="button" className="ua-btn ua-btn--secondary" onClick={copy}>{copied ? 'დაკოპირდა' : 'კოდის კოპირება'}</button>
        <button type="button" className="ua-btn ua-btn--primary" onClick={onDone}>დასრულება</button>
      </div>
    </section>
  )
}

function RevokeInvite({ invite, onClose, onDone, onGone }: {
  invite: Invite
  onClose: () => void
  onDone: (changed: boolean, inv: Invite) => void
  onGone: () => void
}) {
  const { token } = useSession()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const confirm = async () => {
    setBusy(true)
    setError('')
    try {
      const r = await invites.revoke(await token(), invite.invite_id, reason)
      onDone(r.changed, r.invite)
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.code === 'not_found') return onGone()
      setError(inviteError(e))
    }
  }
  return (
    <Confirm title="მოწვევის გაუქმება" confirmLabel="მოწვევის გაუქმება" subject={invite.note}
      busy={busy} canConfirm={reasonOK(reason)} error={error} onConfirm={() => void confirm()} onClose={onClose}>
      <p className="ua-small">კოდით ვეღარავინ დარეგისტრირდება. უკვე შექმნილი ანგარიშები ({invite.uses}) რჩება.</p>
      <TextArea label="მიზეზი" value={reason} onChange={setReason} max={MaxReason} required rows={3} hint="აუდიტში ჩაიწერება." />
    </Confirm>
  )
}
