import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useOutletContext, useParams } from 'react-router-dom'
import { FreshnessNote } from '../../components/Freshness'
import { blockFailure, blockMsg, blocksQuery, isBlocked, unblockMsg, type BlockedPlayer } from '../../lib/blocks'
import type { Freshness } from '../../lib/freshness'
import { command, errorCode } from '../../lib/gateway'
import { since, shortDate } from '../../lib/profile'
import { notFound, type Card, type GameRow, type Reader } from '../../lib/reads'
import { useSession } from '../../lib/session'
import { useReader } from '../../lib/useReader'
import { verification } from '../../lib/verification'
import { Avatar } from '../../shell/Avatar'
import { DELETED_LABEL } from '../../lib/deleted'
import { IconDots, IconSilhouette } from '../../shell/icons'
import { ReportPlayer } from '../FairPlay'
import './profile.css'

/**
 * The player profile at /player/:handle, laid out like a chess-site member
 * page: a header card, a sticky tab bar and the tab (Overview, Games, Stats,
 * Awards). Signed out it reads the Gateway's public routes (handle, ratings,
 * games, Ranking points; no display names); signed in it uses the socket.
 * Everything a tab shows comes from the backend; what a chess-site profile
 * has and Ujarimod does not serve yet is listed in
 * docs/profile-backend-backlog.md.
 */

export type ProfileCtx = {
  handle: string
  card: Card
  /** The socket when signed in, the public routes otherwise. */
  reader: Reader
  freshness?: Freshness
  /** Verified FIDE title, "" when none. */
  title: string
  own: boolean
  signedIn: boolean
  /** Games loaded so far, newest first. */
  games: GameRow[]
  /** True once the first page has arrived. */
  gamesReady: boolean
  /** True when every game has been loaded. */
  allLoaded: boolean
  loadingMore: boolean
  more: () => Promise<void>
  /** loadUpTo pages until at least n games are loaded (or there are no more). */
  loadUpTo: (n: number) => Promise<void>
}

export const useProfile = () => useOutletContext<ProfileCtx>()

const PAGE = 50

export function Profile() {
  const { handle = '' } = useParams()
  const { me, gateway } = useSession()
  const reader = useReader()
  const { hash } = useLocation()
  const [card, setCard] = useState<Card | null>(null)
  const [freshness, setFreshness] = useState<Freshness | undefined>()
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const [games, setGames] = useState<GameRow[]>([])
  const [gamesReady, setGamesReady] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  // The paging state lives in a ref so loadUpTo can loop without stale closures.
  const paging = useRef({ cursor: '', done: false, busy: null as Promise<void> | null, games: [] as GameRow[], live: true })

  useEffect(() => {
    if (!reader) return
    const p = { cursor: '', done: false, busy: null as Promise<void> | null, games: [] as GameRow[], live: true }
    paging.current = p
    setCard(null)
    setTitle('')
    setError('')
    setGames([])
    setGamesReady(false)
    reader
      .card(handle)
      .then(async (c) => {
        if (!p.live) return
        setCard(c.card)
        setFreshness(c.freshness)
        if (c.card.player.player_id && !c.card.player.deleted) void verification.profileTitle(c.card.player.player_id).then((t) => p.live && setTitle(t))
        // The first page counts as the request in flight, so a tab that asks
        // for more games right away waits for it instead of fetching it again.
        const first = reader.games(c.card, undefined, PAGE).then(
          (g) => {
            if (!p.live) return
            p.games = g.games
            p.cursor = g.next_cursor ?? ''
            p.done = !p.cursor
          },
          () => {
            p.done = true
          },
        )
        p.busy = first
        await first
        p.busy = null
        if (!p.live) return
        setGames(p.games)
        setGamesReady(true)
      })
      .catch((e) => p.live && setError(notFound(e) ? 'მოთამაშე ვერ მოიძებნა.' : 'მონაცემები ვერ ჩაიტვირთა. სცადე მოგვიანებით.'))
    return () => {
      p.live = false
    }
  }, [reader, handle])

  const more = useCallback(async () => {
    const p = paging.current
    if (p.busy) return p.busy
    if (!reader || !card || p.done) return
    setLoadingMore(true)
    p.busy = reader
      .games(card, p.cursor, PAGE)
      .then((g) => {
        if (!p.live) return
        const seen = new Set(p.games.map((x) => x.game_id))
        p.games = [...p.games, ...g.games.filter((x) => !seen.has(x.game_id))]
        p.cursor = g.next_cursor ?? ''
        p.done = !p.cursor
        setGames(p.games)
      })
      .catch(() => {
        // Keep what is loaded; the button stays for another try.
      })
      .finally(() => {
        p.busy = null
        if (p.live) setLoadingMore(false)
      })
    return p.busy
  }, [reader, card])

  const loadUpTo = useCallback(
    async (n: number) => {
      const p = paging.current
      while (p.live && !p.done && p.games.length < n) {
        const before = p.games.length
        await more()
        if (p.games.length === before) break
      }
    },
    [more],
  )

  // Old links: /player/x#games and /player/x#ranking now have their own tabs.
  if (hash === '#games') return <Navigate to={`/player/${handle}/games`} replace />
  if (hash === '#ranking') return <Navigate to={`/player/${handle}/awards`} replace />

  if (error)
    return (
      <div className="pf">
        <section className="pf-section pf-missing">
          <IconSilhouette size={64} />
          <h1>{error}</h1>
          <p>
            შეამოწმე სახელი ან იპოვე მოთამაშე <Link to="/ranking">Ranking-ის ცხრილში</Link>.
          </p>
        </section>
      </div>
    )
  if (!card) return <ProfileSkeleton />
  // A closed account (OPEN-I05): its games and results stay, under "deleted player", but the profile is gone.
  if (card.player.deleted)
    return (
      <div className="pf">
        <section className="pf-section pf-missing">
          <IconSilhouette size={64} />
          <h1>ეს ანგარიში წაშლილია</h1>
          <p className="deleted-player">{DELETED_LABEL}</p>
          <p>მოთამაშემ ანგარიში დახურა. მისი პარტიები და შედეგები რჩება სახელით „{DELETED_LABEL}“, პროფილი კი აღარ არსებობს.</p>
        </section>
      </div>
    )

  const own = !!me && me.account_id === card.player.player_id
  const ctx: ProfileCtx = {
    handle: card.player.handle,
    card,
    reader: reader!,
    freshness,
    title,
    own,
    signedIn: !!me && !!gateway,
    games,
    gamesReady,
    allLoaded: gamesReady && paging.current.done,
    loadingMore,
    more,
    loadUpTo,
  }
  return (
    <div className="pf">
      <Header ctx={ctx} />
      <Tabs handle={card.player.handle} />
      <FreshnessNote freshness={freshness} sources={['identity_through', 'game_through', 'rating_through']} />
      <Outlet context={ctx} />
    </div>
  )
}

