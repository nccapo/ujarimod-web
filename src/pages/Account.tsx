import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { closure, closureError, confirmPhraseOK, type ClosureChallenge, type ClosureFailure } from '../lib/accounts'
import { DELETED_LABEL } from '../lib/deleted'
import { normalizeCode } from '../lib/login'
import { date } from '../lib/labels'
import { useSession } from '../lib/session'

// Account settings (/account): the signed-in player's account and the
// self-service closure (OPEN-I05, owner decision 2026-12-14: immediate and
// final). A closure code is emailed like a login code (6 digits, 10 minutes,
// 5 attempts); the player types it and their handle to confirm. Identity
// clears the refresh cookie; this tab then signs out and shows /account/closed.

export function Account() {
  const { me } = useSession()
  if (!me) return null
  return (
    <div className="account">
      <h1>ანგარიში</h1>
      <section className="card">
        <dl className="account-facts">
          <dt>მეტსახელი</dt><dd><Link to={`/player/${me.handle}`}>{me.handle}</Link></dd>
          {me.display_name && <><dt>სახელი</dt><dd>{me.display_name}</dd></>}
          <dt>ელფოსტა</dt><dd>{me.email} <span className="muted small">· {me.email_verified ? 'დადასტურებული' : 'დაუდასტურებელი'}</span></dd>
          {me.created_at && <><dt>შეიქმნა</dt><dd>{date(me.created_at, true)}</dd></>}
        </dl>
        <p className="muted small">
          სხვა პარამეტრები (თემა, ფიგურები, დაფა) — მენიუს ქვედა კუთხეში, ⚙️ ღილაკით. <Link to="/blocks">დაბლოკილი მოთამაშეები</Link> · <Link to="/verification">ვერიფიკაცია</Link>
        </p>
      </section>
      <CloseAccount handle={me.handle} />
    </div>
  )
}

type Step = { kind: 'intro' } | { kind: 'code'; challenge: ClosureChallenge }

