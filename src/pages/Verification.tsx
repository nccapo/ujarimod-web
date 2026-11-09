import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSession } from '../lib/session'
import {
  fideURLOK,
  maxSelfieBytes,
  selfieTypes,
  statusLabels,
  titles,
  verification,
  verificationError,
  type Mine,
  type Req,
} from '../lib/verification'

// Organizer status and FIDE-title requests (sporting-rules.md §9, §11).

const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('ka-GE', { dateStyle: 'medium' }) : '')

function Status({ r }: { r: Req | null }) {
  if (!r) return null
  return (
    <p className="notice">
      ბოლო განაცხადი ({day(r.submitted_at)}): <b>{statusLabels[r.status] ?? r.status}</b>
      {r.title ? ` · ${r.title}` : ''}
      {r.reason ? ` · ${r.reason}` : ''}
      {r.status === 'REJECTED' && r.reapply_after ? ` · ხელახლა შეგიძლია ${day(r.reapply_after)}-დან` : ''}
    </p>
  )
}

export function Verification() {
  const { me, token, reloadMe, logout } = useSession()
  const [mine, setMine] = useState<Mine | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setMine(await verification.mine(await token()))
    } catch (e) {
      setError(verificationError(e))
    }
  }, [token])
  useEffect(() => void load(), [load])

  if (error && !mine) return <p className="error">{error}</p>
  if (!mine || !me) return <p className="muted">იტვირთება…</p>
  const organizer = me.roles?.includes('organizer')
  const pending = me.roles_pending?.includes('organizer')
  return (
    <div className="verification">
      <h1>ვერიფიკაცია</h1>
      <section className="card">
        <h2>ორგანიზატორის სტატუსი</h2>
        <p className="muted small">ორგანიზატორი ატარებს Challenger ტურნირებს. ადმინისტრაცია განაცხადს 48 საათში განიხილავს; უარის შემთხვევაში ხელახლა განაცხადი ერთი თვის შემდეგ შეიძლება. პირადობის ფოტო საჭირო არ არის. დადასტურების შემდეგ, შემდეგი შესვლისას დააყენებ ორეტაპიან დაცვას (TOTP): ის ორგანიზატორისთვის სავალდებულოა.</p>
        {organizer && <p className="notice">ორგანიზატორის სტატუსი გაქვს.</p>}
        {pending && (
          <p className="notice">
            განაცხადი დადასტურდა. ორგანიზატორის შესაძლებლობები ჩაირთვება შემდეგი შესვლისას, ორეტაპიანი დაცვის (TOTP) დაყენების შემდეგ. მიმდინარე თამაშს ეს არ შეეხება.{' '}
            <button className="link" onClick={() => void logout()}>გასვლა და ხელახლა შესვლა</button>
          </p>
        )}
        {!organizer && !pending && <Status r={mine.organizer} />}
        {!organizer && !pending && mine.organizer?.status !== 'SUBMITTED' && (
          <OrganizerForm email={me.email} onDone={async () => { await load(); await reloadMe().catch(() => undefined) }} />
        )}
      </section>
      <section className="card">
        <h2>FIDE ტიტული</h2>
        {mine.current_title && (
          <p className="notice">დადასტურებული ტიტული: <b>{mine.current_title.title}</b> · <a href={mine.current_title.fide_url} target="_blank" rel="noreferrer">FIDE პროფილი</a></p>
        )}
        <Status r={mine.title} />
        {mine.title?.status !== 'SUBMITTED' && <TitleForm email={me.email} titled={!!mine.current_title} onDone={load} />}
      </section>
    </div>
  )
}

function OrganizerForm({ email, onDone }: { email: string; onDone: () => Promise<void> }) {
  const { token } = useSession()
  const [f, setF] = useState({ first_name: '', last_name: '', phone: '', email })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await verification.applyOrganizer(await token(), { ...f, first_name: f.first_name.trim(), last_name: f.last_name.trim(), phone: f.phone.trim(), email: f.email.trim() })
      await onDone()
    } catch (err) {
      setError(verificationError(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="narrow-form">
      <div className="row">
        <label>სახელი<input required maxLength={60} value={f.first_name} onChange={set('first_name')} /></label>
        <label>გვარი<input required maxLength={60} value={f.last_name} onChange={set('last_name')} /></label>
      </div>
      <label>ტელეფონი<input required type="tel" maxLength={20} placeholder="+995 5XX XX XX XX" value={f.phone} onChange={set('phone')} /></label>
      <label>ელფოსტა<input required type="email" maxLength={254} value={f.email} onChange={set('email')} /></label>
      <small>ტელეფონს და სახელს ხედავს მხოლოდ ადმინისტრაცია; პროფილზე არ ჩანს.</small>
      <button disabled={busy}>{busy ? 'იგზავნება…' : 'ორგანიზატორის სტატუსის მოთხოვნა'}</button>
      {error && <p className="error">{error}</p>}
    </form>
  )
}

function TitleForm({ email, titled, onDone }: { email: string; titled: boolean; onDone: () => Promise<void> }) {
  const { token } = useSession()
  const [f, setF] = useState({ first_name: '', last_name: '', email, fide_url: '', title: 'FM' })
  const [selfie, setSelfie] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!fideURLOK(f.fide_url)) return setError('FIDE ბმული ასე უნდა გამოიყურებოდეს: https://ratings.fide.com/profile/12345678')
    if (!titled) {
      if (!selfie) return setError('ატვირთე სელფი პირადობის დოკუმენტით.')
      if (!selfieTypes.includes(selfie.type)) return setError('ფოტო უნდა იყოს JPEG, PNG ან WebP.')
      if (selfie.size > maxSelfieBytes) return setError('ფოტო 5 მბ-ზე დიდია.')
    }
    setBusy(true)
    try {
      await verification.applyTitle(await token(), f, titled ? null : selfie)
      await onDone()
    } catch (err) {
      setError(verificationError(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="narrow-form">
      {titled && <p className="muted small">ტიტული შეიცვალა? საკმარისია ახალი FIDE ბმული და ტიტული — ფოტო აღარ არის საჭირო.</p>}
      <div className="row">
        <label>სახელი<input required maxLength={60} value={f.first_name} onChange={set('first_name')} /></label>
        <label>გვარი<input required maxLength={60} value={f.last_name} onChange={set('last_name')} /></label>
      </div>
      <label>ელფოსტა<input required type="email" maxLength={254} value={f.email} onChange={set('email')} /></label>
      <div className="row">
        <label>ტიტული
          <select value={f.title} onChange={set('title')}>
            {titles.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label>FIDE პროფილის ბმული<input required type="url" placeholder="https://ratings.fide.com/profile/…" value={f.fide_url} onChange={set('fide_url')} /></label>
      </div>
      {!titled && (
        <>
          <label>სელფი პირადობის დოკუმენტით<input type="file" accept={selfieTypes.join(',')} onChange={(e) => setSelfie(e.target.files?.[0] ?? null)} /></label>
          <small>ფოტოს ხედავს მხოლოდ ადმინისტრაცია და ის წაიშლება პასუხიდან 24 საათში — დადასტურების ან უარის შემთხვევაშიც. მაქს. 5 მბ.</small>
        </>
      )}
      <button disabled={busy}>{busy ? 'იგზავნება…' : 'ტიტულის მოთხოვნა'}</button>
      {error && <p className="error">{error}</p>}
    </form>
  )
}
