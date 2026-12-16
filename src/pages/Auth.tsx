import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ApiError, identity, type LoginOptions, type LoginStep, type TOTPSetup as Setup } from '../lib/identity'
import { fragment, groupKey, message, next, normalizeCode } from '../lib/login'
import { useSession } from '../lib/session'
import { TotpQR } from '../components/TotpQR'
import { BoardView } from '../lib/Ground'

// Passwordless login (owner decision 2026-11-03): an emailed code or magic
// link, or Google. The first login of an address asks for a handle (and,
// in the closed beta, an invitation code); an account with a role adds a
// TOTP code, and an Organizer without TOTP sets it up here.

function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'invalid_field' && e.fields) {
      if (e.fields.handle) return 'სახელი: 3–20 პატარა ლათინური ასო, ციფრი ან _ (ზოგი სახელი დაკავებულია სისტემისთვის).'
      if (e.fields.email) return 'ელფოსტის მისამართი არასწორია.'
      if (e.fields.display_name) return 'საჩვენებელი სახელი: მაქსიმუმ 40 სიმბოლო.'
    }
    return message(e.code)
  }
  return 'სერვერი მიუწვდომელია.'
}

/** useStep follows a login step: finishes the session or opens the next page. */
function useStep() {
  const { signIn } = useSession()
  const nav = useNavigate()
  return async (step: LoginStep) => {
    const n = next(step)
    if (n.kind === 'done' && step.status === 'signed_in') {
      await signIn(step)
      nav('/home', { replace: true })
    } else if (n.kind === 'signup') {
      nav('/login/signup', { replace: true, state: n })
    } else if (n.kind === 'totp') {
      nav('/login/totp', { replace: true, state: n })
    } else if (n.kind === 'totp_setup') {
      nav('/login/totp/setup', { replace: true, state: n })
    }
  }
}

function useOptions(): LoginOptions | null {
  const [opts, setOpts] = useState<LoginOptions | null>(null)
  useEffect(() => {
    identity
      .loginOptions()
      .then(setOpts)
      .catch(() => setOpts({ google: false, invite_only: false }))
  }, [])
  return opts
}

const codeInput = (code: string, setCode: (s: string) => void) => (
  <input
    inputMode="numeric"
    autoComplete="one-time-code"
    autoFocus
    required
    pattern="\d{6}"
    value={code}
    onChange={(e) => setCode(normalizeCode(e.target.value))}
  />
)

export function Login() {
  const { me } = useSession()
  const follow = useStep()
  const opts = useOptions()
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState(() => {
    const e = fragment(location.hash).error
    return e ? message(e) : ''
  })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (location.hash) history.replaceState(null, '', location.pathname)
  }, [])
  if (me) return <Navigate to="/home" replace />

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  const send = (address: string) =>
    run(async () => {
      await identity.requestCode(address)
      setSentTo(address.trim())
      setCode('')
    })
  const verify = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => follow(await identity.verifyCode(sentTo, code)))
  }

  if (sentTo)
    return (
      <form className="card narrow" onSubmit={verify}>
        <h1>შეიყვანე კოდი</h1>
        <p className="muted">
          6-ნიშნა კოდი და შესვლის ბმული გავაგზავნეთ მისამართზე <b>{sentTo}</b>. კოდი მოქმედებს 10 წუთი.
        </p>
        <label>
          კოდი
          {codeInput(code, setCode)}
        </label>
        {error && <p className="error">{error}</p>}
        <button disabled={busy || code.length !== 6}>შესვლა</button>
        <div className="row">
          <button type="button" className="link" disabled={busy} onClick={() => void send(sentTo)}>
            კოდის ხელახლა გაგზავნა
          </button>
          <button type="button" className="link" onClick={() => setSentTo('')}>
            სხვა ელფოსტა
          </button>
        </div>
      </form>
    )
  return (
    <div className="login-welcome">
      <section className="login-intro" aria-label="Chessing">
        <div className="login-board" aria-hidden="true">
          <BoardView fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" coordinates={false} animate={false} />
        </div>
        <div>
          <h2>ითამაშე ჭადრაკი Chessing-ზე</h2>
          <p>იპოვე მეტოქე, ითამაშე და თვალი ადევნე შენს შედეგებს.</p>
        </div>
      </section>
    <form
      className="card narrow"
      onSubmit={(e) => {
        e.preventDefault()
        void send(email)
      }}
    >
      <h1>შესვლა</h1>
      <p className="muted">პაროლი არ გჭირდება: ელფოსტაზე გამოგიგზავნით ერთჯერად კოდს. პირველი შესვლისას ანგარიში შეიქმნება.</p>
      <label>
        ელფოსტა
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <button disabled={busy}>კოდის მიღება</button>
      {opts?.google && (
        <a className="button secondary" href={identity.googleStartURL}>
          Google-ით შესვლა
        </a>
      )}
      {opts?.invite_only && <p className="muted">მიმდინარეობს დახურული ბეტა: ახალ ანგარიშს მოწვევის კოდი სჭირდება.</p>}
    </form>
    </div>
  )
}