function CloseAccount({ handle }: { handle: string }) {
  const { token, logout } = useSession()
  const nav = useNavigate()
  const ids = { code: useId(), phrase: useId(), ack: useId() }
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>({ kind: 'intro' })
  const [ack, setAck] = useState(false)
  const [code, setCode] = useState('')
  const [phrase, setPhrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<ClosureFailure | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (step.kind !== 'code') return
    const t = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(t)
  }, [step.kind])

  const requestCode = async () => {
    setBusy(true)
    setFail(null)
    try {
      const challenge = await closure.requestCode(await token())
      setStep({ kind: 'code', challenge })
      setCode('')
      setNow(Date.now())
    } catch (e) {
      setFail(closureError(e))
    } finally {
      setBusy(false)
    }
  }

  const confirm = async (e: FormEvent) => {
    e.preventDefault()
    if (step.kind !== 'code') return
    setBusy(true)
    setFail(null)
    try {
      await closure.confirm(await token(), step.challenge.challenge_id, code)
      // Identity has closed the account and cleared the refresh cookie.
      nav('/account/closed', { replace: true })
      await logout()
    } catch (err) {
      const f = closureError(err)
      setFail(f)
      setCode('')
      if (f.restart) setStep({ kind: 'intro' })
      setBusy(false)
    }
  }

  const expired = step.kind === 'code' && Date.parse(step.challenge.expires_at) <= now
  const ready = code.length === 6 && confirmPhraseOK(phrase, handle) && !expired

  return (
    <section className="card danger-zone" aria-labelledby="close-h">
      <h2 id="close-h">ანგარიშის დახურვა</h2>
      <p>ანგარიშის დახურვა <b>საბოლოოა და შეუქცევადი</b>. აღდგენა შეუძლებელია.</p>
      {!open ? (
        <button className="secondary" onClick={() => setOpen(true)}>რა მოხდება დახურვისას?</button>
      ) : (
        <>
          <ul className="close-list">
            <li>მაშინვე წაიშლება: ელფოსტა, Google-ის მიბმა, ორეტაპიანი დაცვა (TOTP), სახელი და ვერიფიკაციის დოკუმენტები. ყველა მოწყობილობიდან გამოხვალ.</li>
            <li>პარტიები, რეიტინგები და ტურნირის ცხრილები რჩება, მაგრამ შენი მეტსახელის ნაცვლად ეწერება „{DELETED_LABEL}“. პროფილის გვერდი აღარ იქნება.</li>
            <li>მეტსახელი <b>{handle}</b> აღარავის მიეცემა — არც შენ.</li>
            <li>იმავე ელფოსტით მოგვიანებით შეგიძლია ახალი ანგარიში შექმნა, მაგრამ ის სრულიად ახალი იქნება: ძველი პარტიები, რეიტინგი და ქულები არ გადმოვა.</li>
            <li>დახურვა შეუძლებელია, სანამ პარტიას თამაშობ ან დარეგისტრირებული ხარ დაუსრულებელ ტურნირზე — ჯერ დაასრულე პარტია ან დატოვე ტურნირი.</li>
          </ul>

          {step.kind === 'intro' ? (
            <>
              <label className="check" htmlFor={ids.ack}>
                <input id={ids.ack} type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                {' '}გავიგე, რომ ეს საბოლოოა და ანგარიშს ვეღარ აღვადგენ.
              </label>
              {fail && <Failure f={fail} />}
              <div className="row">
                <button className="danger" disabled={!ack || busy} onClick={() => void requestCode()}>
                  {busy ? 'იგზავნება…' : 'დახურვის კოდის მიღება ელფოსტაზე'}
                </button>
                <button className="link" onClick={() => setOpen(false)}>გაუქმება</button>
              </div>
            </>
          ) : (
            <form onSubmit={(e) => void confirm(e)} className="close-form">
              <p className="notice">კოდი გამოგზავნილია შენს ელფოსტაზე. ის 10 წუთი მოქმედებს და 5 მცდელობა გაქვს.</p>
              <label htmlFor={ids.code}>6-ნიშნა კოდი</label>
              <input id={ids.code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                onChange={(e) => setCode(normalizeCode(e.target.value))} placeholder="000000" />
              <label htmlFor={ids.phrase}>დასადასტურებლად ჩაწერე შენი მეტსახელი: <b>{handle}</b></label>
              <input id={ids.phrase} autoComplete="off" spellCheck={false} value={phrase} onChange={(e) => setPhrase(e.target.value)} />
              {expired && <p className="error">კოდს ვადა გაუვიდა. მოითხოვე ახალი.</p>}
              {fail && <Failure f={fail} />}
              <div className="row">
                <button className="danger" disabled={!ready || busy}>{busy ? 'იხურება…' : 'ანგარიშის საბოლოოდ დახურვა'}</button>
                <button type="button" className="secondary" disabled={busy} onClick={() => void requestCode()}>ახალი კოდი</button>
                <button type="button" className="link" disabled={busy} onClick={() => { setStep({ kind: 'intro' }); setFail(null); setOpen(false) }}>გაუქმება</button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  )
}

function Failure({ f }: { f: ClosureFailure }) {
  return (
    <p className="error" role="alert">
      {f.text}
      {f.link && <> <Link to={f.link.to}>{f.link.label}</Link></>}
    </p>
  )
}

/** AccountClosed is the last page after a closure; the tab is already signed out. */
export function AccountClosed() {
  return (
    <div className="card narrow">
      <h1>ანგარიში დახურულია</h1>
      <p>შენი ანგარიში დაიხურა და პირადი მონაცემები წაიშალა. ყველა მოწყობილობიდან გამოხვედი.</p>
      <p className="muted">პარტიები და შედეგები რჩება სახელით „{DELETED_LABEL}“. თუ ოდესმე დაბრუნდები, იმავე ელფოსტით ახალი ანგარიშის შექმნა შეგიძლია.</p>
      <Link className="button" to="/ranking">მთავარ გვერდზე</Link>
    </div>
  )
}
