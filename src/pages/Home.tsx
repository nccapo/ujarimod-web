import { useEffect, useState, type ReactNode } from 'react'
import { Chessboard } from 'react-chessboard'
import { Link, useNavigate } from 'react-router-dom'
import { boardLook } from '../lib/board'
import { errorCode } from '../lib/gateway'
import type { GameRecord } from '../lib/pgn'
import { DEFAULT_POOL, poolKey, storedRated, storedRecent, timeName, type Pool } from '../lib/pools'
import type { GameRow, RankingRow } from '../lib/reads'
import { positions } from '../lib/replay'
import { useGateway, useSession } from '../lib/session'
import { playable, type Tournament } from '../lib/tournament'
import { rating, useMyCard, useMyGames } from '../lib/useMyCard'
import { Avatar } from '../shell/Avatar'
import { categoryIcon, Control, GameList } from '../shell/GameList'
import { IconBars, IconBolt, IconMedal, IconPodium } from '../shell/icons'
import type { QuickStart } from './Lobby'
import { useAssignments } from './Tournaments'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
// The tournament card shows a calm opening position, not a live game.
const ITALIAN = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4'

const outcomeText: Record<string, string> = { WIN: 'მოგება', DRAW: 'ფრე', LOSS: 'წაგება' }

/**
 * Home is the signed-in start page: a quick start with the player's recent
 * time controls, the last game, the next tournament and the player's
 * numbers, then the game history and the Ranking leaders.
 */
export function Home() {
  const gw = useGateway()
  const { me } = useSession()
  const nav = useNavigate()
  const card = useMyCard()
  const games = useMyGames(8)
  const recent = storedRecent()
  const [pool, setPool] = useState<Pool>(recent[0] ?? DEFAULT_POOL)
  const waiting = playable(useAssignments(gw))[0]
  const blitz = rating(card, 'RATING_POOL_BLITZ')

  const start = () => nav('/play/online', { state: { pool: poolKey(pool), start: true } satisfies QuickStart })

  return (
    <div className="hm">
      <header className="hm-top">
        <Link to={`/player/${me?.handle}`} className="hm-me">
          <Avatar handle={me?.handle} size={32} />
          <span>{me?.handle}</span>
        </Link>
        <div className="hm-badge" title="შენი Blitz რეიტინგი">
          <IconBolt size={30} />
          <span>{blitz ? blitz.display_rating : '—'}</span>
          <small>Blitz</small>
        </div>
      </header>

      {waiting && (
        <Link to={`/game/${waiting.game_id}`} className="hm-waiting">
          <IconMedal size={28} />
          <span><b>შენი სატურნირო პარტია გელოდება</b> — {waiting.round}-ე ტური</span>
          <span className="sh-btn sh-btn-primary">დაფაზე გადასვლა</span>
        </Link>
      )}

      <section className="sh-section hm-hero">
        <div className="hm-quick">
          <h2 className="sh-h2">ონლაინ თამაში</h2>
          <div className="hm-times">
            {recent.map((p) => (
              <button
                key={poolKey(p)}
                type="button"
                className={`sh-btn sh-btn-glass hm-time${poolKey(p) === poolKey(pool) ? ' is-selected' : ''}`}
                aria-pressed={poolKey(p) === poolKey(pool)}
                onClick={() => setPool(p)}
              >
                {timeName(p)}
              </button>
            ))}
          </div>
          <button type="button" className="sh-btn sh-btn-primary sh-btn-lg sh-btn-block" onClick={start}>
            თამაშის დაწყება
          </button>
          <p className="hm-quick-note">{storedRated() ? 'სარეიტინგო' : 'ამხანაგური'} · {pool.category}</p>
          <div className="hm-links">
            <Link to="/play/online" className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block"><IconBolt size={24} /> ონლაინ თამაში</Link>
            <Link to="/tournaments" className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block"><IconMedal size={24} /> ტურნირები</Link>
            <Link to="/ranking" className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block"><IconBars size={24} /> Ranking</Link>
            <Link to="/leaderboard" className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block"><IconPodium size={24} /> რეიტინგები</Link>
          </div>
        </div>
        <LastGameCard games={games} />
        <TournamentCard />
        <NumbersCard card={card} />
      </section>

      <div className="hm-columns">
        <section className="sh-section hm-history">
          <div className="sh-section-head">
            <h2 className="sh-h2">ბოლო პარტიები</h2>
            {me && <Link to={`/player/${me.handle}/games`} className="sh-head-link">ყველა</Link>}
          </div>
          {games === null ? <p className="pn-muted">იტვირთება…</p> : <GameList games={games} empty="ჯერ არცერთი პარტია — „თამაშის დაწყება“ ერთ წამში გიპოვის მეტოქეს." />}
        </section>
        <aside className="hm-aside">
          <RankingLeaders myLine={card?.ranking} />
        </aside>
      </div>
    </div>
  )
}

