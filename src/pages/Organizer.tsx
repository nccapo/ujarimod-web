import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { command, errorCode, type Gateway } from '../lib/gateway'
import { poolLabel, pools } from '../lib/chess'
import { useGateway, useSession } from '../lib/session'
import { statusLabels, type Tournament } from '../lib/tournament'
import { playerReason } from '../lib/tournamentReason'
import { tbilisiDated } from '../admin/model'
import {
  blockEntrantMsg,
  canCancel,
  cancelChallengerMsg,
  challengerRules,
  createChallengerMsg,
  formatTbilisi,
  isoToTbilisi,
  organizerFailure,
  startProblems,
  unblockEntrantMsg,
  type Block,
  type MyChallengers,
} from '../lib/organizer'
import { DELETED_LABEL } from '../lib/deleted'

// An Organizer's Challengers and block list (sporting-rules.md §9).

export function Organizer() {
  const gw = useGateway()
  const { me } = useSession()
  const [mine, setMine] = useState<MyChallengers | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const r = await gw.request({ type: 'tournament.my-challengers', limit: 50 }).catch(() => null)
    if (!r) return setError('კავშირი ვერ დამყარდა.')
    const c = errorCode(r)
    if (c) return setError(organizerFailure(c))
    setMine((r.payload as MyChallengers) ?? {})
  }, [gw])
  useEffect(() => {
    void load()
    return gw.on('ready', () => void load())
  }, [gw, load])

  if (!me?.roles?.includes('organizer'))
    return <p className="muted">Challenger-ის ჩასატარებლად ორგანიზატორის სტატუსი საჭიროა — <Link to="/verification">მოითხოვე აქ</Link>.</p>
  return (
    <div className="organizer">
      <h1>ჩემი Challenger-ები</h1>
      {error && <p className="error">{error}</p>}
      {mine === null ? <p className="muted">იტვირთება…</p> : <Challengers gw={gw} list={mine.tournaments ?? []} onChange={load} />}
      <CreateChallenger usedWeeks={mine?.used_weeks ?? []} onCreated={load} />
      <OrganizerBlocks />
    </div>
  )
}

