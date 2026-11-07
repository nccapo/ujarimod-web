import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { commandEnvelope, errorCode, type Msg } from '../lib/gateway'
import { poolLabel, pools } from '../lib/chess'
import { useGateway, useSession } from '../lib/session'

type Ticket = { ticket_id: string; version: string; status: string; pool: { initial_ms: string; increment_ms: string; rated?: boolean } }
type Match = { game_id?: string; status: string; color: string; opponent_player_id: string }
type SearchState = { ticket?: Ticket; match?: Match }

const failures: Record<string, string> = {
  ERROR_CODE_PARTICIPATION_CONFLICT: 'უკვე ეძებ მეტოქეს ან თამაშობ სხვა პარტიას.',
  ERROR_CODE_IN_TOURNAMENT: 'ტურნირში მონაწილეობ (ან მალე იწყება) — მეგობრული პარტია ახლა შეუძლებელია.',
  ERROR_CODE_FORBIDDEN: 'ამ რიგში თამაში ახლა არ შეგიძლია.',
  ERROR_CODE_OVERLOADED: 'სერვერი გადატვირთულია, სცადე მოგვიანებით.',
}

/** remember keeps what the board page needs to know about a new game. */
export function rememberGame(gameId: string, m: Match) {
  sessionStorage.setItem(`game:${gameId}`, JSON.stringify({ color: m.color, opponent: m.opponent_player_id }))
}

export function Lobby() {
  const gw = useGateway()
  const { me } = useSession()
  const nav = useNavigate()
  const [state, setState] = useState<SearchState>({})
  const [rated, setRated] = useState(true)
  const [error, setError] = useState('')

  const apply = useCallback(
    (s: SearchState | undefined) => {
      if (!s) return
      setState(s)
      const m = s.match
      if (m?.game_id && (m.status === 'MATCH_STATUS_ACTIVE' || m.status === 'MATCH_STATUS_CREATED' || m.status === 'MATCH_STATUS_START_REQUESTED')) {
        rememberGame(m.game_id, m)
        nav(`/game/${m.game_id}`)
      }
    },
    [nav],
  )

  useEffect(() => {
    const read = () => gw.request({ type: 'matchmaking.state' }).then((r) => apply(r.payload as SearchState)).catch(() => undefined)
    void read()
    const offReady = gw.on('ready', () => void read())
    const offPush = gw.on('matchmaking.state', (m: Msg) => apply(m.payload as SearchState))
    return () => {
      offReady()
      offPush()
    }
  }, [gw, apply])

  const join = async (p: (typeof pools)[number]) => {
    setError('')
    const r = await gw.request({ type: 'matchmaking.join', ...commandEnvelope(), pool: { initial_ms: p.initial_ms, increment_ms: p.increment_ms, rated } })
    const c = errorCode(r)
    if (c) setError(failures[c] ?? `შეცდომა: ${c}`)
    else apply((r.payload as { state?: SearchState }).state)
  }

  const cancel = async () => {
    const t = state.ticket
    if (!t) return
    const r = await gw.request({ type: 'matchmaking.cancel', ...commandEnvelope(), ticket_id: t.ticket_id, expected_ticket_version: t.version })
    const c = errorCode(r)
    if (c && c !== 'ERROR_CODE_ALREADY_RESOLVED') setError(`შეცდომა: ${c}`)
    else apply((r.payload as { state?: SearchState }).state)
  }

  const searching = state.ticket && ['TICKET_STATUS_QUEUED', 'TICKET_STATUS_RESERVED'].includes(state.ticket.status)
  return (
    <div className="lobby">
      <h1>თამაში</h1>
      {!me?.email_verified && (
        <p className="notice">ელფოსტა ჯერ არ არის დადასტურებული — ბმული შენს ფოსტაშია.</p>
      )}
      {searching ? (
        <div className="card searching">
          <div className="spinner" aria-hidden />
          <p>
            ვეძებთ მეტოქეს: <b>{poolLabel(state.ticket!.pool.initial_ms, state.ticket!.pool.increment_ms)}</b>
            {state.ticket!.pool.rated ? ' · სარეიტინგო' : ' · ამხანაგური'}
          </p>
          <button className="secondary" onClick={() => void cancel()}>გაუქმება</button>
        </div>
      ) : (
        <>
          <div className="toggle" role="radiogroup" aria-label="პარტიის ტიპი">
            <button role="radio" aria-checked={rated} className={rated ? 'on' : ''} onClick={() => setRated(true)}>სარეიტინგო</button>
            <button role="radio" aria-checked={!rated} className={!rated ? 'on' : ''} onClick={() => setRated(false)}>ამხანაგური</button>
          </div>
          <div className="pools">
            {pools.map((p) => (
              <button key={poolLabel(p.initial_ms, p.increment_ms)} className="pool" onClick={() => void join(p)}>
                <span className="tc">{poolLabel(p.initial_ms, p.increment_ms)}</span>
                <span className="cat">{p.category}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {error && <p className="error">{error}</p>}
      <p className="muted">
        <Link to="/leaderboard">რეიტინგების ცხრილი</Link> · <Link to={`/player/${me?.handle}`}>ჩემი პროფილი</Link>
      </p>
    </div>
  )
}
