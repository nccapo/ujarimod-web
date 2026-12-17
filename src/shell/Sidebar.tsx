import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { isAdmin } from '../lib/fairplay'
import type { Me } from '../lib/identity'
import { useSession } from '../lib/session'
import { themeChoices, useTheme } from '../lib/theme'
import { backdropCredit, backdrops, useBackdrop } from '../lib/backdrops'
import { boardCredit, boardStyles, useBoardStyle } from '../lib/boards'
import { pieceSets, pieceUrl, usePieceSet } from '../lib/pieces'
import { useSoundOn } from '../lib/sound'
import { useInboxBadge } from '../pages/Inbox'
import { Avatar } from './Avatar'
import { Logo } from './Logo'
import { rating, useMyCard } from '../lib/useMyCard'
import {
  IconBars,
  IconBell,
  IconBlocked,
  IconBolt,
  IconBook,
  IconClipboard,
  IconClose,
  IconDots,
  IconFriends,
  IconGear,
  IconHistory,
  IconKey,
  IconLock,
  IconLogout,
  IconMedal,
  IconPage,
  IconPeople,
  IconPerson,
  IconPlay,
  IconPodium,
  IconRising,
  IconScales,
  IconSearch,
  IconShield,
  IconSignal,
  type IconComponent,
  IconEngine,
} from './icons'

type Sub = { label: string; to: string; icon: IconComponent }
type Item = { key: string; label: string; to: string; icon: IconComponent; match: (path: string) => boolean; groups?: Sub[][] }

/** nav is the sidebar for this player: signed out shows the public pages only. */
export function nav(me: Me | null): Item[] {
  const mine = me ? `/player/${me.handle}` : '/login'
  const other: Sub[] = [
    { label: 'თამაშის წესები', to: '/rules', icon: IconBook },
    { label: 'კონფიდენციალურობა', to: '/privacy', icon: IconLock },
    { label: 'მომსახურების პირობები', to: '/terms', icon: IconPage },
  ]
  if (!me)
    return [
      { key: 'play', label: 'თამაში', to: '/login', icon: IconPlay, match: (p) => p.startsWith('/login') },
      { key: 'ranking', label: 'Ranking', to: '/ranking', icon: IconBars, match: (p) => p === '/ranking' },
      { key: 'players', label: 'მოთამაშეები', to: '/players', icon: IconPeople, match: (p) => p.startsWith('/player') },
      { key: 'other', label: 'სხვა', to: '/rules', icon: IconDots, match: (p) => ['/rules', '/privacy', '/terms'].includes(p), groups: [other] },
    ]
  const staff: Sub[] = []
  if (me.roles?.includes('organizer')) staff.push({ label: 'ორგანიზატორი', to: '/organizer', icon: IconClipboard })
  if (isAdmin(me)) staff.push({ label: 'ადმინ პანელი', to: '/admin', icon: IconKey })
  return [
    {
      key: 'play',
      label: 'თამაში',
      to: '/play',
      icon: IconPlay,
      match: (p) => p === '/play' || p.startsWith('/play/') || p.startsWith('/game/'),
      groups: [
        [
          { label: 'ონლაინ თამაში', to: '/play/online', icon: IconBolt },
          { label: 'ბოტთან თამაში', to: '/play/bot', icon: IconEngine },
          { label: 'ტურნირები', to: '/tournaments', icon: IconMedal },
        ],
        [
          { label: 'ჩემი პარტიები', to: `${mine}#games`, icon: IconHistory },
          { label: 'რეიტინგების ცხრილი', to: '/leaderboard', icon: IconPodium },
        ],
      ],
    },
    {
      key: 'tournaments',
      label: 'ტურნირები',
      to: '/tournaments',
      icon: IconMedal,
      match: (p) => p.startsWith('/tournament'),
      groups: [
        [
          { label: 'ყველა ტურნირი', to: '/tournaments', icon: IconMedal },
          { label: 'Chessing Ranking', to: '/ranking', icon: IconBars },
        ],
      ],
    },
    {
      key: 'ranking',
      label: 'Ranking',
      to: '/ranking',
      icon: IconBars,
      match: (p) => p === '/ranking' || p === '/leaderboard',
      groups: [
        [
          { label: 'Chessing Ranking', to: '/ranking', icon: IconBars },
          { label: 'რეიტინგების ცხრილი', to: '/leaderboard', icon: IconPodium },
          { label: 'ჩემი ქულები', to: `${mine}#ranking`, icon: IconRising },
        ],
      ],
    },
    {
      key: 'players',
      label: 'მოთამაშეები',
      to: '/players',
      icon: IconPeople,
      match: (p) => p.startsWith('/player') || p === '/blocks' || p === '/verification' || p === '/account',
      groups: [
        [
          { label: 'მოთამაშის ძებნა', to: '/players', icon: IconSearch },
          { label: 'ჩემი პროფილი', to: mine, icon: IconPerson },
          { label: 'ანგარიში', to: '/account', icon: IconGear },
        ],
        [
          { label: 'ვერიფიკაცია', to: '/verification', icon: IconShield },
          { label: 'დაბლოკილები', to: '/blocks', icon: IconBlocked },
        ],
      ],
    },
    {
      key: 'other',
      label: 'სხვა',
      to: '/rules',
      icon: IconDots,
      match: (p) => ['/rules', '/privacy', '/terms', '/fairplay/reports', '/organizer'].includes(p),
      groups: [[{ label: 'ჩემი საჩივრები', to: '/fairplay/reports', icon: IconScales }, ...staff], other],
    },
  ]
}