/** Tile is one of the hero's cards: a square face, a caption and a button. */
function Tile({ face, caption, action }: { face: ReactNode; caption: ReactNode; action: ReactNode }) {
  return (
    <div className="hm-tile">
      <div className="hm-face">{face}</div>
      <div className="hm-caption">{caption}</div>
      <div className="hm-action">{action}</div>
    </div>
  )
}

function MiniBoard({ id, fen, flip }: { id: string; fen: string; flip?: boolean }) {
  return (
    <Chessboard
      options={{
        ...boardLook,
        id,
        position: fen,
        boardOrientation: flip ? 'black' : 'white',
        allowDragging: false,
        showNotation: false,
        showAnimations: false,
        boardStyle: { ...boardLook.boardStyle, borderRadius: 0, boxShadow: 'none' },
      }}
    />
  )
}

function LastGameCard({ games }: { games: GameRow[] | null }) {
  const gw = useGateway()
  const last = games?.[0]
  const [fen, setFen] = useState(START)
  useEffect(() => {
    if (!last) return
    let live = true
    void gw.request({ type: 'game.record', game_id: last.game_id }).then((r) => {
      const rec = errorCode(r) ? undefined : (r.payload as { record?: GameRecord }).record
      if (!live || !rec) return
      const all = positions(rec.moves ?? [])
      setFen(rec.final_fen || all[all.length - 1] || START)
    }).catch(() => undefined)
    return () => {
      live = false
    }
  }, [gw, last])

  if (!last)
    return (
      <Tile
        face={<MiniBoard id="home-last" fen={START} />}
        caption={<><IconBolt size={28} /><span><b>პირველი პარტია</b><small>{games === null ? 'იტვირთება…' : 'დაფა მზადაა'}</small></span></>}
        action={<Link to="/play/online" className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block">თამაში</Link>}
      />
    )
  return (
    <Tile
      face={<MiniBoard id="home-last" fen={fen} flip={last.color === 'COLOR_BLACK'} />}
      caption={
        <>
          <Avatar handle={last.opponent?.handle} size={28} />
          <span>
            <b>vs {last.opponent?.handle ?? '—'}</b>
            <small>
              <em className={`hm-out is-${last.outcome.toLowerCase()}`}>{outcomeText[last.outcome] ?? last.outcome}</em>
              {' · '}
              <Control initial={last.time_control?.initial_ms} increment={last.time_control?.increment_ms} />
            </small>
          </span>
        </>
      }
      action={<Link to={`/game/${last.game_id}/moves`} className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block">სვლების ნახვა</Link>}
    />
  )
}

function TournamentCard() {
  const gw = useGateway()
  const [t, setT] = useState<Tournament | null | undefined>(undefined)
  useEffect(() => {
    void gw.request({ type: 'tournament.list', statuses: ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'RUNNING'], limit: 5 }).then((r) => {
      const list = errorCode(r) ? [] : ((r.payload as { tournaments?: Tournament[] }).tournaments ?? [])
      setT(list[0] ?? null)
    }).catch(() => setT(null))
  }, [gw])
  const when = t?.starts_at ? new Date(t.starts_at).toLocaleString('ka-GE', { timeZone: 'Asia/Tbilisi', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
  return (
    <Tile
      face={<MiniBoard id="home-tournament" fen={ITALIAN} />}
      caption={
        <>
          <IconMedal size={28} />
          <span>
            <b>{t ? t.name : 'ტურნირები'}</b>
            <small>{t === undefined ? 'იტვირთება…' : t ? `${when} · ${t.accepted_entries ?? 0} მონაწილე` : 'ახალი ტურნირი მალე გამოჩნდება'}</small>
          </span>
        </>
      }
      action={
        <Link to={t ? `/tournament/${t.tournament_id}` : '/tournaments'} className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block">
          {t?.status === 'TOURNAMENT_STATUS_REGISTRATION_OPEN' ? 'რეგისტრაცია' : 'ტურნირის ნახვა'}
        </Link>
      }
    />
  )
}

function NumbersCard({ card }: { card: ReturnType<typeof useMyCard> }) {
  const { me } = useSession()
  const rec = card?.record ?? {}
  const total = (rec.wins ?? 0) + (rec.draws ?? 0) + (rec.losses ?? 0)
  const pct = (n = 0) => (total ? `${(n / total) * 100}%` : '0%')
  return (
    <Tile
      face={
        <div className="hm-numbers">
          {(['Bullet', 'Blitz', 'Rapid'] as const).map((c) => {
            const r = rating(card, `RATING_POOL_${c.toUpperCase()}`)
            const Icon = categoryIcon[c]
            return (
              <div key={c} className="hm-num">
                <Icon size={26} />
                <span className="hm-num-label">{c}</span>
                <b>{r ? r.display_rating : '—'}</b>
                {r && r.status !== 'RATING_STATUS_ESTABLISHED' && <small title="წინასწარი რეიტინგი">?</small>}
              </div>
            )
          })}
          <div className="hm-record">
            <div className="hm-record-bar" aria-hidden>
              <i className="is-win" style={{ width: pct(rec.wins) }} />
              <i className="is-draw" style={{ width: pct(rec.draws) }} />
              <i className="is-loss" style={{ width: pct(rec.losses) }} />
            </div>
            <span>{rec.wins ?? 0} მოგება · {rec.draws ?? 0} ფრე · {rec.losses ?? 0} წაგება</span>
          </div>
        </div>
      }
      caption={
        <>
          <IconBars size={28} />
          <span>
            <b>{card?.ranking ? `Ranking #${card.ranking.rank}` : 'Ujarimod Ranking'}</b>
            <small>{card?.ranking ? `${card.ranking.points ?? 0} ქულა` : 'ქულები ტურნირებიდან მოდის'}</small>
          </span>
        </>
      }
      action={<Link to={`/player/${me?.handle}`} className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block">ჩემი პროფილი</Link>}
    />
  )
}

function RankingLeaders({ myLine }: { myLine?: RankingRow }) {
  const gw = useGateway()
  const [rows, setRows] = useState<RankingRow[] | null>(null)
  useEffect(() => {
    void gw.request({ type: 'ranking.get', limit: 5 }).then((r) => {
      setRows(errorCode(r) ? [] : ((r.payload as { rows?: RankingRow[] }).rows ?? []))
    }).catch(() => setRows([]))
  }, [gw])
  const mineShown = !!myLine && !!rows?.some((r) => r.player.player_id === myLine.player.player_id)
  return (
    <section className="sh-section hm-leaders">
      <div className="sh-section-head">
        <h2 className="sh-h2">Ujarimod Ranking</h2>
        <Link to="/ranking" className="sh-head-link">ცხრილი</Link>
      </div>
      {rows === null ? (
        <p className="pn-muted">იტვირთება…</p>
      ) : rows.length === 0 ? (
        <p className="pn-muted">ცხრილი ჯერ ცარიელია — პირველი ქულები პირველ ტურნირზე.</p>
      ) : (
        <ol className="pp-list">
          {rows.map((r) => (
            <li key={r.player.player_id} className={r.player.player_id === myLine?.player.player_id ? 'is-me' : ''}>
              <span className={`pp-rank is-${r.rank}`}>{r.rank}</span>
              <Avatar handle={r.player.handle} size={28} />
              <Link to={`/player/${r.player.handle}`}>{r.player.handle}</Link>
              <b>{r.points ?? 0}</b>
            </li>
          ))}
          {myLine && !mineShown && (
            <li className="is-me">
              <span className="pp-rank">{myLine.rank}</span>
              <Avatar handle={myLine.player.handle} size={28} />
              <Link to={`/player/${myLine.player.handle}`}>{myLine.player.handle}</Link>
              <b>{myLine.points ?? 0}</b>
            </li>
          )}
        </ol>
      )}
    </section>
  )
}
