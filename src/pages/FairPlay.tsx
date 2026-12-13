import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { command, errorCode } from '../lib/gateway'
import { useHandles } from '../lib/players'
import { useGateway, useSession } from '../lib/session'
import {
  caseKindLabels,
  categoryLabels,
  failure,
  gamesAgainst,
  MaxText,
  reportStatusLabels,
  reportTemplates,
  reportText,
  textError,
  type MyReport,
  type ReportTemplate,
} from '../lib/fairplay'
import { IconClose, IconShield } from '../shell/icons'
import './report.css'

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('ka-GE', { dateStyle: 'medium', timeStyle: 'short' }) : '—')

/**
 * ReportForm reports the opponent of a finished game: the reporter picks a
 * template (its category and a ready sentence) and may add details. Fair
 * Play decides from the game whether it is a tournament complaint or a
 * Friendly report.
 */
export function ReportForm({ gameId, accusedId, handle, onClose }: { gameId: string; accusedId: string; handle?: string; onClose?: () => void }) {
  const gw = useGateway()
  const [pick, setPick] = useState<ReportTemplate | null>(null)
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const name = useId()

  const text = pick ? reportText(pick, details) : ''
  const length = [...text].length
  const ready = !!pick && !textError(text) && !busy

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!pick) return setError('აირჩიე, რა მოხდა.')
    const bad = textError(text, 'აღწერა')
    if (bad) return setError(bad)
    setBusy(true)
    setError('')
    const r = await command(gw, { type: 'fairplay.report', game_id: gameId, accused_id: accusedId, category: pick.category, description: text })
    setBusy(false)
    if (!r) return setError('კავშირი შეწყდა — შეამოწმე „ჩემი საჩივრები“, სანამ თავიდან გაგზავნი.')
    const c = errorCode(r)
    if (c) return setError(failure(c))
    setDone(true)
  }

  if (done)
    return (
      <div className="rp rp-done" role="status">
        <span className="rp-done-icon" aria-hidden><IconShield size={28} /></span>
        <h2 className="rp-title">საჩივარი მიღებულია</h2>
        <p className="rp-note">ადმინისტრაცია განიხილავს. შედეგს არ გაცნობებთ — მხოლოდ იმას, რომ საჩივარი განხილულია.</p>
        <div className="rp-actions">
          <Link className="sh-btn sh-btn-glass" to="/fairplay/reports">ჩემი საჩივრები</Link>
          {onClose && <button type="button" className="sh-btn sh-btn-primary" onClick={onClose}>დახურვა</button>}
        </div>
      </div>
    )

  return (
    <form className="rp" onSubmit={(e) => void submit(e)}>
      <h2 className="rp-title">{handle ? <>საჩივარი: <b>{handle}</b></> : 'საჩივარი მეტოქეზე'}</h2>
      <p className="rp-note">საჩივარი ბრალდება არ არის — გადაწყვეტილებას ადმინისტრაცია იღებს. შეტანა შეიძლება პარტიის (ტურნირში — ტურნირის) დასრულებიდან 24 საათის განმავლობაში.</p>
      <div className="rp-templates" role="radiogroup" aria-label="რა მოხდა?">
        {reportTemplates.map((t) => (
          <label key={t.key} className={`rp-template${pick?.key === t.key ? ' is-picked' : ''}`}>
            <input type="radio" name={name} value={t.key} checked={pick?.key === t.key} onChange={() => (setPick(t), setError(''))} />
            <span className="rp-template-title">{t.title}</span>
            <span className="rp-template-hint">{t.hint}</span>
          </label>
        ))}
      </div>
      {pick && (
        <>
          {pick.text && <p className="rp-preview">„{pick.text}“</p>}
          <label className="rp-field">
            <span>{pick.text ? 'დეტალები (არასავალდებულო)' : 'რა მოხდა?'}</span>
            <textarea
              rows={3}
              maxLength={MaxText}
              value={details}
              required={!pick.text}
              placeholder="მაგ.: რომელ სვლებზე, რა შენიშნე…"
              onChange={(e) => setDetails(e.target.value)}
            />
          </label>
          <small className={`rp-count${length > MaxText ? ' is-over' : ''}`}>{length}/{MaxText} · ტექსტს მხოლოდ ადმინისტრაცია ნახავს.</small>
        </>
      )}
      {error && <p className="pn-error" role="alert">{error}</p>}
      <div className="rp-actions">
        {onClose && <button type="button" className="sh-btn sh-btn-glass" onClick={onClose}>გაუქმება</button>}
        <button type="submit" className="sh-btn sh-btn-danger" disabled={!ready}>{busy ? 'იგზავნება…' : 'გაგზავნა'}</button>
      </div>
    </form>
  )
}