/** LoginLink consumes the magic link from the login email (#token=…). */
export function LoginLink() {
  const follow = useStep()
  const [error, setError] = useState('')
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return // a link works once; StrictMode runs effects twice
    started.current = true
    const token = fragment(location.hash).token
    history.replaceState(null, '', location.pathname) // the token never stays in the address bar
    if (!token) {
      setError(message('invalid_code'))
      return
    }
    identity
      .verifyLink(token)
      .then(follow)
      .catch((e) => setError(errorText(e)))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="card narrow">
      <h1>შესვლა</h1>
      {error ? <p className="error">{error}</p> : <p>ვამოწმებთ ბმულს…</p>}
      {error && (
        <Link className="button" to="/login">
          თავიდან
        </Link>
      )}
    </div>
  )
}

type Ticket = { ticket: string; email?: string; inviteRequired?: boolean }

/** useTicket takes the step's ticket from router state or, after Google, from the fragment. */
function useTicket(): Ticket | null {
  const state = useLocation().state as Ticket | null
  const [t] = useState<Ticket | null>(() => {
    if (state?.ticket) return state
    const f = fragment(location.hash)
    return f.ticket ? { ticket: f.ticket, email: f.email, inviteRequired: f.invite === '1' } : null
  })
  useEffect(() => {
    if (location.hash) history.replaceState(null, '', location.pathname)
  }, [])
  return t
}

/** Signup is the first login of an address: choose a handle. */
export function Signup() {
  const follow = useStep()
  const t = useTicket()
  const [form, setForm] = useState({ handle: '', displayName: '', invite: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (!t) return <Navigate to="/login" replace />
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await follow(await identity.signup(t.ticket, form.handle, form.displayName || form.handle, form.invite))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="card narrow" onSubmit={submit}>
      <h1>მოგესალმებით!</h1>
      <p className="muted">
        {t.email ? (
          <>
            ანგარიში შეიქმნება მისამართისთვის <b>{t.email}</b>.
          </>
        ) : (
          'ანგარიში ახლა შეიქმნება.'
        )}{' '}
        აირჩიე სახელი, რომლითაც სხვები დაგინახავენ.
      </p>
      <label>
        მომხმარებლის სახელი
        <input required autoFocus minLength={3} maxLength={20} pattern="[a-z0-9_]+" value={form.handle} onChange={(e) => setForm((f) => ({ ...f, handle: e.target.value.toLowerCase() }))} />
        <small>3–20 პატარა ლათინური ასო, ციფრი ან _</small>
      </label>
      <label>
        საჩვენებელი სახელი
        <input maxLength={40} value={form.displayName} onChange={set('displayName')} placeholder="სურვილისამებრ" />
      </label>
      {t.inviteRequired && (
        <label>
          მოწვევის კოდი
          <input required autoComplete="off" value={form.invite} onChange={set('invite')} placeholder="XXXX-XXXX-XXXX-XXXX" />
        </label>
      )}
      {error && <p className="error">{error}</p>}
      <button disabled={busy}>ანგარიშის შექმნა</button>
    </form>
  )
}

/** TOTP is the second factor of an account with a role. */
export function TOTP() {
  const follow = useStep()
  const t = useTicket()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (!t) return <Navigate to="/login" replace />
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await follow(await identity.verifyTOTP(t.ticket, code))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="card narrow" onSubmit={submit}>
      <h1>დამატებითი დაცვა</h1>
      <p className="muted">შეიყვანე ავთენტიფიკატორი აპლიკაციის 6-ნიშნა კოდი.</p>
      <label>
        კოდი
        {codeInput(code, setCode)}
      </label>
      {error && <p className="error">{error}</p>}
      <button disabled={busy || code.length !== 6}>დადასტურება</button>
    </form>
  )
}