/** Sidebar is the player's main navigation, chess-site style. */
export function Sidebar({ drawer, onClose }: { drawer: boolean; onClose: () => void }) {
  const { me } = useSession()
  const { pathname, hash } = useLocation()
  const items = nav(me)
  const [open, setOpen] = useState('')
  const timer = useRef<number | undefined>(undefined)

  // A new page closes the flyout and the mobile drawer.
  useEffect(() => {
    setOpen('')
    onClose()
  }, [pathname, hash]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen('')
        onClose()
      }
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  const enter = (key: string) => {
    window.clearTimeout(timer.current)
    // Moving between items swaps at once; the first open waits a moment so a
    // pointer crossing the sidebar does not flash every flyout.
    timer.current = window.setTimeout(() => setOpen(key), open ? 0 : 90)
  }
  const leave = () => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setOpen(''), 160)
  }

  return (
    <nav className={`sh-sidebar${drawer ? ' is-drawer' : ''}`} aria-label="მთავარი მენიუ">
      <div className="sh-sidebar-top">
        <Link to={me ? '/home' : '/login'} className="sh-logo" aria-label="Chessing — მთავარი">
          <Logo />
        </Link>
        {drawer && (
          <button type="button" className="sh-icon-btn sh-drawer-close" aria-label="მენიუს დახურვა" onClick={onClose}>
            <IconClose size={18} />
          </button>
        )}
      </div>

      <ul className="sh-nav">
        {items.map((it) => {
          const active = it.match(pathname)
          const Icon = it.icon
          return (
            <li
              key={it.key}
              className={`sh-nav-item${open === it.key ? ' is-open' : ''}`}
              onMouseEnter={() => it.groups && enter(it.key)}
              onMouseLeave={leave}
              onFocus={() => it.groups && setOpen(it.key)}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen('')
              }}
            >
              <NavLink
                to={it.to}
                className={`sh-link${active ? ' is-active' : ''}`}
                aria-haspopup={it.groups ? 'menu' : undefined}
                aria-expanded={it.groups ? open === it.key : undefined}
                onClick={() => setOpen('')}
              >
                <span className="sh-tile"><Icon size={24} /></span>
                <span className="sh-link-text">{it.label}</span>
              </NavLink>
              {it.groups && (
                <div className="sh-fly" role="menu" aria-label={it.label}>
                  <div className="sh-fly-panel">
                    <div className="sh-fly-title">{it.label}</div>
                    {it.groups.map((g, i) => (
                      <div className="sh-fly-group" key={i}>
                        {g.map((s) => {
                          const SIcon = s.icon
                          return (
                            <Link role="menuitem" key={s.to + s.label} to={s.to} className="sh-fly-link" onClick={() => setOpen('')}>
                              <span className="sh-tile"><SIcon size={22} /></span>
                              <span>{s.label}</span>
                            </Link>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {drawer && it.groups && active && (
                <div className="sh-drawer-sub">
                  {it.groups.flat().map((s) => (
                    <Link key={s.to + s.label} to={s.to} className="sh-drawer-sublink">{s.label}</Link>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <div className="sh-sidebar-bottom">
        <SearchRow />
        {me ? <Signed me={me} /> : <SignedOut />}
      </div>
    </nav>
  )
}

function SearchRow() {
  const navTo = useNavigate()
  const [on, setOn] = useState(false)
  const [v, setV] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const q = v.trim()
    if (!q) return
    navTo(`/players?q=${encodeURIComponent(q)}`)
    setV('')
    setOn(false)
  }
  if (!on)
    return (
      <button type="button" className="sh-search" onClick={() => setOn(true)} aria-label="მოთამაშის ძებნა">
        <IconSearch size={20} className="sh-mono" />
        <span className="sh-link-text">ძებნა</span>
      </button>
    )
  return (
    <form className="sh-search-form" role="search" onSubmit={submit}>
      <IconSearch size={20} className="sh-mono" />
      <input
        autoFocus
        aria-label="მოთამაშის ძებნა მეტსახელით"
        placeholder="მოთამაშე…"
        maxLength={20}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => !v && setOn(false)}
        onKeyDown={(e) => e.key === 'Escape' && (setV(''), setOn(false))}
      />
    </form>
  )
}

function Signed({ me }: { me: Me }) {
  const { gateway, status } = useSession()
  return (
    <>
      {gateway ? <MeRated me={me} /> : <MeRow me={me} />}
      <div className="sh-tools">
        <NavLink to="/players" className="sh-tool" aria-label="მოთამაშეები" title="მოთამაშეები">
          <IconFriends size={20} />
        </NavLink>
        {gateway ? <Bell /> : <span className="sh-tool" />}
        <span
          className={`sh-tool sh-status is-${status}`}
          role="status"
          title={status === 'ready' ? 'დაკავშირებულია' : status === 'offline' ? 'კავშირი გაწყდა — ვცდილობთ აღდგენას' : 'უკავშირდება…'}
          aria-label={status === 'ready' ? 'დაკავშირებულია' : 'კავშირი აღდგება'}
        >
          <IconSignal size={20} />
        </span>
        <Settings />
      </div>
    </>
  )
}

/** MeRow is the player's own line: avatar, handle and the Blitz rating once known. */
function MeRow({ me, note }: { me: Me; note?: string }) {
  return (
    <NavLink to={`/player/${me.handle}`} className="sh-me" title={me.handle}>
      <Avatar handle={me.handle} size={40} me />
      <span className="sh-me-who">
        <b>{me.handle}</b>
        {note && <small>{note}</small>}
      </span>
    </NavLink>
  )
}

/**
 * MeRated reads the player's card (it needs the gateway) for MeRow's rating.
 * The sidebar outlives pages, so the card re-reads on a new page and when
 * the tab is shown again (throttled), or a rating won on the board stays old.
 */
function MeRated({ me }: { me: Me }) {
  const { pathname } = useLocation()
  const blitz = rating(useMyCard(pathname), 'RATING_POOL_BLITZ')
  return <MeRow me={me} note={blitz ? `${blitz.display_rating} · Blitz` : undefined} />
}

function Bell() {
  const b = useInboxBadge()
  return (
    <NavLink to="/inbox" className="sh-tool" aria-label={b ? `შეტყობინებები, ${b} წაუკითხავი` : 'შეტყობინებები'} title="შეტყობინებები">
      <IconBell size={20} />
      {b && <span className="sh-badge">{b}</span>}
    </NavLink>
  )
}

function SignedOut() {
  return (
    <div className="sh-auth">
      <Link to="/login" className="sh-btn sh-btn-primary sh-btn-block">შესვლა</Link>
      <div className="sh-tools">
        <Settings />
      </div>
    </div>
  )
}

/** Settings is the gear's popover: theme, piece set, board, background, sound and sign-out. */
function Settings() {
  const { me, logout } = useSession()
  const { choice, pick } = useTheme()
  const pieces = usePieceSet()
  const board = useBoardStyle()
  const set = pieceSets.find((c) => c.key === pieces.set) ?? pieceSets[0]
  const style = boardStyles.find((b) => b.key === board.style) ?? boardStyles[0]
  const bg = useBackdrop()
  const back = backdrops.find((b) => b.key === bg.backdrop) ?? backdrops[0]
  const sound = useSoundOn()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', away)
    window.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <div className="sh-settings" ref={ref}>
      <button type="button" className="sh-tool" aria-label="პარამეტრები" title="პარამეტრები" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <IconGear size={20} />
      </button>
      {open && (
        <div className="sh-pop" role="dialog" aria-label="პარამეტრები">
          <div className="sh-pop-label">თემა</div>
          <div className="sh-seg" role="group" aria-label="თემა">
            {themeChoices.map((c) => (
              <button key={c.key} type="button" aria-pressed={choice === c.key} onClick={() => pick(c.key)}>
                {c.label}
              </button>
            ))}
          </div>
          <p className="sh-pop-note">„სისტემა“ აქ მუქ თემას ნიშნავს; ღია თემა მხოლოდ არჩევით ირთვება.</p>
          <div className="sh-pop-label sh-pop-label-gap">ფიგურები: {set.label}</div>
          <div className="sh-picks" role="group" aria-label="ფიგურები">
            {pieceSets.map((c) => (
              <button key={c.key} type="button" aria-pressed={pieces.set === c.key} aria-label={c.label} title={c.label} onClick={() => pieces.pick(c.key)}>
                <img src={pieceUrl(c.key, 'wN')} alt="" />
              </button>
            ))}
          </div>
          <p className="sh-pop-note">{set.credit}</p>
          <div className="sh-pop-label sh-pop-label-gap">დაფა: {style.label}</div>
          <div className="sh-picks" role="group" aria-label="დაფა">
            {boardStyles.map((b) => (
              <button
                key={b.key}
                type="button"
                className={`sh-pick-board is-${b.key}`}
                style={{ '--pick-light': b.light, '--pick-dark': b.dark } as CSSProperties}
                aria-pressed={board.style === b.key}
                aria-label={b.label}
                title={b.label}
                onClick={() => board.pick(b.key)}
              />
            ))}
          </div>
          {style.photo && <p className="sh-pop-note">{boardCredit}</p>}
          <div className="sh-pop-label sh-pop-label-gap">ფონი: {back.label}</div>
          <div className="sh-picks sh-picks-bg" role="group" aria-label="ფონი">
            {backdrops.map((b) => (
              <button
                key={b.key}
                type="button"
                className={`sh-pick-bg is-${b.key}`}
                aria-pressed={bg.backdrop === b.key}
                aria-label={b.label}
                title={b.label}
                onClick={() => bg.pick(b.key)}
              />
            ))}
          </div>
          {back.photo && <p className="sh-pop-note">{backdropCredit}</p>}
          <div className="sh-pop-label sh-pop-label-gap">ხმა</div>
          <div className="sh-seg" role="group" aria-label="ხმა">
            <button type="button" aria-pressed={sound.on} onClick={() => sound.pick(true)}>
              ჩართული
            </button>
            <button type="button" aria-pressed={!sound.on} onClick={() => sound.pick(false)}>
              გამორთული
            </button>
          </div>
          {me && (
            <Link to="/account" className="sh-pop-link" onClick={() => setOpen(false)}>
              <IconGear size={18} /> ანგარიში
            </Link>
          )}
          {me && (
            <PopLink onClick={() => void logout()}>
              <IconLogout size={18} /> გასვლა
            </PopLink>
          )}
        </div>
      )}
    </div>
  )
}

function PopLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="sh-pop-link" onClick={onClick}>
      {children}
    </button>
  )
}