function ProfileSkeleton() {
  return (
    <div className="pf" aria-busy="true">
      <section className="pf-head">
        <div className="pf-head-grid">
          <span className="pf-skel pf-skel-avatar" />
          <div className="pf-info">
            <span className="pf-skel" style={{ width: 220, height: 24 }} />
            <span className="pf-skel" style={{ width: 140, height: 18, marginTop: 12 }} />
          </div>
        </div>
      </section>
      <nav className="pf-tabs" />
      <p className="pf-muted">იტვირთება…</p>
    </div>
  )
}

function Header({ ctx }: { ctx: ProfileCtx }) {
  const { me } = useSession()
  const { card, own, title } = ctx
  const rec = card.record ?? {}
  const name = card.player.display_name
  const joined = own ? me?.created_at : undefined
  const lastGame = card.last_game_at
  return (
    <section className="pf-head">
      <div className="pf-head-grid">
        <div className="pf-avatar-wrap">
          <Avatar handle={card.player.handle} size={112} className="pf-avatar" />
        </div>
        <div className="pf-info">
          <div className="pf-name-row">
            {title && <span className="pf-title" title="დადასტურებული FIDE ტიტული">{title}</span>}
            <h1 className="pf-handle">{card.player.handle}</h1>
          </div>
          {name && <div className="pf-realname">{name}</div>}
        </div>
        <div className="pf-actions">
          <Actions ctx={ctx} />
        </div>
        <div className="pf-details">
          {joined && (
            <span className="pf-detail"><b>{shortDate(joined)}</b> გაწევრიანდა</span>
          )}
          <span className="pf-detail"><b>{Number(rec.games ?? 0).toLocaleString('ka-GE')}</b> პარტია</span>
          {card.ranking && (
            <Link to={`/player/${card.player.handle}/awards`} className="pf-detail"><b>#{card.ranking.rank}</b> Ranking</Link>
          )}
          {own ? (
            <span className="pf-detail"><b>ონლაინ ახლა</b></span>
          ) : lastGame ? (
            <span className="pf-detail">ბოლო პარტია <b>{since(lastGame)}</b></span>
          ) : null}
        </div>
      </div>
    </section>
  )
}

