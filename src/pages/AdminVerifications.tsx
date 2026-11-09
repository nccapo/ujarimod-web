import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../lib/session'
import { verification, verificationError, type AdminReq, type Kind } from '../lib/verification'

// Admin review queue of Organizer and title requests (sporting-rules.md §9,
// §11: answer within 48 hours; the selfie is deleted after the answer).

const kinds: { key: Kind; label: string }[] = [
  { key: 'ORGANIZER', label: 'ორგანიზატორი' },
  { key: 'TITLE', label: 'FIDE ტიტული' },
]
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('ka-GE', { dateStyle: 'medium', timeStyle: 'short' }) : '')

export function AdminVerifications() {
  const { me, token } = useSession()
  const [kind, setKind] = useState<Kind>('ORGANIZER')
  const [list, setList] = useState<AdminReq[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      setList((await verification.queue(await token(), 'SUBMITTED', kind)).requests ?? [])
    } catch (e) {
      setError(verificationError(e))
    }
  }, [kind, token])
  useEffect(() => {
    setList(null)
    void load()
  }, [load])

  if (!me?.roles?.includes('admin')) return <p className="error">ეს გვერდი მხოლოდ ადმინისტრატორისთვისაა.</p>
  return (
    <div className="admin-verifications">
      <h1>ვერიფიკაციის განაცხადები</h1>
      <div className="toggle">
        {kinds.map((k) => <button key={k.key} className={kind === k.key ? 'on' : ''} onClick={() => setKind(k.key)}>{k.label}</button>)}
      </div>
      {error && <p className="error">{error}</p>}
      {list === null ? (
        <p className="muted">იტვირთება…</p>
      ) : list.length === 0 ? (
        <p className="muted">განსახილველი განაცხადი არ არის.</p>
      ) : (
        list.map((r) => <Review key={r.request_id} r={r} onDone={load} />)
      )}
      <SuspendOrganizer />
    </div>
  )
}

function Review({ r, onDone }: { r: AdminReq; onDone: () => Promise<void> }) {
  const { token } = useSession()
  const [reason, setReason] = useState('')
  const [photo, setPhoto] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // The object URL lives only while the card shows it.
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo) }, [photo])

  const show = async () => {
    setError('')
    try {
      setPhoto(URL.createObjectURL(await verification.evidence(await token(), r.request_id)))
    } catch (e) {
      setError(verificationError(e))
    }
  }
  const decide = async (d: 'APPROVE' | 'REJECT') => {
    if (d === 'REJECT' && !reason.trim()) return setError('უარის მიზეზი მიუთითე.')
    setBusy(true)
    setError('')
    try {
      await verification.decide(await token(), r.request_id, d, reason.trim(), r.version)
      if (photo) setPhoto('')
      await onDone()
    } catch (e) {
      setError(verificationError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="card review">
      <p>
        <b>{r.first_name} {r.last_name}</b> · <Link to={`/player/${r.handle}`}>@{r.handle}</Link> · <span className="muted">{when(r.submitted_at)}</span>
      </p>
      <p className="small">
        {r.email}{r.phone ? ` · ${r.phone}` : ''}
        {r.title ? <> · <b>{r.title}</b></> : null}
        {r.fide_url ? <> · <a href={r.fide_url} target="_blank" rel="noreferrer">FIDE პროფილი</a></> : null}
      </p>
      {r.has_evidence && (photo ? <img src={photo} alt="სელფი დოკუმენტით" style={{ maxWidth: '100%', maxHeight: 420 }} /> : <button className="secondary" onClick={() => void show()}>ფოტოს ნახვა</button>)}
      <label>მიზეზი / კომენტარი<input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      {r.kind === 'ORGANIZER' && <small>დადასტურების შემდეგ ორგანიზატორი შემდეგი შესვლისას დააყენებს ორეტაპიან დაცვას (TOTP).</small>}
      <div className="row">
        <button disabled={busy} onClick={() => void decide('APPROVE')}>დადასტურება</button>
        <button disabled={busy} className="danger" onClick={() => void decide('REJECT')}>უარყოფა</button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  )
}

function SuspendOrganizer() {
  const { token } = useSession()
  const [account, setAccount] = useState('')
  const [reason, setReason] = useState('')
  const [msg, setMsg] = useState('')
  const submit = async () => {
    if (!account.trim() || !reason.trim()) return setMsg('ანგარიშის id და მიზეზი საჭიროა.')
    if (!confirm('შევაჩეროთ ორგანიზატორის სტატუსი? მინიჭებული ქულები რჩება.')) return
    try {
      await verification.suspendOrganizer(await token(), account.trim(), reason.trim())
      setMsg('სტატუსი შეჩერდა.')
      setAccount('')
      setReason('')
    } catch (e) {
      setMsg(verificationError(e))
    }
  }
  return (
    <div className="card">
      <h2>ორგანიზატორის სტატუსის შეჩერება</h2>
      <div className="row">
        <label>ანგარიშის id<input value={account} onChange={(e) => setAccount(e.target.value)} /></label>
        <label>მიზეზი<input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      </div>
      <button className="danger" onClick={() => void submit()}>შეჩერება</button>
      {msg && <p className="muted">{msg}</p>}
    </div>
  )
}
