import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { errorCode } from '../lib/gateway'
import { isAdmin, type Case } from '../lib/fairplay'
import { useSession } from '../lib/session'
import type { Tournament } from '../lib/tournament'
import { verification } from '../lib/verification'
import {
  envName,
  readChoice,
  resolveTheme,
  summarizeTournaments,
  summarizeVerifications,
  tbilisi,
  THEME_KEY,
  type ThemeChoice,
  type TournamentSummary,
  type VerificationSummary,
} from './model'
import './admin.css'

// The admin panel's Shell (bible: admin-design-brief.md §4): sidebar, top
// bar, theme switch and the connection bar. Pages render in <Outlet />.

type Read<T> = T | 'error' | undefined
export type Counts = {
  verifications: Read<VerificationSummary>
  cases: Read<{ open: number; oldest?: string }>
  tournaments: Read<TournamentSummary>
  at: number
  /** refresh reads the counters again, after a page changed a queue. */
  refresh: () => void
}

export const useCounts = () => useOutletContext<Counts>()

const env = envName(import.meta.env.DEV, import.meta.env.VITE_UJR_ENV)

function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(() => readChoice(localStorage.getItem(THEME_KEY)))
  const [prefersDark, setPrefersDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)')
    const on = () => setPrefersDark(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  const pick = (c: ThemeChoice) => {
    setChoice(c)
    if (c === 'system') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, c)
  }
  return { choice, theme: resolveTheme(choice, prefersDark), pick }
}

/** useAdminCounts reads the queues behind the sidebar counters and Home, again on every page change and reconnect. */
function useAdminCounts(): Counts {
  const { me, gateway, token } = useSession()
  const admin = isAdmin(me)
  const { pathname } = useLocation()
  const [counts, setCounts] = useState<Omit<Counts, 'refresh'>>({ verifications: undefined, cases: undefined, tournaments: undefined, at: Date.now() })

  const read = useCallback(async () => {
    if (!gateway || !admin) return
    const now = Date.now()
    const [v, c, t] = await Promise.all([
      token()
        .then((tk) => verification.queue(tk, 'SUBMITTED'))
        .then((r) => summarizeVerifications(r.requests ?? [], now))
        .catch(() => 'error' as const),
      gateway
        .request({ type: 'fairplay.cases', statuses: ['OPEN'], limit: 100 })
        .then((r) => {
          if (errorCode(r)) return 'error' as const
          const cases = (r.payload as { cases?: Case[] } | undefined)?.cases ?? []
          const oldest = cases.map((x) => x.opened_at).filter(Boolean).sort()[0]
          return { open: cases.length, oldest }
        })
        .catch(() => 'error' as const),
      gateway
        .request({ type: 'tournament.list', statuses: ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'RUNNING', 'ON_HOLD'], limit: 50 })
        .then((r) => {
          if (errorCode(r)) return 'error' as const
          return summarizeTournaments((r.payload as { tournaments?: Tournament[] } | undefined)?.tournaments ?? [], now)
        })
        .catch(() => 'error' as const),
    ])
    setCounts({ verifications: v, cases: c, tournaments: t, at: now })
  }, [gateway, token, admin])

  useEffect(() => {
    void read()
  }, [read, pathname])
  useEffect(() => gateway?.on('ready', () => void read()), [gateway, read])
  return { ...counts, refresh: () => void read() }
}

function Count({ n }: { n: Read<{ total?: number; open?: number }> }) {
  if (!n || n === 'error') return null
  const v = n.total ?? n.open ?? 0
  return v > 0 ? <span className="ua-count">{v}</span> : null
}