function Challengers({ gw, list, onChange }: { gw: Gateway; list: Tournament[]; onChange: () => Promise<void> }) {
  const [error, setError] = useState('')
  const cancel = async (t: Tournament) => {
    const reason = prompt('გაუქმების მიზეზი (არასავალდებულო). გაუქმებული ტურნირიც ითვლება ამ კვირის ლიმიტში.')
    if (reason === null) return
    setError('')
    const r = await command(gw, cancelChallengerMsg(t, reason))
    if (!r) return setError('კავშირი შეწყდა — შეამოწმე სია.')
    const c = errorCode(r)
    if (c) setError(organizerFailure(c))
    await onChange()
  }
  if (list.length === 0) return <p className="muted">ჯერ Challenger არ შეგიქმნია.</p>
  return (
    <>
      <table>
        <thead><tr><th>სახელი</th><th>დაწყება (თბილისი)</th><th>კონტროლი</th><th>მონაწილე</th><th>სტატუსი</th><th /></tr></thead>
        <tbody>
          {list.map((t) => (
            <tr key={t.tournament_id}>
              <td><Link to={`/tournament/${t.tournament_id}`}>{t.name}</Link></td>
              <td>{t.starts_at ? tbilisiDated(Date.parse(t.starts_at)) : '—'}</td>
              <td>{poolLabel(t.time_control?.initial_ms ?? 0, t.time_control?.increment_ms ?? 0)} · {t.rounds} ტური</td>
              <td>{t.accepted_entries ?? 0}/{t.max_entries || challengerRules.seats}</td>
              <td>{statusLabels[t.status] ?? 'უცნობი'}{playerReason(t) ? <span className="muted small"> · {playerReason(t)?.text}</span> : null}</td>
              <td>{canCancel(t) && <button className="danger" onClick={() => void cancel(t)}>გაუქმება</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <p className="error">{error}</p>}
    </>
  )
}

function defaultStart() {
  const d = new Date(Date.now() + 24 * 3600_000)
  return isoToTbilisi(d).slice(0, 11) + '19:00'
}

function CreateChallenger({ usedWeeks, onCreated }: { usedWeeks: string[]; onCreated: () => Promise<void> }) {
  const gw = useGateway()
  const [name, setName] = useState('')
  const [pool, setPool] = useState(4)
  const [rounds, setRounds] = useState(5)
  const [start, setStart] = useState(defaultStart)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const problems = startProblems(start, usedWeeks)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (problems.length) return setError(problems.join(' '))
    if (!confirm(`დაწყება: ${start.replace('T', ' ')} (თბილისი). დაწყების დრო შემდეგ ვეღარ შეიცვლება. ვქმნით?`)) return
    setBusy(true)
    setError('')
    const p = pools[pool]
    const r = await command(gw, createChallengerMsg({ name, initial_ms: p.initial_ms, increment_ms: p.increment_ms, rounds, startLocal: start }))
    setBusy(false)
    if (!r) return setError('კავშირი შეწყდა — შეამოწმე სია, სანამ თავიდან სცდი.')
    const c = errorCode(r)
    if (c) return setError(organizerFailure(c))
    setName('')
    await onCreated()
  }

  return (
    <form className="card create" onSubmit={(e) => void submit(e)}>
      <h2>ახალი Challenger</h2>
      <ul className="small muted">
        <li>{challengerRules.seats} ადგილი, რიგის მიხედვით; მინიმუმ {challengerRules.minimum} მონაწილე — ნაკლების შემთხვევაში ტურნირი ავტომატურად უქმდება.</li>
        <li>ერთი Challenger კვირაში (ორშაბათი–კვირა); გაუქმებულიც ითვლება.</li>
        <li>რეგისტრაცია იხურება დაწყებამდე 15 წუთით ადრე. დაწყების დრო ვეღარ შეიცვლება; გაუქმება — დაწყებამდე 2 საათით ადრე.</li>
        <li>უკვე დარეგისტრირებულ მოთამაშეს ვერ მოხსნი — მხოლოდ შემდეგი ტურნირებისთვის დაბლოკავ.</li>
      </ul>
      <label>სახელი<input required minLength={3} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="row">
        <label>კონტროლი
          <select value={pool} onChange={(e) => setPool(Number(e.target.value))}>
            {pools.map((p, i) => <option key={i} value={i}>{poolLabel(p.initial_ms, p.increment_ms)} · {p.category}</option>)}
          </select>
        </label>
        <label>ტურები<input type="number" min={challengerRules.minRounds} max={challengerRules.maxRounds} value={rounds} onChange={(e) => setRounds(Number(e.target.value))} /></label>
        <label>დაწყება (თბილისის დრო)<input type="datetime-local" required value={start} onChange={(e) => setStart(e.target.value)} /></label>
      </div>
      {problems.map((p) => <small key={p} className="error">{p}</small>)}
      <button disabled={busy || name.trim().length < 3 || problems.length > 0}>{busy ? 'იქმნება…' : 'შექმნა'}</button>
      {error && <p className="error">{error}</p>}
    </form>
  )
}

function OrganizerBlocks() {
  const gw = useGateway()
  const [list, setList] = useState<Block[] | null>(null)
  const [handle, setHandle] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const r = await gw.request({ type: 'tournament.organizer-blocks' }).catch(() => null)
    if (r && !errorCode(r)) setList((r.payload as { blocks?: Block[] }).blocks ?? [])
  }, [gw])
  useEffect(() => void load(), [load])

  const block = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const h = handle.trim().replace(/^@/, '')
    const p = await gw.request({ type: 'player.get', handle: h }).catch(() => null)
    const player = (p?.payload as { card?: { player?: { player_id?: string; handle?: string } } } | undefined)?.card?.player
    if (!p || errorCode(p) || !player?.player_id) return setError('მოთამაშე ვერ მოიძებნა.')
    if (!confirm(`დავბლოკოთ @${player.handle} შენს Challenger-ებზე? მიზეზი არ არის საჭირო; უკვე არსებული რეგისტრაცია რჩება.`)) return
    const r = await command(gw, blockEntrantMsg(player.player_id, player.handle ?? h))
    const c = r ? errorCode(r) : 'DISCONNECTED'
    if (c) return setError(organizerFailure(c))
    setHandle('')
    await load()
  }
  const unblock = async (b: Block) => {
    const r = await command(gw, unblockEntrantMsg(b.player_id))
    const c = r ? errorCode(r) : 'DISCONNECTED'
    if (c) setError(organizerFailure(c))
    await load()
  }

  return (
    <div className="card">
      <h2>დაბლოკილი მოთამაშეები</h2>
      <p className="muted small">დაბლოკილი მოთამაშე შენს Challenger-ებზე ვეღარ დარეგისტრირდება. მას ამის შესახებ არ ეცნობება; სიას მხოლოდ შენ ხედავ.</p>
      {list === null ? <p className="muted">იტვირთება…</p> : list.length === 0 ? <p className="muted">სია ცარიელია.</p> : (
        <table><tbody>
          {list.map((b) => (
            <tr key={b.player_id}>
              <td>{b.closed ? <span className="deleted-player">{DELETED_LABEL}</span> : `@${b.handle}`}</td>
              <td className="muted small">{b.blocked_at ? formatTbilisi(b.blocked_at) : ''}</td>
              <td><button className="secondary" onClick={() => void unblock(b)}>განბლოკვა</button></td>
            </tr>
          ))}
        </tbody></table>
      )}
      <form className="row" onSubmit={(e) => void block(e)}>
        <input placeholder="მომხმარებლის სახელი" value={handle} onChange={(e) => setHandle(e.target.value)} />
        <button className="danger" disabled={!handle.trim()}>დაბლოკვა</button>
      </form>
      {error && <p className="error">{error}</p>}
    </div>
  )
}
