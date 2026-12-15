import { useCallback, useEffect, useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../lib/session'
import { type Columns } from '../lib/sort'
import { verification, verificationError, type AdminReq, type Kind } from '../lib/verification'
import { useCounts } from './AdminLayout'
import { deadlineLabel, remainingMs, tone } from './model'
import { SortNote, SortTh, useSort } from './Sort'
import { Confirm, Empty, Field, Notice, PageHead, SkeletonRows, Tabs, TextArea, useOnline, when } from './ui'

// Verification queue (sporting-rules.md §9, §11; bible admin-design-brief.md
// §5): answer within 48 hours; the title selfie is deleted after the answer.
// The list is on the left, the open application on the right.

const kinds: { key: Kind; label: string }[] = [
  { key: 'ORGANIZER', label: 'ორგანიზატორი' },
  { key: 'TITLE', label: 'FIDE ტიტული' },
]
const MaxReason = 500
/** QueueLimit is Identity's bound on the review queue (both kinds together). */
const QueueLimit = 100

type VCol = 'applicant' | 'submitted'
// The queue is oldest first (the 48-hour deadline); the time left follows the submission time, so it has no sort of its own.
const queueColumns: Columns<AdminReq, VCol> = {
  applicant: { label: 'განმცხადებელი', kind: 'text', get: (r) => `${r.first_name} ${r.last_name}` },
  submitted: { label: 'გაგზავნილია', kind: 'time', get: (r) => r.submitted_at },
}

export function Verifications() {
  const { token } = useSession()
  const { refresh, at } = useCounts()
  const [kind, setKind] = useState<Kind>('ORGANIZER')
  const [all, setAll] = useState<AdminReq[] | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState('')
  const [suspend, setSuspend] = useState(false)
  const [done, setDone] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const list = (await verification.queue(await token(), 'SUBMITTED')).requests ?? []
      list.sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))
      setAll(list)
    } catch (e) {
      setError(verificationError(e))
      setAll((a) => a ?? [])
    }
  }, [token])
  useEffect(() => { void load() }, [load])

  const list = (all ?? []).filter((r) => r.kind === kind)
  const current = list.find((r) => r.request_id === open) ?? list[0]
  const sorted = useSort(all && list, queueColumns, { key: 'submitted', dir: 'asc' })

  const decided = async (msg: string) => {
    setDone(msg)
    setOpen('')
    await load()
    refresh()
  }

  return (
    <>
      <PageHead crumbs={['ვერიფიკაციები']} title="ვერიფიკაციები"
        lead="ორგანიზატორისა და FIDE ტიტულის განაცხადები. პასუხი 48 საათში უნდა გაეცეს."
        action={<button type="button" className="ua-btn ua-btn--secondary" onClick={() => setSuspend(true)}>ორგანიზატორის სტატუსის შეჩერება</button>} />
      {done && <Notice tone="success" title={done} action={<button type="button" className="ua-btn ua-btn--text ua-btn--sm" onClick={() => setDone('')}>დახურვა</button>} />}
      {error && <Notice tone="danger" title="რიგი ვერ ჩაიტვირთა">{error}</Notice>}
      <Tabs label="განაცხადის სახე" value={kind} onChange={(k) => { setKind(k); setOpen('') }}
        tabs={kinds.map((k) => ({ ...k, count: all ? all.filter((r) => r.kind === k.key).length : undefined }))} />

      {all !== null && list.length === 0 ? (
        <Empty title="განსახილველი განაცხადი არ არის">ახალი განაცხადი აქ გამოჩნდება და მთავარ გვერდზეც დაითვლება.</Empty>
      ) : (
        <div className="ua-split">
          <div className="ua-scroll">
            <table className="ua-table">
              <thead>
                <tr><SortTh s={sorted} k="applicant" /><SortTh s={sorted} k="submitted" /><th scope="col">დარჩენილი დრო</th></tr>
              </thead>
              <tbody>
                {sorted.rows === null ? <SkeletonRows cols={3} /> : sorted.rows.map((r) => {
                  const left = remainingMs(r.submitted_at, at)
                  const selected = current?.request_id === r.request_id
                  return (
                    <tr key={r.request_id} className={selected ? 'is-selected' : ''} onClick={() => setOpen(r.request_id)}>
                      <td>
                        <button type="button" className="ua-rowlink" aria-current={selected} onClick={() => setOpen(r.request_id)}>
                          {r.first_name} {r.last_name}
                        </button>
                        <div className="ua-muted ua-small">@{r.handle}{r.title ? ` · ${r.title}` : ''}</div>
                      </td>
                      <td className="ua-num">{when(r.submitted_at)}</td>
                      <td><span className={`ua-badge ua-num ua-badge--${tone(left)}`}>{deadlineLabel(left)}</span></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <SortNote s={sorted} partial={(all?.length ?? 0) >= QueueLimit} />
          </div>
          {current && <Review key={current.request_id} r={current} onDone={decided} />}
        </div>
      )}
      {suspend && <SuspendOrganizer onClose={() => setSuspend(false)} onDone={(m) => { setSuspend(false); setDone(m) }} />}
    </>
  )
}

function Review({ r, onDone }: { r: AdminReq; onDone: (msg: string) => Promise<void> }) {
  const { token } = useSession()
  const online = useOnline()
  const [reason, setReason] = useState('')
  const [photo, setPhoto] = useState('')
  const [busy, setBusy] = useState<'' | 'APPROVE' | 'REJECT' | 'PHOTO'>('')
  const [error, setError] = useState('')

  // The object URL lives only while the panel shows it.
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo) }, [photo])

  const show = async () => {
    setError('')
    setBusy('PHOTO')
    try {
      setPhoto(URL.createObjectURL(await verification.evidence(await token(), r.request_id)))
    } catch (e) {
      setError(verificationError(e))
    } finally {
      setBusy('')
    }
  }
  const decide = async (d: 'APPROVE' | 'REJECT') => {
    if (d === 'REJECT' && !reason.trim()) return setError('უარის მიზეზი მიუთითე.')
    setBusy(d)
    setError('')
    try {
      await verification.decide(await token(), r.request_id, d, reason.trim(), r.version)
      if (photo) setPhoto('')
      await onDone(d === 'APPROVE' ? `@${r.handle}: განაცხადი დადასტურდა.` : `@${r.handle}: განაცხადი უარყოფილია.`)
    } catch (e) {
      setError(verificationError(e))
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="ua-panel" aria-label="განაცხადი">
      <div className="ua-stack-4">
        <span className="ua-muted ua-small">{r.kind === 'TITLE' ? 'FIDE ტიტული' : 'ორგანიზატორი'}</span>
        <h2>{r.first_name} {r.last_name}</h2>
        <Link to={`/player/${r.handle}`} className="ua-small">@{r.handle}</Link>
      </div>
      <dl className="ua-dl">
        <dt>ელფოსტა</dt><dd>{r.email}</dd>
        {r.phone && <><dt>ტელეფონი</dt><dd className="ua-num">{r.phone}</dd></>}
        {r.title && <><dt>ტიტული</dt><dd><strong>{r.title}</strong></dd></>}
        {r.fide_url && <><dt>FIDE</dt><dd><a href={r.fide_url} target="_blank" rel="noreferrer">პროფილი</a></dd></>}
        <dt>გაგზავნილია</dt><dd className="ua-num">{when(r.submitted_at)}</dd>
      </dl>
      {r.has_evidence && (
        <div className="ua-evidence">
          {photo
            ? <img src={photo} alt="სელფი დოკუმენტით" />
            : <button type="button" className="ua-btn ua-btn--secondary" disabled={busy !== ''} onClick={() => void show()}>
                {busy === 'PHOTO' && <span className="ua-spin" aria-hidden="true" />}ფოტოს ნახვა
              </button>}
          <p className="ua-hint">სელფი დოკუმენტით იშლება პასუხიდან 24 საათში.</p>
        </div>
      )}
      <TextArea label="მიზეზი / კომენტარი" value={reason} onChange={setReason} max={MaxReason} rows={3}
        hint="უარყოფისას სავალდებულოა; ჩაიწერება აუდიტში" />
      {r.kind === 'ORGANIZER' && <p className="ua-hint">დადასტურების შემდეგ ორგანიზატორი შემდეგი შესვლისას დააყენებს TOTP-ს.</p>}
      {error && <Notice tone="danger" title={error} />}
      <div className="ua-actions">
        <button type="button" className="ua-btn ua-btn--primary" disabled={busy !== '' || !online} onClick={() => void decide('APPROVE')}>
          {busy === 'APPROVE' && <span className="ua-spin" aria-hidden="true" />}დადასტურება
        </button>
        <button type="button" className="ua-btn ua-btn--secondary" disabled={busy !== '' || !online} onClick={() => void decide('REJECT')}>
          {busy === 'REJECT' && <span className="ua-spin" aria-hidden="true" />}უარყოფა
        </button>
      </div>
    </section>
  )
}

function SuspendOrganizer({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => void }) {
  const { token } = useSession()
  const id = useId()
  const [account, setAccount] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      await verification.suspendOrganizer(await token(), account.trim(), reason.trim())
      onDone('ორგანიზატორის სტატუსი შეჩერდა.')
    } catch (e) {
      setError(verificationError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Confirm title="ორგანიზატორის სტატუსის შეჩერება" confirmLabel="სტატუსის შეჩერება" busy={busy} error={error}
      canConfirm={!!account.trim() && !!reason.trim()} onConfirm={() => void submit()} onClose={onClose}>
      <p className="ua-muted ua-small">ორგანიზატორი ახალ Challenger-ს ვეღარ შექმნის. მინიჭებული ქულები რჩება. ქმედება აუდიტში ჩაიწერება.</p>
      <Field label="ანგარიშის ID" id={id} required>
        <input id={id} className="ua-input ua-mono" value={account} onChange={(e) => setAccount(e.target.value)} />
      </Field>
      <TextArea label="მიზეზი" value={reason} onChange={setReason} max={MaxReason} required rows={3} />
    </Confirm>
  )
}
