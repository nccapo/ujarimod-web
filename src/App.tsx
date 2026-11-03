import type { ReactNode } from 'react'
import { Link, Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { Login, Register, VerifyEmail } from './pages/Auth'
import { Game } from './pages/Game'
import { Lobby } from './pages/Lobby'
import { Leaderboard, Player } from './pages/Player'
import { useSession } from './lib/session'

function Private({ children }: { children: ReactNode }) {
  const { me, loading, gateway } = useSession()
  if (loading) return <p className="muted">იტვირთება…</p>
  if (!me) return <Navigate to="/login" replace />
  if (!gateway) return null
  return <>{children}</>
}

export function App() {
  const { me, status, logout } = useSession()
  return (
    <>
      <header>
        <Link to="/" className="brand">♞ Ujarimod</Link>
        {me && (
          <nav>
            <NavLink to="/play">თამაში</NavLink>
            <NavLink to="/leaderboard">რეიტინგი</NavLink>
            <NavLink to={`/player/${me.handle}`}>{me.handle}</NavLink>
            <span className={`dot ${status}`} title={status === 'ready' ? 'დაკავშირებულია' : 'კავშირი აღდგება…'} />
            <button className="link" onClick={() => void logout()}>გასვლა</button>
          </nav>
        )}
      </header>
      {me && status === 'offline' && <div className="banner">კავშირი გაწყდა — ვცდილობთ აღდგენას…</div>}
      <main>
        <Routes>
          <Route path="/" element={<Navigate to={me ? '/play' : '/login'} replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/play" element={<Private><Lobby /></Private>} />
          <Route path="/game/:id" element={<Private><Game /></Private>} />
          <Route path="/player/:handle" element={<Private><Player /></Private>} />
          <Route path="/leaderboard" element={<Private><Leaderboard /></Private>} />
          <Route path="*" element={<p className="muted">გვერდი ვერ მოიძებნა.</p>} />
        </Routes>
      </main>
    </>
  )
}
