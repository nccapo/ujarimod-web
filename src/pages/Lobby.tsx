import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { BoardView } from '../lib/Ground'
import { commandEnvelope, errorCode, type Msg } from '../lib/gateway'
import { byKey, DEFAULT_POOL, groups, poolKey, storedRated, storedRecent, storedShelf, storeRated, storeRecent, timeName, type Pool } from '../lib/pools'
import { validPrefix } from '../lib/reads'
import { useGateway, useSession } from '../lib/session'
import { rating, useMyCard, useMyGames } from '../lib/useMyCard'
import { categoryIcon, GameList } from '../shell/GameList'
import { IconBoard, IconChevron, IconFriends, IconMedal, IconPlus, IconPodium, IconRecent, IconSearch } from '../shell/icons'
import { Panel, Stage } from '../shell/Stage'
import { Avatar } from '../shell/Avatar'
import { PlayerName } from '../components/PlayerName'

type Ticket = { ticket_id: string; version: string; status: string; pool: { initial_ms: string; increment_ms: string; rated?: boolean } }
type Match = { game_id?: string; status: string; color: string; opponent_player_id: string; pool?: Ticket['pool'] }
type SearchState = { ticket?: Ticket; match?: Match }

const failures: Record<string, string> = {
  ERROR_CODE_PARTICIPATION_CONFLICT: 'უკვე ეძებ მეტოქეს ან თამაშობ სხვა პარტიას.',
  ERROR_CODE_IN_TOURNAMENT: 'ტურნირში მონაწილეობ (ან მალე იწყება) — მეგობრული პარტია ახლა შეუძლებელია.',
  ERROR_CODE_FORBIDDEN: 'ამ რიგში თამაში ახლა არ შეგიძლია.',
  ERROR_CODE_OVERLOADED: 'სერვერი გადატვირთულია, სცადე მოგვიანებით.',
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

/** remember keeps what the board page needs to know about a new game (its pool feeds "play again"). */
export function rememberGame(gameId: string, m: Match) {
  sessionStorage.setItem(`game:${gameId}`, JSON.stringify({ color: m.color, opponent: m.opponent_player_id, pool: m.pool }))
}

/**
 * What the home page's quick start and a finished game's "play again" hand
 * to this page: the pool, rated or casual (else the stored choice), and
 * whether to start the search at once.
 */
export type QuickStart = { pool?: string; rated?: boolean; start?: boolean }

type Tab = 'new' | 'games' | 'players'

/**
 * Lobby is /play/online: pick a time control and rated or casual, then wait
 * for an opponent with the board already set up. The matchmaking state from
 * the server decides what is shown; a found game opens its board.
 */
export function Lobby() {
  const gw = useGateway()
  const { me } = useSession()
  const nav = useNavigate()
  const location = useLocation()
  const quick = (location.state ?? {}) as QuickStart
  const card = useMyCard()
  const [state, setState] = useState<SearchState>({})
  const [pool, setPool] = useState<Pool>(() => byKey(quick.pool) ?? storedRecent()[0] ?? DEFAULT_POOL)
  const [rated, setRated] = useState(() => quick.rated ?? storedRated())
  const [picking, setPicking] = useState(false)
  const [tab, setTab] = useState<Tab>('new')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [since, setSince] = useState(0)
  const [, tick] = useState(0)
  const started = useRef(false)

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

  const join = useCallback(
    async (p: Pool, isRated: boolean) => {
      setError('')
      setBusy(true)
      storeRecent(p)
      storeRated(isRated)
      const r = await gw
        .request({ type: 'matchmaking.join', ...commandEnvelope(), pool: { initial_ms: p.initial_ms, increment_ms: p.increment_ms, rated: isRated } })
        .catch(() => null)
      setBusy(false)
      if (!r) return setError('კავშირი შეწყდა — სცადე თავიდან.')
      const c = errorCode(r)
      if (c) setError(failures[c] ?? `შეცდომა: ${c}`)
      else apply((r.payload as { state?: SearchState }).state)
    },
    [gw, apply],
  )

  // The home page's "Start" (or a finished game's "play again") arrives with
  // a pool and starts the search once;
  // the state is cleared so a reload or Back does not queue again.
  useEffect(() => {
    if (!quick.start || started.current) return
    started.current = true
    nav(location.pathname, { replace: true, state: null })
    void join(pool, rated)
  }, [quick.start, join, nav, location.pathname, pool, rated])

  const cancel = async () => {
    const t = state.ticket
    if (!t) return
    setBusy(true)
    const r = await gw.request({ type: 'matchmaking.cancel', ...commandEnvelope(), ticket_id: t.ticket_id, expected_ticket_version: t.version }).catch(() => null)
    setBusy(false)
    if (!r) return setError('კავშირი შეწყდა — სცადე თავიდან.')
    const c = errorCode(r)
    if (c && c !== 'ERROR_CODE_ALREADY_RESOLVED') setError(`შეცდომა: ${c}`)
    else apply((r.payload as { state?: SearchState }).state)
  }

  const searching = !!state.ticket && ['TICKET_STATUS_QUEUED', 'TICKET_STATUS_RESERVED'].includes(state.ticket.status)
  const shown: Pool = searching
    ? (byKey(poolKey({ initial_ms: Number(state.ticket!.pool.initial_ms), increment_ms: Number(state.ticket!.pool.increment_ms) })) ?? pool)
    : pool

  // A local "waiting for" timer; the queue itself lives on the server.
  useEffect(() => {
    if (!searching) return setSince(0)
    setSince(Date.now())
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [searching])

  const myRating = rating(card, `RATING_POOL_${shown.category.toUpperCase()}`)
  const waited = since ? Math.floor((Date.now() - since) / 1000) : 0

  const tabs = (
    <>
      <TabButton on={tab === 'new'} onClick={() => setTab('new')} icon={<IconPlus size={18} />} label="ახალი პარტია" />
      <TabButton on={tab === 'games'} onClick={() => setTab('games')} icon={<IconBoard size={18} />} label="პარტიები" />
      <TabButton on={tab === 'players'} onClick={() => setTab('players')} icon={<IconFriends size={18} />} label="მოთამაშეები" />
    </>
  )

  return (
    <Stage
      top={searching ? { label: 'მეტოქის ძებნა…', thinking: true, clock: { ms: shown.initial_ms, side: 'black', running: false } } : { label: 'მეტოქე', clock: { ms: shown.initial_ms, side: 'black', running: false } }}
      bottom={{ handle: me?.handle, me: true, note: myRating ? `${myRating.display_rating}` : undefined, clock: { ms: shown.initial_ms, side: 'white', running: false } }}
      board={<BoardView fen={START} animate={false} />}
      overlay={searching ? <SearchingOverlay pool={shown} rated={!!state.ticket!.pool.rated} waited={waited} /> : undefined}
      panel={
        <Panel tabs={tabs} footer={<RatingsFooter card={card} />}>
          {tab === 'new' && (
            <div className="po">
              {!me?.email_verified && <p className="pn-note">ელფოსტა ჯერ არ არის დადასტურებული — ბმული შენს ფოსტაშია.</p>}
              <button
                type="button"
                className={`po-picker${picking ? ' is-open' : ''}`}
                aria-expanded={picking}
                disabled={searching}
                onClick={() => setPicking((x) => !x)}
              >
                <CategoryIcon category={shown.category} size={26} />
                <span>{timeName(shown)} <span className="po-picker-cat">({shown.category})</span></span>
                <IconChevron size={18} className="po-chev" />
              </button>

              {picking && !searching ? (
                <div className="po-grid">
                  <Rated rated={rated} onChange={setRated} />
                  <Section icon={<IconRecent size={18} />} label="ბოლოს ნათამაშები">
                    {storedShelf().map((p) => (
                      <TimeButton key={poolKey(p)} p={p} on={poolKey(p) === poolKey(pool)} onClick={() => (setPool(p), setPicking(false))} />
                    ))}
                  </Section>
                  {groups.map((g) => (
                    <Section key={g.category} icon={<CategoryIcon category={g.category} size={18} />} label={g.category}>
                      {g.pools.map((p) => (
                        <TimeButton key={poolKey(p)} p={p} on={poolKey(p) === poolKey(pool)} onClick={() => (setPool(p), setPicking(false))} />
                      ))}
                    </Section>
                  ))}
                </div>
              ) : (
                <>
                  {!searching && <Rated rated={rated} onChange={setRated} />}
                  {searching ? (
                    <div className="po-searching" role="status" aria-live="polite">
                      <div className="po-searching-head">
                        <span className="po-radar" aria-hidden><i /><i /></span>
                        <div>
                          <b>ვეძებთ მეტოქეს</b>
                          <span>{timeName(shown)} · {state.ticket!.pool.rated ? 'სარეიტინგო' : 'ამხანაგური'} · {Math.floor(waited / 60)}:{String(waited % 60).padStart(2, '0')}</span>
                        </div>
                      </div>
                      <button type="button" className="sh-btn sh-btn-glass sh-btn-block" disabled={busy} onClick={() => void cancel()}>გაუქმება</button>
                    </div>
                  ) : (
                    <button type="button" className="sh-btn sh-btn-primary sh-btn-xl sh-btn-block" disabled={busy} onClick={() => void join(pool, rated)}>
                      {busy ? 'იწყება…' : 'თამაში'}
                    </button>
                  )}
                  {error && <p className="pn-error" role="alert">{error}</p>}
                  <div className="po-more">
                    <Link to="/tournaments" className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block"><IconMedal size={24} /> ტურნირები</Link>
                    <Link to="/leaderboard" className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block"><IconPodium size={24} /> რეიტინგების ცხრილი</Link>
                  </div>
                </>
              )}
            </div>
          )}
          {tab === 'games' && <GamesTab />}
          {tab === 'players' && <PlayersTab />}
        </Panel>
      }
    />
  )
}

function TabButton({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return (
    <button type="button" role="tab" aria-selected={on} className={`pn-tab${on ? ' is-on' : ''}`} onClick={onClick}>
      {icon}
      <span>{label}</span>
    </button>
  )
}

function CategoryIcon({ category, size }: { category: string; size: number }) {
  const Icon = categoryIcon[category] ?? categoryIcon.Blitz
  return <Icon size={size} />
}

function Section({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="po-section">
      <div className="po-section-head">{icon}<span>{label}</span></div>
      <div className="po-times">{children}</div>
    </div>
  )
}

function TimeButton({ p, on, onClick }: { p: Pool; on: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`sh-btn sh-btn-glass po-time${on ? ' is-selected' : ''}`} aria-pressed={on} onClick={onClick}>
      {timeName(p)}
    </button>
  )
}

function Rated({ rated, onChange }: { rated: boolean; onChange: (r: boolean) => void }) {
  return (
    <label className="po-rated">
      <span>
        სარეიტინგო
        <small>{rated ? 'შედეგი რეიტინგს ცვლის' : 'ამხანაგური — რეიტინგი არ იცვლება'}</small>
      </span>
      <input type="checkbox" role="switch" className="sh-switch" checked={rated} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

function SearchingOverlay({ pool, rated, waited }: { pool: Pool; rated: boolean; waited: number }) {
  return (
    <div className="st-overlay is-searching" aria-hidden>
      <div className="st-overlay-card">
        <span className="po-radar is-big"><i /><i /><i /></span>
        <b>{timeName(pool)}</b>
        <span>{rated ? 'სარეიტინგო' : 'ამხანაგური'} · {Math.floor(waited / 60)}:{String(waited % 60).padStart(2, '0')}</span>
      </div>
    </div>
  )
}

function RatingsFooter({ card }: { card: ReturnType<typeof useMyCard> }) {
  return (
    <div className="pn-stats">
      {groups.map((g) => {
        const r = rating(card, `RATING_POOL_${g.category.toUpperCase()}`)
        return (
          <span key={g.category} className="pn-stat">
            <CategoryIcon category={g.category} size={16} />
            <b>{r ? r.display_rating : '—'}</b>
            <span>{g.category}</span>
          </span>
        )
      })}
    </div>
  )
}

function GamesTab() {
  const games = useMyGames(15)
  if (games === null) return <p className="pn-muted">იტვირთება…</p>
  return <GameList games={games} compact empty="დასრულებული პარტია ჯერ არ გაქვს — დაიწყე პირველი!" />
}

function PlayersTab() {
  const gw = useGateway()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<{ rank: number; player: { player_id?: string; handle: string; deleted?: boolean }; display_rating: number }[] | null>(null)
  useEffect(() => {
    void gw.request({ type: 'leaderboard.get', rating_pool: 'BLITZ', limit: 10 }).then((r) => {
      setRows(errorCode(r) ? [] : ((r.payload as { rows?: typeof rows }).rows ?? []))
    }).catch(() => setRows([]))
  }, [gw])
  return (
    <div className="pp">
      <form
        className="pp-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (validPrefix(q)) nav(`/players?q=${encodeURIComponent(q.trim())}`)
        }}
      >
        <IconSearch size={18} />
        <input aria-label="მოთამაშის ძებნა მეტსახელით" placeholder="მოძებნე მეტსახელით…" maxLength={20} value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <div className="pp-head">საუკეთესო ბლიცში</div>
      {rows === null ? (
        <p className="pn-muted">იტვირთება…</p>
      ) : rows.length === 0 ? (
        <p className="pn-muted">დამკვიდრებული რეიტინგი ჯერ არავის აქვს.</p>
      ) : (
        <ol className="pp-list">
          {rows.map((r) => (
            <li key={r.player.player_id ?? r.player.handle}>
              <span className="pp-rank">{r.rank}</span>
              <Avatar handle={r.player.handle} size={28} />
              <PlayerName p={r.player} />
              <b>{r.display_rating}</b>
            </li>
          ))}
        </ol>
      )}
      <Link to="/leaderboard" className="sh-btn sh-btn-glass sh-btn-block">სრული ცხრილი</Link>
    </div>
  )
}
