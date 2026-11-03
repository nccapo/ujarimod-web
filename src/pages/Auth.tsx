import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ApiError, identity } from '../lib/identity'
import { useSession } from '../lib/session'

const errors: Record<string, string> = {
  invalid_credentials: 'ელფოსტა ან პაროლი არასწორია.',
  account_restricted: 'ანგარიში შეზღუდულია.',
  handle_taken: 'ეს სახელი უკვე დაკავებულია.',
  rate_limited: 'ძალიან ბევრი ცდა. სცადე ცოტა ხანში.',
  invalid_or_expired: 'ბმული არასწორია ან ვადა გაუვიდა.',
}

function message(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.fields) return Object.entries(e.fields).map(([f, r]) => `${f}: ${r}`).join(', ')
    return errors[e.code] ?? `შეცდომა: ${e.code}`
  }
  return 'სერვერი მიუწვდომელია.'
}

export function Login() {
  const { me, login } = useSession()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (me) return <Navigate to="/play" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await login(email, password)
      nav('/play')
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="card narrow" onSubmit={submit}>
      <h1>შესვლა</h1>
      <label>
        ელფოსტა
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label>
        პაროლი
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <button disabled={busy}>შესვლა</button>
      <p className="muted">
        ანგარიში არ გაქვს? <Link to="/register">რეგისტრაცია</Link>
      </p>
    </form>
  )
}

export function Register() {
  const { me } = useSession()
  const [form, setForm] = useState({ email: '', password: '', handle: '', displayName: '' })
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  if (me) return <Navigate to="/play" replace />
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await identity.register(form.email, form.password, form.handle, form.displayName || form.handle)
      setDone(true)
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  if (done)
    return (
      <div className="card narrow">
        <h1>თითქმის მზადაა</h1>
        <p>დადასტურების ბმული გამოგიგზავნეთ ელფოსტაზე. ამასობაში შეგიძლია შეხვიდე და ითამაშო.</p>
        <Link className="button" to="/login">შესვლა</Link>
      </div>
    )
  return (
    <form className="card narrow" onSubmit={submit}>
      <h1>რეგისტრაცია</h1>
      <label>
        ელფოსტა
        <input type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
      </label>
      <label>
        მომხმარებლის სახელი
        <input required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" value={form.handle} onChange={set('handle')} />
        <small>3–20 ლათინური ასო, ციფრი ან _</small>
      </label>
      <label>
        საჩვენებელი სახელი
        <input maxLength={40} value={form.displayName} onChange={set('displayName')} placeholder="სურვილისამებრ" />
      </label>
      <label>
        პაროლი
        <input type="password" autoComplete="new-password" required minLength={10} value={form.password} onChange={set('password')} />
        <small>მინიმუმ 10 სიმბოლო</small>
      </label>
      {error && <p className="error">{error}</p>}
      <button disabled={busy}>ანგარიშის შექმნა</button>
      <p className="muted">
        უკვე გაქვს ანგარიში? <Link to="/login">შესვლა</Link>
      </p>
    </form>
  )
}

/** VerifyEmail consumes the link from the verification email (#token=…). */
export function VerifyEmail() {
  const { me, reloadMe } = useSession()
  const [state, setState] = useState<'working' | 'ok' | 'failed'>('working')
  const [error, setError] = useState('')
  useEffect(() => {
    const token = new URLSearchParams(location.hash.slice(1)).get('token')
    history.replaceState(null, '', location.pathname) // the token never stays in the address bar
    if (!token) {
      setState('failed')
      setError(errors.invalid_or_expired)
      return
    }
    identity
      .verifyEmail(token)
      .then(() => setState('ok'))
      .catch((e) => {
        setState('failed')
        setError(message(e))
      })
  }, [])
  useEffect(() => {
    if (state === 'ok' && me) void reloadMe()
  }, [state]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="card narrow">
      <h1>ელფოსტის დადასტურება</h1>
      {state === 'working' && <p>ვამოწმებთ…</p>}
      {state === 'ok' && <p>ელფოსტა დადასტურდა. მადლობა!</p>}
      {state === 'failed' && <p className="error">{error}</p>}
      <Link className="button" to={me ? '/play' : '/login'}>გაგრძელება</Link>
    </div>
  )
}
