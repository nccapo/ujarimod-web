import type { ReactNode } from 'react'
import { Link, Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { GoogleDone, Login, LoginLink, Signup, TOTP, VerifyEmail } from './pages/Auth'
import { Game } from './pages/Game'
import { GameRecord } from './pages/GameRecord'
import { Footer, Privacy, Rules, Terms } from './pages/Legal'
import { Ranking } from './pages/Ranking'
import { HeaderSearch, PlayerSearch } from './pages/Search'
import { Lobby } from './pages/Lobby'
import { Inbox, InboxBadge } from './pages/Inbox'
import { Leaderboard, Player } from './pages/Player'
import { TournamentGameBanner, TournamentPage, Tournaments } from './pages/Tournaments'
import { useSession } from './lib/session'

function Private({ children }: { children: ReactNode }) {
  const { me, loading, gateway } = useSession()
  if (loading) return <p className="muted">იტვირთება…</p>
  if (!me) return <Navigate to="/login" replace />
  if (!gateway) return null
  return <>{children}</>
}

export function App() {
  const { me, status, logout, gateway } = useSession()
  return (
    <>
      <header>
        <Link to="/" className="brand">♞ Ujarimod</Link>
        {me ? (
          <nav>
            <NavLink to="/play">თამაში</NavLink>
            <NavLink to="/tournaments">ტურნირები</NavLink>
            <NavLink to="/ranking">Ranking</NavLink>
            <NavLink to="/leaderboard">რეიტინგი</NavLink>
            <HeaderSearch />
            {gateway && <InboxBadge />}
            <NavLink to={`/player/${me.handle}`}>{me.handle}</NavLink>
            <span className={`dot ${status}`} title={status === 'ready' ? 'დაკავშირებულია' : 'კავშირი აღდგება…'} />
            <button className="link" onClick={() => void logout()}>გასვლა</button>
          </nav>
        ) : (
          <nav>
            <NavLink to="/ranking">Ranking</NavLink>
            <HeaderSearch />
            <NavLink to="/login">შესვლა</NavLink>
          </nav>
        )}
      </header>
      {me && status === 'offline' && <div className="banner">კავშირი გაწყდა — ვცდილობთ აღდგენას…</div>}
      {me && gateway && <TournamentGameBanner />}
      <main>
        <Routes>
          <Route path="/" element={<Navigate to={me ? '/play' : '/login'} replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/login/link" element={<LoginLink />} />
          <Route path="/login/signup" element={<Signup />} />
          <Route path="/login/totp" element={<TOTP />} />
          <Route path="/login/done" element={<GoogleDone />} />
          <Route path="/register" element={<Navigate to="/login" replace />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/play" element={<Private><Lobby /></Private>} />
          <Route path="/game/:id" element={<Private><Game /></Private>} />
          <Route path="/game/:id/moves" element={<Private><GameRecord /></Private>} />
          <Route path="/player/:handle" element={<Player />} />
          <Route path="/players" element={<PlayerSearch />} />
          <Route path="/ranking" element={<Ranking />} />
          <Route path="/rules" element={<Rules />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/leaderboard" element={<Private><Leaderboard /></Private>} />
          <Route path="/tournaments" element={<Private><Tournaments /></Private>} />
          <Route path="/tournament/:id" element={<Private><TournamentPage /></Private>} />
          <Route path="/inbox" element={<Private><Inbox /></Private>} />
          <Route path="*" element={<p className="muted">გვერდი ვერ მოიძებნა.</p>} />
        </Routes>
      </main>
      <Footer />
    </>
  )
}
