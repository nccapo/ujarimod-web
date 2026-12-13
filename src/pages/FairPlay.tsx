import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { command, errorCode } from '../lib/gateway'
import { useHandles } from '../lib/players'
import { useGateway, useSession } from '../lib/session'
import {
  caseKindLabels,
  categories,
  categoryLabels,
  failure,
  gamesAgainst,
  MaxText,
  reportStatusLabels,
  textError,
  type MyReport,
} from '../lib/fairplay'

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('ka-GE', { dateStyle: 'medium', timeStyle: 'short' }) : '—')

/**
 * ReportForm reports the opponent of a finished game. Fair Play decides
 * from the game whether it is a tournament complaint or a Friendly report.
 */
export function ReportForm({ gameId, accusedId, onClose }: { gameId: string; accusedId: string; onClose?: () => void }) {
  const gw = useGateway()
  const [category, setCategory] = useState<string>('CHEATING')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const bad = textError(description, 'აღწერა')
    if (bad) return setError(bad)
    setBusy(true)
    setError('')
    const r = await command(gw, { type: 'fairplay.report', game_id: gameId, accused_id: accusedId, category, description: description.trim() })
    setBusy(false)
    if (!r) return setError('კავშირი შეწყდა — შეამოწმე „ჩემი საჩივრები“, სანამ თავიდან გაგზავნი.')
    const c = errorCode(r)
    if (c) return setError(failure(c))
    setDone(true)
  }

  if (done)
    return (
      <div className="card report-form">
        <p>საჩივარი მიღებულია. ადმინისტრაცია განიხილავს; შედეგს არ გაცნობებთ, მხოლოდ იმას, რომ განხილულია.</p>
        <p className="row">
          <Link to="/fairplay/reports">ჩემი საჩივრები</Link>
          {onClose && <button className="link" onClick={onClose}>დახურვა</button>}
        </p>
      </div>
    )

  return (
    <form className="card report-form" onSubmit={(e) => void submit(e)}>
      <h2>საჩივარი მეტოქეზე</h2>
      <small>საჩივრის შეტანა შეიძლება პარტიის (ტურნირის შემთხვევაში — ტურნირის) დასრულებიდან 24 საათის განმავლობაში. საჩივარი ბრალდება არ არის — გადაწყვეტილებას ადმინისტრაცია იღებს.</small>
      <label>
        კატეგორია
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
      </label>
      <label>
        რა მოხდა?
        <textarea required maxLength={MaxText} rows={5} value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <small className="muted">{[...description].length}/{MaxText} · ტექსტს მხოლოდ ადმინისტრაცია ნახავს.</small>
      <div className="row">
        <button disabled={busy || !description.trim()}>{busy ? 'იგზავნება…' : 'გაგზავნა'}</button>
        {onClose && <button type="button" className="secondary" onClick={onClose}>გაუქმება</button>}
      </div>
      {error && <p className="error">{error}</p>}
    </form>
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
