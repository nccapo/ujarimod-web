import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useGateway } from '../lib/session'
import { PlayerName } from '../components/PlayerName'

// The player profile itself lives in pages/profile/ (Profile and its tabs).

export const poolNames: Record<string, string> = { RATING_POOL_BULLET: 'Bullet', RATING_POOL_BLITZ: 'Blitz', RATING_POOL_RAPID: 'Rapid' }

export function Leaderboard() {
  const gw = useGateway()
  const [pool, setPool] = useState('RATING_POOL_BLITZ')
  const [rows, setRows] = useState<{ rank: number; player: { player_id?: string; handle: string; display_name: string; deleted?: boolean }; display_rating: number; games: number }[] | null>(null)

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
              <tr key={r.player.player_id ?? r.player.handle}>
                <td>{r.rank}</td>
                <td>{r.player.deleted ? <PlayerName p={r.player} /> : <Link to={`/player/${r.player.handle}`}>{r.player.display_name || r.player.handle}</Link>}</td>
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