function Shell({ children, counts }: { children: ReactNode; counts: Counts }) {
  const { me, status, logout } = useSession()
  const { choice, theme, pick } = useTheme()
  const [clock, setClock] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setClock(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])
  const choices: { key: ThemeChoice; label: string }[] = [
    { key: 'system', label: 'სისტემა' },
    { key: 'light', label: 'ღია' },
    { key: 'dark', label: 'მუქი' },
  ]
  return (
    <div className="ua-root" data-theme={theme}>
      {status === 'offline' && (
        <div className="ua-offline" role="alert">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M2 2l12 12M5.5 8.6a3.6 3.6 0 0 1 2.2-.85M3.2 6.2a7 7 0 0 1 2.3-1.45M10.6 8.7c.3.18.6.4.85.66M12.8 6.25a7 7 0 0 0-3.3-1.75M8 11.75v.01" strokeLinecap="round" />
          </svg>
          <strong>Gateway-თან კავშირი დაიკარგა.</strong>
          <span style={{ flex: '1 1 320px' }}>ნაჩვენებია ბოლო ცნობილი მდგომარეობა. სანამ კავშირი აღდგება, ქმედებები არ გააგზავნო.</span>
          <span className="ua-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span className="ua-spin" aria-hidden="true" />ხელახლა ვუკავშირდებით…
          </span>
        </div>
      )}
      <div className="ua-shell">
        <aside className="ua-sidebar">
          <Link to="/admin" className="ua-wordmark">
            <strong>Ujarimod</strong>
            <span>· ადმინი</span>
          </Link>
          <nav className="ua-nav" aria-label="ადმინის განყოფილებები">
            <NavLink to="/admin" end className="ua-nav-item"><span>მთავარი</span></NavLink>
            <NavLink to="/admin/verifications" className="ua-nav-item"><span>ვერიფიკაციები</span><Count n={counts.verifications} /></NavLink>
            <NavLink to="/admin/fairplay" className="ua-nav-item"><span>Fair Play</span><Count n={counts.cases} /></NavLink>
            <NavLink to="/admin/incidents" className="ua-nav-item"><span>ინციდენტები</span></NavLink>
            <NavLink to="/admin/tournaments" className="ua-nav-item"><span>ტურნირები</span></NavLink>
            <div className="ua-nav-sep" />
            <span className="ua-nav-item" aria-disabled="true" title="დღეს CLI-თ კეთდება">
              <span>მომხმარებლები</span><span className="ua-badge ua-badge--info ua-badge--plain">მომავალი</span>
            </span>
            <span className="ua-nav-item" aria-disabled="true" title="დღეს CLI-თ კეთდება">
              <span>აუდიტი</span><span className="ua-badge ua-badge--info ua-badge--plain">მომავალი</span>
            </span>
          </nav>
          <div className="ua-sidebar-foot">
            <span>დრო: Asia/Tbilisi</span>
            <span className="ua-num">{tbilisi(clock)}</span>
            <Link to="/play" className="ua-muted">← მოთამაშის გვერდი</Link>
          </div>
        </aside>
        <div className="ua-body">
          <header className="ua-topbar">
            <span className={`ua-env ua-env--${env}`}>{env}</span>
            <div className="ua-topbar-spacer" />
            <div className="ua-who">
              <span>{me?.handle}</span>
              <span className="ua-badge ua-badge--success">TOTP</span>
            </div>
            <div className="ua-seg" role="group" aria-label="თემა">
              {choices.map((c) => (
                <button key={c.key} type="button" aria-pressed={choice === c.key} onClick={() => pick(c.key)}>{c.label}</button>
              ))}
            </div>
            <button type="button" className="ua-btn ua-btn--text ua-btn--sm" onClick={() => void logout()}>გასვლა</button>
          </header>
          <main className="ua-main">{children}</main>
        </div>
      </div>
    </div>
  )
}

/** AdminLayout guards the panel: signed in, connected and with the admin role (TOTP is checked at sign-in). */
export function AdminLayout() {
  const { me, loading, gateway } = useSession()
  const counts = useAdminCounts()
  if (loading) return <p className="muted">იტვირთება…</p>
  if (!me) return <Navigate to="/login" replace />
  if (!gateway) return null
  if (!isAdmin(me)) return <p className="muted" style={{ padding: 24 }}>ეს გვერდი მხოლოდ ადმინისტრატორისთვისაა.</p>
  return (
    <Shell counts={counts}>
      <Outlet context={counts} />
    </Shell>
  )
}