/** TOTPSetupPage is an Organizer's first TOTP enrollment during login. */
export function TOTPSetupPage() {
  const follow = useStep()
  const t = useTicket()
  const [setup, setSetup] = useState<Setup | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [expired, setExpired] = useState(false)
  const [busy, setBusy] = useState(false)
  const ticket = t?.ticket
  useEffect(() => {
    if (!ticket) return
    identity
      .beginTOTPSetup(ticket)
      .then(setSetup)
      .catch((e) => {
        setExpired(e instanceof ApiError && e.code === 'invalid_ticket')
        setError(errorText(e))
      })
  }, [ticket])
  if (!t) return <Navigate to="/login" replace />
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await follow(await identity.confirmTOTPSetup(t.ticket, code))
    } catch (err) {
      if (err instanceof ApiError && err.code === 'invalid_ticket') {
        setExpired(true)
        setError('ცდები ამოიწურა ან ვადა გავიდა. შედი თავიდან: მიიღებ ახალ გასაღებს. ძველი ჩანაწერი აპლიკაციიდან წაშალე.')
      } else if (err instanceof ApiError && err.code === 'invalid_code') {
        setError('კოდი არასწორია. შეამოწმე, სწორად ჩაწერე თუ არა გასაღები და სწორია თუ არა ტელეფონის საათი.')
      } else {
        setError(errorText(err))
      }
      setCode('')
    } finally {
      setBusy(false)
    }
  }
  if (expired)
    return (
      <div className="card narrow">
        <h1>ორეტაპიანი დაცვა</h1>
        <p className="error">{error}</p>
        <Link className="button" to="/login">
          თავიდან
        </Link>
      </div>
    )
  return (
    <form className="card narrow" onSubmit={submit}>
      <h1>დააყენე ორეტაპიანი დაცვა</h1>
      <p className="muted">ორგანიზატორის ანგარიშს ჭირდება ორეტაპიანი დაცვა (TOTP). ამის შემდეგ ყოველ შესვლაზე ელფოსტის გარდა აპლიკაციის კოდსაც შეიყვან.</p>
      {setup ? (
        <>
          <p>
            1. გახსენი ავთენტიფიკატორი აპლიკაცია (მაგალითად, Google Authenticator) და დაასკანერე ეს QR კოდი:
          </p>
          <p className="totp-qr-wrap">
            <TotpQR uri={setup.otpauth_uri} />
          </p>
          <p className="muted small">ვერ ასკანერებ? დაამატე ანგარიში ხელით, ამ გასაღებით:</p>
          <p className="notice">
            <code>{groupKey(setup.secret)}</code>
          </p>
          <p className="muted small">
            აპლიკაცია ამავე მოწყობილობაზეა? <a href={setup.otpauth_uri}>გახსენი ბმულით</a>. QR კოდი და გასაღები არავის გაუზიარო.
          </p>
          <label>
            2. შეიყვანე აპლიკაციის 6-ნიშნა კოდი
            {codeInput(code, setCode)}
          </label>
          {error && <p className="error">{error}</p>}
          <button disabled={busy || code.length !== 6}>დადასტურება და შესვლა</button>
        </>
      ) : error ? (
        <p className="error">{error}</p>
      ) : (
        <p>იტვირთება…</p>
      )}
    </form>
  )
}

/** GoogleDone finishes a Google sign-in: Identity has set the refresh cookie. */
export function GoogleDone() {
  const { resume } = useSession()
  const nav = useNavigate()
  const [error, setError] = useState('')
  useEffect(() => {
    resume()
      .then(() => nav('/home', { replace: true }))
      .catch((e) => setError(errorText(e)))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="card narrow">
      <h1>შესვლა</h1>
      {error ? <p className="error">{error}</p> : <p>შესვლა…</p>}
      {error && (
        <Link className="button" to="/login">
          თავიდან
        </Link>
      )}
    </div>
  )
}

/** VerifyEmail consumes a verification link sent before passwordless login (#token=…). */
export function VerifyEmail() {
  const { me, reloadMe } = useSession()
  const [state, setState] = useState<'working' | 'ok' | 'failed'>('working')
  const [error, setError] = useState('')
  useEffect(() => {
    const token = fragment(location.hash).token
    history.replaceState(null, '', location.pathname) // the token never stays in the address bar
    if (!token) {
      setState('failed')
      setError(message('invalid_or_expired'))
      return
    }
    identity
      .verifyEmail(token)
      .then(() => setState('ok'))
      .catch((e) => {
        setState('failed')
        setError(e instanceof ApiError && e.code === 'invalid_or_expired' ? message(e.code) : errorText(e))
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
      <Link className="button" to={me ? '/home' : '/login'}>
        გაგრძელება
      </Link>
    </div>
  )
}
