import { useCallback, useEffect, useRef, useState } from 'react'
import { errorCode, type Gateway } from './gateway'
import { failure, live, type Detail, type RoundPairings, type Standings, type Tournament } from './tournament'

export type TournamentView = {
  detail: Detail | null
  standings: Standings | null
  pairings: RoundPairings | null
  /** The round whose pairings are shown; 0 is the current round. */
  round: number
  setRound: (n: number) => void
  /** error: the tournament itself could not be read. */
  error: string
  /** reload reads everything again and returns the fresh tournament (null when the read failed). */
  reload: () => Promise<Tournament | null>
}

/**
 * useTournament reads a tournament (tournament.get), its standings and one
 * round's pairings for the public page and the admin panel. It reads again on
 * reconnect, on an assignment hint, and every 10 s while the tournament can
 * still change (other boards' results are not pushed). A reply older than the
 * newest read (a slow poll, a round the reader already left) is dropped.
 */
export function useTournament(gw: Gateway, id: string): TournamentView {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [standings, setStandings] = useState<Standings | null>(null)
  const [pairings, setPairings] = useState<RoundPairings | null>(null)
  const [round, setRound] = useState(0)
  const [error, setError] = useState('')
  const seq = useRef(0)

  // Another tournament: nothing of the old one stays on screen.
  useEffect(() => {
    seq.current++
    setDetail(null)
    setStandings(null)
    setPairings(null)
    setRound(0)
    setError('')
  }, [id])

  const reload = useCallback(async (): Promise<Tournament | null> => {
    const n = ++seq.current
    const r = await gw.request({ type: 'tournament.get', tournament_id: id }).catch(() => null)
    if (!r) return null
    const c = errorCode(r)
    if (c) {
      if (n === seq.current) setError(failure(c))
      return null
    }
    const d = r.payload as Detail
    const t = d.tournament ?? null
    if (n !== seq.current) return t
    setError('')
    setDetail(d)
    if (!t?.current_round) return t
    const [s, p] = await Promise.all([
      gw.request({ type: 'tournament.standings', tournament_id: id }).catch(() => null),
      gw.request({ type: 'tournament.pairings', tournament_id: id, ...(round ? { round } : {}) }).catch(() => null),
    ])
    if (n !== seq.current) return t
    if (s && !errorCode(s)) setStandings((s.payload as { standings?: Standings }).standings ?? null)
    if (p && !errorCode(p)) setPairings(p.payload as RoundPairings)
    return t
  }, [gw, id, round])

  const status = detail?.tournament?.status ?? ''
  useEffect(() => {
    void reload()
    const offReady = gw.on('ready', () => void reload())
    const offPush = gw.on('tournament.assignments', () => void reload())
    const timer = live(status) ? setInterval(() => void reload(), 10_000) : undefined
    return () => {
      offReady()
      offPush()
      clearInterval(timer)
    }
  }, [gw, reload, status])

  return { detail, standings, pairings, round, setRound, error, reload }
}