/** Actions are the header's buttons: own profile or another player's. */
function Actions({ ctx }: { ctx: ProfileCtx }) {
  const { me, gateway } = useSession()
  const [menu, setMenu] = useState(false)
  const [report, setReport] = useState(false)
  const [copied, setCopied] = useState(false)
  const id = ctx.card.player.player_id
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [menu])

  const copy = () => {
    void navigator.clipboard?.writeText(`${location.origin}/player/${ctx.handle}`).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
    setMenu(false)
  }

  if (!me || !gateway) {
    return (
      <Link to="/login" className="sh-btn sh-btn-glass pf-btn-small">შესვლა</Link>
    )
  }
  return (
    <>
      {ctx.own && <Link to="/verification" className="sh-btn sh-btn-glass pf-btn-small">ტიტულის დადასტურება</Link>}
      <div className="pf-menu" ref={ref}>
        <button
          type="button"
          className={`sh-btn sh-btn-glass ${ctx.own ? 'pf-btn-small pf-btn-icon-small' : 'pf-btn-icon'}`}
          aria-label="მეტი მოქმედება"
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu((m) => !m)}
        >
          <IconDots size={20} />
        </button>
        {menu && (
          <div className="pf-menu-pop" role="menu">
            <button type="button" role="menuitem" className="pf-menu-item" onClick={copy}>პროფილის ბმულის კოპირება</button>
            {ctx.own ? (
              <>
                <Link role="menuitem" className="pf-menu-item" to="/blocks">დაბლოკილი მოთამაშეები</Link>
                <Link role="menuitem" className="pf-menu-item" to="/fairplay/reports">ჩემი საჩივრები</Link>
              </>
            ) : (
              id && (
                <>
                  <BlockItem playerId={id} handle={ctx.handle} onDone={() => setMenu(false)} />
                  <button type="button" role="menuitem" className="pf-menu-item is-danger" onClick={() => { setReport(true); setMenu(false) }}>
                    საჩივრის შეტანა
                  </button>
                </>
              )
            )}
          </div>
        )}
        {copied && <span className="pf-toast" role="status">ბმული დაკოპირდა</span>}
      </div>
      {report && id && (
        <div className="pf-report">
          <ReportPlayer playerId={id} startOpen onClose={() => setReport(false)} />
        </div>
      )}
    </>
  )
}

function BlockItem({ playerId, handle, onDone }: { playerId: string; handle: string; onDone: () => void }) {
  const { gateway } = useSession()
  const [list, setList] = useState<BlockedPlayer[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!gateway) return
    void gateway.request(blocksQuery).then((r) => {
      if (!errorCode(r)) setList((r.payload as { blocks?: BlockedPlayer[] }).blocks ?? [])
    }).catch(() => undefined)
  }, [gateway, playerId])

  if (!gateway || list === null) return null
  const blocked = isBlocked(list, playerId)
  const toggle = async () => {
    if (!blocked && !confirm(`დავბლოკოთ @${handle}? ერთმანეთს ვეღარ ნახავთ და მეგობრულ პარტიაში არ დაგაწყვილებენ. მას ამის შესახებ არ ეცნობება.`)) return
    setBusy(true)
    setError('')
    const r = await command(gateway, blocked ? unblockMsg(playerId) : blockMsg(playerId, handle))
    setBusy(false)
    const c = r ? errorCode(r) : 'DISCONNECTED'
    if (c) return setError(blockFailure(c))
    setList(blocked ? list.filter((b) => b.player_id !== playerId) : [...list, { player_id: playerId, handle }])
    onDone()
  }
  return (
    <>
      <button type="button" role="menuitem" className="pf-menu-item" disabled={busy} onClick={() => void toggle()}>
        {blocked ? 'განბლოკვა' : 'დაბლოკვა'}
      </button>
      {error && <span className="pf-menu-error">{error}</span>}
    </>
  )
}

const tabs = [
  { to: '', label: 'მიმოხილვა', end: true },
  { to: 'games', label: 'პარტიები' },
  { to: 'stats', label: 'სტატისტიკა' },
  { to: 'awards', label: 'ჯილდოები' },
]

function Tabs({ handle }: { handle: string }) {
  return (
    <nav className="pf-tabs" aria-label="პროფილის განყოფილებები">
      <div className="pf-tabs-scroll">
        {tabs.map((t) => (
          <NavLink key={t.to} to={`/player/${handle}${t.to ? `/${t.to}` : ''}`} end={t.end} className={({ isActive }) => `pf-tab${isActive ? ' is-active' : ''}`}>
            {t.label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
