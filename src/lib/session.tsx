import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Gateway, type Status } from './gateway'
import { ApiError, identity, type Me, type Tokens } from './identity'

// The signed-in player: an in-memory access token renewed through the
// refresh cookie, the account from /v1/me and one Gateway socket.

type Session = {
  me: Me | null
  loading: boolean
  gateway: Gateway | null
  status: Status
  /** True once this tab learnt the account was closed (OPEN-I05); pages then show /account/closed. */
  closed: boolean
  /** signIn keeps the tokens of a finished login step. */
  signIn: (t: Tokens) => Promise<void>
  /** resume signs in from the refresh cookie (after Google sign-in). */
  resume: () => Promise<void>
  logout: () => Promise<void>
  reloadMe: () => Promise<void>
  /** token is a valid access token for Identity calls (kept in memory only). */
  token: (force?: boolean) => Promise<string>
}

const Ctx = createContext<Session | null>(null)

export function useSession(): Session {
  const s = useContext(Ctx)
  if (!s) throw new Error('useSession outside SessionProvider')
  return s
}

/** useGateway is the socket of a signed-in page. */
export function useGateway(): Gateway {
  const g = useSession().gateway
  if (!g) throw new Error('not signed in')
  return g
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<Status>('connecting')
  const [gateway, setGateway] = useState<Gateway | null>(null)
  const [closed, setClosed] = useState(false)
  const tokens = useRef<{ token: string; expires: number } | null>(null)

  const keep = (t: Tokens) => {
    tokens.current = { token: t.access_token, expires: Date.now() + t.expires_in * 1000 }
  }

  // token returns an access token valid for at least another minute. A
  // refused refresh (logged out elsewhere, suspended) signs this tab out.
  const token = useCallback(async (force = false) => {
    const t = tokens.current
    if (!force && t && t.expires - Date.now() > 60_000) return t.token
    try {
      const fresh = await identity.refresh()
      keep(fresh)
      return fresh.access_token
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        tokens.current = null
        setMe(null)
      }
      throw e
    }
  }, [])

  const reloadMe = useCallback(async () => {
    setMe(await identity.me(await token()))
  }, [token])

  // On load, an existing refresh cookie signs the player back in.
  useEffect(() => {
    identity
      .refresh()
      .then(async (t) => {
        keep(t)
        setMe(await identity.me(t.access_token))
      })
      .catch(() => setMe(null))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!me) return
    const g = new Gateway(token)
    const off = g.on('status', (m) => setStatus(m.status as Status))
    // A closed account is signed out like a refused refresh. When the closure
    // page already signed out locally this effect is gone and nothing shows.
    const offClosed = g.on('account-closed', () => {
      tokens.current = null
      setClosed(true)
      setMe(null)
    })
    g.start()
    setGateway(g)
    return () => {
      off()
      offClosed()
      g.stop()
      setGateway(null)
    }
  }, [me?.account_id, token]) // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<Session>(
    () => ({
      me,
      loading,
      gateway,
      status,
      closed,
      reloadMe,
      token,
      signIn: async (t) => {
        setClosed(false)
        keep(t)
        setMe(await identity.me(t.access_token))
      },
      resume: async () => {
        const t = await identity.refresh()
        keep(t)
        setMe(await identity.me(t.access_token))
      },
      logout: async () => {
        await identity.logout().catch(() => undefined)
        tokens.current = null
        setMe(null)
      },
    }),
    [me, loading, gateway, status, closed, reloadMe, token],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
