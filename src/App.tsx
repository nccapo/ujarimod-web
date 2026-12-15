import type { ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { GoogleDone, Login, LoginLink, Signup, TOTP, TOTPSetupPage, VerifyEmail } from './pages/Auth'
import { Game } from './pages/Game'
import { GameRecord } from './pages/GameRecord'
import { Analysis } from './pages/Analysis'
import { Review } from './pages/Review'
import { Footer, Privacy, Rules, Terms } from './pages/Legal'
import { Ranking } from './pages/Ranking'
import { PlayerSearch } from './pages/Search'
import { Lobby } from './pages/Lobby'
import { Inbox } from './pages/Inbox'
import { AdminLayout } from './admin/AdminLayout'
import { AdminHome } from './admin/AdminHome'
import { AdminIncidents, AdminTournaments } from './admin/AdminPages'
import { FairPlayCase, FairPlayCases } from './admin/FairPlay'
import { Verifications } from './admin/Verifications'
import { UserCard, Users } from './admin/Users'
import { Audit } from './admin/Audit'
import { Invites } from './admin/Invites'
import { AdminTournament } from './admin/Tournament'
import { MyReports } from './pages/FairPlay'
import { Leaderboard } from './pages/Player'
import { Profile } from './pages/profile/Profile'
import { Overview } from './pages/profile/Overview'
import { GamesTab } from './pages/profile/GamesTab'
import { StatsTab } from './pages/profile/StatsTab'
import { AwardsTab } from './pages/profile/AwardsTab'
import { TournamentGameBanner, TournamentPage, Tournaments } from './pages/Tournaments'
import { useSession } from './lib/session'
import { Verification } from './pages/Verification'
import { Organizer } from './pages/Organizer'
import { Blocks } from './pages/Blocks'
import { Account, AccountClosed } from './pages/Account'
import { Home } from './pages/Home'
import { PlayHub } from './pages/PlayHub'
import { BotGame } from './pages/BotGame'
import { Shell } from './shell/Shell'
import { boardPage } from './shell/routes'

function Private({ children }: { children: ReactNode }) {
  const { me, loading, gateway, closed } = useSession()
  if (loading) return <p className="muted sh-loading">იტვირთება…</p>
  if (!me) return <Navigate to={closed ? '/account/closed' : '/login'} replace />
  if (!gateway) return null
  return <>{children}</>
}

// The admin panel has its own Shell (admin/AdminLayout) instead of the
// player header, nav and footer.
function AdminApp() {
  return (
    <Routes>
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<AdminHome />} />
        <Route path="verifications" element={<Verifications />} />
        <Route path="fairplay" element={<FairPlayCases />} />
        <Route path="fairplay/case/:id" element={<FairPlayCase />} />
        <Route path="incidents" element={<AdminIncidents />} />
        <Route path="tournaments" element={<AdminTournaments />} />
        <Route path="tournaments/:id" element={<AdminTournament />} />
        <Route path="users" element={<Users />} />
        <Route path="users/:accountId" element={<UserCard />} />
        <Route path="invites" element={<Invites />} />
        <Route path="audit" element={<Audit />} />
        <Route path="*" element={<p className="ua-muted">გვერდი ვერ მოიძებნა.</p>} />
      </Route>
    </Routes>
  )
}


export function App() {
  const { me, status, gateway } = useSession()
  const { pathname } = useLocation()
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return <AdminApp />
  const board = boardPage(pathname)
  return (
    <Shell
      banners={
        <>
          {me && status === 'offline' && <div className="sh-banner is-danger" role="status">კავშირი გაწყდა — ვცდილობთ აღდგენას…</div>}
          {me && gateway && <TournamentGameBanner />}
        </>
      }
      footer={board ? undefined : <Footer />}
    >
      <main className={board ? 'sh-stage' : 'sh-page'}>
        <Routes>
          <Route path="/" element={<Navigate to={me ? '/home' : '/login'} replace />} />
          <Route path="/home" element={<Private><Home /></Private>} />
          <Route path="/login" element={<Login />} />
          <Route path="/login/link" element={<LoginLink />} />
          <Route path="/login/signup" element={<Signup />} />
          <Route path="/login/totp" element={<TOTP />} />
          <Route path="/login/totp/setup" element={<TOTPSetupPage />} />
          <Route path="/login/done" element={<GoogleDone />} />
          <Route path="/register" element={<Navigate to="/login" replace />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/play" element={<Private><PlayHub /></Private>} />
          <Route path="/play/online" element={<Private><Lobby /></Private>} />
          <Route path="/play/bot" element={<Private><BotGame /></Private>} />
          <Route path="/game/:id" element={<Private><Game /></Private>} />
          <Route path="/game/:id/moves" element={<GameRecord />} />
          <Route path="/game/:id/analysis" element={<Private><Analysis /></Private>} />
          <Route path="/game/:id/review" element={<Private><Review /></Private>} />
          <Route path="/player/:handle" element={<Profile />}>
            <Route index element={<Overview />} />
            <Route path="games" element={<GamesTab />} />
            <Route path="stats" element={<StatsTab />} />
            <Route path="stats/:pool" element={<StatsTab />} />
            <Route path="awards" element={<AwardsTab />} />
          </Route>
          <Route path="/players" element={<PlayerSearch />} />
          <Route path="/ranking" element={<Ranking />} />
          <Route path="/rules" element={<Rules />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/leaderboard" element={<Private><Leaderboard /></Private>} />
          <Route path="/tournaments" element={<Private><Tournaments /></Private>} />
          <Route path="/tournament/:id" element={<Private><TournamentPage /></Private>} />
          <Route path="/inbox" element={<Private><Inbox /></Private>} />
          <Route path="/verification" element={<Private><Verification /></Private>} />
          <Route path="/organizer" element={<Private><Organizer /></Private>} />
          <Route path="/blocks" element={<Private><Blocks /></Private>} />
          <Route path="/account" element={<Private><Account /></Private>} />
          <Route path="/account/closed" element={<AccountClosed />} />
          <Route path="/fairplay/reports" element={<Private><MyReports /></Private>} />
          <Route path="*" element={<p className="muted">გვერდი ვერ მოიძებნა.</p>} />
        </Routes>
      </main>
    </Shell>
  )
}
