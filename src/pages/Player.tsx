import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { FreshnessNote } from '../components/Freshness'
import { poolLabel } from '../lib/chess'
import type { Freshness } from '../lib/freshness'
import { notFound, type Card, type GameRow } from '../lib/reads'
import { useGateway, useSession } from '../lib/session'
import { useReader } from '../lib/useReader'
import { RankingBreakdown } from './Ranking'
import { command, errorCode } from '../lib/gateway'
import { blockFailure, blockMsg, blocksQuery, isBlocked, unblockMsg, type BlockedPlayer } from '../lib/blocks'
import { verification } from '../lib/verification'
import { ReportPlayer } from './FairPlay'

export const poolNames: Record<string, string> = { RATING_POOL_BULLET: 'Bullet', RATING_POOL_BLITZ: 'Blitz', RATING_POOL_RAPID: 'Rapid' }
const outcomeMark: Record<string, string> = { WIN: 'მოგება', DRAW: 'ფრე', LOSS: 'წაგება' }

/**
 * Player is the public player card at /player/:handle. Signed out it reads
 * the Gateway's public routes (OPEN-I02/V04 proposal: handle, ratings,
 * games and Ranking points only); signed in it uses the socket and adds the
 * Ranking breakdown and the finished games' move lists.
 */
export function Player() {
  const { handle = '' } = useParams()
  const { me, gateway } = useSession()
  const reader = useReader()
  const { hash } = useLocation()
  const [card, setCard] = useState<Card | null>(null)
  const [freshness, setFreshness] = useState<Freshness | undefined>()
  const [games, setGames] = useState<GameRow[]>([])
  const [cursor, setCursor] = useState('')
  const [error, setError] = useState('')
  const [title, setTitle] = useState('')

  useEffect(() => {
    if (!reader) return
    let live = true
    setCard(null)
    setTitle('')
    setError('')
    setGames([])
    setCursor('')
    setError('')
    reader
      .card(handle)
      .then(async (p) => {
        if (!live) return
        setCard(p.card)
        setFreshness(p.freshness)
        if (p.card.player.player_id) void verification.profileTitle(p.card.player.player_id).then((x) => live && setTitle(x))
        const g = await reader.games(p.card)
        if (!live) return
        setGames(g.games)
        setCursor(g.next_cursor ?? '')
      })
      .catch((e) => live && setError(notFound(e) ? 'მოთამაშე ვერ მოიძებნა.' : 'მონაცემები ვერ ჩაიტვირთა. სცადე მოგვიანებით.'))
    return () => {
      live = false
    }
  }, [reader, handle])

  useEffect(() => {
    if (card && (hash === '#ranking' || hash === '#games')) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [card, hash])

  const more = async () => {
    if (!reader || !card) return
    const g = await reader.games(card, cursor).catch(() => null)
    if (!g) return
    setGames((x) => [...x, ...g.games])
    setCursor(g.next_cursor ?? '')
  }

  if (error) return <p className="error">{error}</p>
  if (!card) return <p className="muted">იტვირთება…</p>
  const rec = card.record ?? {}
  const rank = card.ranking
  return (
    <div className="profile">
      <h1>{title && <span className="title-badge" title="დადასტურებული FIDE ტიტული">{title}</span>} {card.player.display_name || card.player.handle}</h1>
      {card.player.display_name && <p className="muted">@{card.player.handle}</p>}
      <FreshnessNote freshness={freshness} sources={['identity_through', 'game_through', 'rating_through']} />
      {gateway && card.player.player_id && <BlockButton playerId={card.player.player_id} handle={card.player.handle} />}
      {gateway && card.player.player_id && (me?.account_id === card.player.player_id ? (
        <p className="small"><Link to="/fairplay/reports">ჩემი საჩივრები</Link></p>
      ) : (
        <ReportPlayer playerId={card.player.player_id} />
      ))}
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
        <div className="stat">
          <span className="label">Ujarimod Ranking</span>
          <span className="value">{rank ? `#${rank.rank}` : '—'}</span>
          <span className="muted small">{rank ? `${rank.points ?? 0} ქულა` : 'ჯერ არ არის'}</span>
        </div>
      </div>

      <h2 id="games">ბოლო პარტიები</h2>
      {games.length === 0 ? (
        <p className="muted">ჯერ პარტია არ არის.</p>
      ) : (
        <div className="scroll-x">
          <table>
            <thead>
              <tr><th>მეტოქე</th><th>შედეგი</th><th>კონტროლი</th><th>თარიღი</th>{me && <th />}</tr>
            </thead>
            <tbody>
              {games.map((g) => (
                <tr key={g.game_id}>
                  <td>{g.color === 'COLOR_WHITE' ? '♔' : '♚'} {g.opponent?.handle ? <Link to={`/player/${g.opponent.handle}`}>{g.opponent.handle}</Link> : '—'}</td>
                  <td className={`outcome ${g.outcome.toLowerCase()}`}>{outcomeMark[g.outcome] ?? g.outcome}</td>
                  <td>{g.time_control ? poolLabel(g.time_control.initial_ms ?? 0, g.time_control.increment_ms ?? 0) : ''}{g.rated ? ' · სარეიტ.' : ''}</td>
                  <td className="muted">{g.finished_at ? new Date(g.finished_at).toLocaleString('ka-GE') : ''}</td>
                  {me && <td><Link to={`/game/${g.game_id}/moves`}>სვლები</Link></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {cursor && <button className="secondary" onClick={() => void more()}>მეტის ჩატვირთვა</button>}

      <h2 id="ranking">Ranking-ის ქულები</h2>
      {gateway ? (
        <RankingBreakdown gw={gateway} playerId={card.player.player_id} />
      ) : (
        <p className="muted">ქულების დეტალები და პარტიების სვლები ჩანს <Link to="/login">შესვლის</Link> შემდეგ.</p>
      )}
    </div>
  )
}

function BlockButton({ playerId, handle }: { playerId: string; handle: string }) {
  const gw = useGateway()
  const { me } = useSession()
  const [list, setList] = useState<BlockedPlayer[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const own = me?.account_id === playerId

  useEffect(() => {
    if (own) return
    void gw.request(blocksQuery).then((r) => {
      if (!errorCode(r)) setList((r.payload as { blocks?: BlockedPlayer[] }).blocks ?? [])
    }).catch(() => undefined)
  }, [gw, own, playerId])

  if (own) return <p className="small"><Link to="/verification">ვერიფიკაცია</Link> · <Link to="/blocks">დაბლოკილი მოთამაშეები</Link></p>
  if (list === null) return null
  const blocked = isBlocked(list, playerId)
  const toggle = async () => {
    if (!blocked && !confirm(`დავბლოკოთ @${handle}? ერთმანეთს ვეღარ ნახავთ და მეგობრულ პარტიაში არ დაგაწყვილებენ. მას ამის შესახებ არ ეცნობება.`)) return
    setBusy(true)
    setError('')
    const r = await command(gw, blocked ? unblockMsg(playerId) : blockMsg(playerId, handle))
    setBusy(false)
    const c = r ? errorCode(r) : 'DISCONNECTED'
    if (c) return setError(blockFailure(c))
    setList(blocked ? list.filter((b) => b.player_id !== playerId) : [...list, { player_id: playerId, handle }])
  }
  return (
    <div className="row">
      <button className={blocked ? 'secondary' : 'danger'} disabled={busy} onClick={() => void toggle()}>{blocked ? 'განბლოკვა' : 'დაბლოკვა'}</button>
      {error && <span className="error">{error}</span>}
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
