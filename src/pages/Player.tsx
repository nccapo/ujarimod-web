import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { errorCode } from '../lib/gateway'
import { poolLabel } from '../lib/chess'
import { useGateway } from '../lib/session'

type Rating = { pool: string; status: string; display_rating: number; games?: number }
type Card = {
  player: { player_id: string; handle: string; display_name: string }
  ratings?: Rating[]
  record?: { games?: number; wins?: number; draws?: number; losses?: number }
}
type GameRow = {
  game_id: string
  color: string
  opponent?: { handle?: string }
  outcome: string
  termination: string
  time_control?: { initial_ms?: string; increment_ms?: string }
  rated?: boolean
  finished_at?: string
}

export const poolNames: Record<string, string> = { RATING_POOL_BULLET: 'Bullet', RATING_POOL_BLITZ: 'Blitz', RATING_POOL_RAPID: 'Rapid' }
const outcomeMark: Record<string, string> = { WIN: 'მოგება', DRAW: 'ფრე', LOSS: 'წაგება' }

export function Player() {
  const { handle = '' } = useParams()
  const gw = useGateway()
  const [card, setCard] = useState<Card | null>(null)
  const [games, setGames] = useState<GameRow[]>([])
  const [cursor, setCursor] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    setCard(null)
    setGames([])
    void gw.request({ type: 'player.get', handle }).then((r) => {
      const c = errorCode(r)
      const card = (r.payload as { card?: Card }).card
      if (c || !card) {
        setError(c === 'ERROR_CODE_NOT_FOUND' || !card ? 'მოთამაშე ვერ მოიძებნა.' : `შეცდომა: ${c}`)
        return
      }
      setCard(card)
      return more(card.player.player_id, '')
    })
  }, [gw, handle]) // eslint-disable-line react-hooks/exhaustive-deps

  const more = async (playerId: string, after: string) => {
    const r = await gw.request({ type: 'player.games', player_id: playerId, limit: 20, ...(after ? { cursor: after } : {}) })
    const p = r.payload as { games?: GameRow[]; next_cursor?: string }
    setGames((g) => [...g, ...(p.games ?? [])])
    setCursor(p.next_cursor ?? '')
  }

  if (error) return <p className="error">{error}</p>
  if (!card) return <p className="muted">იტვირთება…</p>
  const rec = card.record ?? {}
  return (
    <div className="profile">
      <h1>{card.player.display_name}</h1>
      <p className="muted">@{card.player.handle}</p>
      <div className="stats">
        {['RATING_POOL_BULLET', 'RATING_POOL_BLITZ', 'RATING_POOL_RAPID'].map((pool) => {
          const r = card.ratings?.find((x) => x.pool === pool)
          return (
            <div className="stat" key={pool}>
              <span className="label">{poolNames[pool]}</span>
              <span className="value">{r ? r.display_rating : '—'}</span>
              <span className="muted small">{r ? (r.status === 'RATING_STATUS_ESTABLISHED' ? 'დამკვიდრებული' : 'წინასწარი') : 'ჯერ არ უთამაშია'}</span>
            </div>
          )
        })}
        <div className="stat">
          <span className="label">პარტიები</span>
          <span className="value">{rec.games ?? 0}</span>
          <span className="muted small">{rec.wins ?? 0} მ · {rec.draws ?? 0} ფ · {rec.losses ?? 0} წ</span>
        </div>
      </div>
      <h2>ბოლო პარტიები</h2>
      {games.length === 0 ? (
        <p className="muted">ჯერ პარტია არ არის.</p>
      ) : (
        <table>
          <thead>
            <tr><th>მეტოქე</th><th>შედეგი</th><th>კონტროლი</th><th>თარიღი</th></tr>
          </thead>
          <tbody>
            {games.map((g) => (
              <tr key={g.game_id}>
                <td>{g.color === 'COLOR_WHITE' ? '♔' : '♚'} {g.opponent?.handle ? <Link to={`/player/${g.opponent.handle}`}>{g.opponent.handle}</Link> : '—'}</td>
                <td className={`outcome ${g.outcome.toLowerCase()}`}>{outcomeMark[g.outcome] ?? g.outcome}</td>
                <td>{g.time_control ? poolLabel(g.time_control.initial_ms ?? 0, g.time_control.increment_ms ?? 0) : ''}{g.rated ? ' · სარეიტ.' : ''}</td>
                <td className="muted">{g.finished_at ? new Date(g.finished_at).toLocaleString('ka-GE') : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {cursor && <button className="secondary" onClick={() => void more(card.player.player_id, cursor)}>მეტის ჩატვირთვა</button>}
    </div>
  )
}

export function Leaderboard() {
  const gw = useGateway()
  const [pool, setPool] = useState('RATING_POOL_BLITZ')
  const [rows, setRows] = useState<{ rank: number; player: { handle: string; display_name: string }; display_rating: number; games: number }[] | null>(null)

  useEffect(() => {
    setRows(null)
    void gw.request({ type: 'leaderboard.get', rating_pool: pool.replace('RATING_POOL_', ''), limit: 50 }).then((r) => {
      setRows((r.payload as { rows?: typeof rows }).rows ?? [])
    })
  }, [gw, pool])

  return (
    <div className="leaderboard">
      <h1>რეიტინგების ცხრილი</h1>
      <div className="toggle">
        {Object.entries(poolNames).map(([k, v]) => (
          <button key={k} className={pool === k ? 'on' : ''} onClick={() => setPool(k)}>{v}</button>
        ))}
      </div>
      {rows === null ? (
        <p className="muted">იტვირთება…</p>
      ) : rows.length === 0 ? (
        <p className="muted">ამ კატეგორიაში დამკვიდრებული რეიტინგი ჯერ არავის აქვს.</p>
      ) : (
        <table>
          <thead><tr><th>#</th><th>მოთამაშე</th><th>რეიტინგი</th><th>პარტიები</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.player.handle}>
                <td>{r.rank}</td>
                <td><Link to={`/player/${r.player.handle}`}>{r.player.display_name || r.player.handle}</Link></td>
                <td><b>{r.display_rating}</b></td>
                <td className="muted">{r.games}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