/** ReportDialog is ReportForm as a modal over the page: Escape or the scrim closes it. */
export function ReportDialog({ gameId, accusedId, handle, onClose }: { gameId: string; accusedId: string; handle?: string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    // The dialog itself takes focus, so no template is picked before the reporter chooses.
    box.current?.focus()
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return createPortal(
    <div className="rp-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} tabIndex={-1} className="rp-dialog" role="dialog" aria-modal="true" aria-label="საჩივარი">
        <button type="button" className="rp-close" aria-label="დახურვა" onClick={onClose}><IconClose size={20} /></button>
        <ReportForm gameId={gameId} accusedId={accusedId} handle={handle} onClose={onClose} />
      </div>
    </div>,
    document.querySelector('.shell') ?? document.body,
  )
}

type GameRow = { game_id: string; opponent?: { player_id?: string; handle?: string }; finished_at?: string; outcome?: string }

/** ReportPlayer is the player page's report entry: pick a recent game against them. */
export function ReportPlayer({ playerId, startOpen = false, onClose }: { playerId: string; startOpen?: boolean; onClose?: () => void }) {
  const gw = useGateway()
  const { me } = useSession()
  const [open, setOpenState] = useState(startOpen)
  const setOpen = (v: boolean) => {
    setOpenState(v)
    if (!v) onClose?.()
  }
  const [games, setGames] = useState<GameRow[] | null>(null)
  const [game, setGame] = useState('')

  useEffect(() => {
    if (!open || !me) return
    void gw.request({ type: 'player.games', player_id: me.account_id, limit: 50 }).then((r) => {
      const list = gamesAgainst((r.payload as { games?: GameRow[] } | undefined)?.games ?? [], playerId)
      setGames(list)
      if (list[0]) setGame(list[0].game_id)
    }).catch(() => setGames([]))
  }, [open, gw, me, playerId])

  if (!me || me.account_id === playerId) return null
  if (!open) return <button className="secondary" onClick={() => setOpen(true)}>საჩივრის შეტანა</button>
  if (games === null) return <p className="muted">იტვირთება…</p>
  if (games.length === 0)
    return (
      <div className="card report-form">
        <p>საჩივარი ეხება კონკრეტულ პარტიას: ამ მოთამაშესთან ბოლო 24 საათში დასრულებული პარტია არ გაქვს.</p>
        <button className="link" onClick={() => setOpen(false)}>დახურვა</button>
      </div>
    )
  return (
    <div className="report-player">
      <label>
        პარტია
        <select value={game} onChange={(e) => setGame(e.target.value)}>
          {games.map((g) => <option key={g.game_id} value={g.game_id}>{when(g.finished_at)}</option>)}
        </select>
      </label>
      {game && <ReportForm key={game} gameId={game} accusedId={playerId} onClose={() => setOpen(false)} />}
    </div>
  )
}

export function MyReports() {
  const gw = useGateway()
  const [reports, setReports] = useState<MyReport[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const read = () =>
      gw.request({ type: 'fairplay.my-reports', limit: 50 }).then((r) => {
        const c = errorCode(r)
        if (c) setError(failure(c))
        else setReports((r.payload as { reports?: MyReport[] } | undefined)?.reports ?? [])
      }).catch(() => undefined)
    void read()
    return gw.on('ready', () => void read())
  }, [gw])

  const handles = useHandles(gw, (reports ?? []).map((r) => r.accused_id))
  return (
    <div className="fairplay">
      <h1>ჩემი საჩივრები</h1>
      <p className="muted small">ხედავ მხოლოდ იმას, მიღებულია თუ განხილული. გადაწყვეტილება საბოლოოა და მისი შედეგი მომჩივანს არ ეცნობება.</p>
      {error ? (
        <p className="error">{error}</p>
      ) : reports === null ? (
        <p className="muted">იტვირთება…</p>
      ) : reports.length === 0 ? (
        <p className="muted">საჩივარი ჯერ არ შეგიტანია.</p>
      ) : (
        <table>
          <thead><tr><th>მოთამაშე</th><th>სად</th><th>კატეგორია</th><th>სტატუსი</th><th>თარიღი</th></tr></thead>
          <tbody>
            {reports.map((r) => {
              const h = handles.get(r.accused_id)
              return (
                <tr key={r.report_id}>
                  <td>{h ? <Link to={`/player/${h}`}>{h}</Link> : <span className="muted">…</span>}</td>
                  <td>
                    {r.tournament_id ? <Link to={`/tournament/${r.tournament_id}`}>ტურნირი</Link> : caseKindLabels[r.kind ?? ''] ?? 'პარტია'}
                  </td>
                  <td>{categoryLabels[r.category] ?? r.category}</td>
                  <td><span className="tag">{reportStatusLabels[r.status] ?? r.status}</span></td>
                  <td className="muted">{when(r.submitted_at)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}
