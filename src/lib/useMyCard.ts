import { useCallback, useEffect, useState } from 'react'
import { errorCode } from './gateway'
import type { Card, GameRow } from './reads'
import { useGateway, useSession } from './session'

/** A live card (the sidebar's) re-reads on a new page or a shown tab at most this often. */
export const CARD_REFRESH_MS = 15_000

/**
 * gate is a throttle: gate() answers whether a refresh may run now and, if
 * so, counts it; gate(true) always runs and counts (first read, reconnect).
 */
export function gate(minMs: number, now: () => number = Date.now) {
  let last = -Infinity
  return (force = false) => {
    const t = now()
    if (!force && t - last < minMs) return false
    last = t
    return true
  }
}

/**
 * useMyCard is the signed-in player's own card (ratings, record, Ranking line).
 * Pages read it when they open. The shell stays open across pages, so it
 * passes the page path: no push tells the web client a rating changed, so a
 * live card re-reads when the page changes (after a game the player leaves
 * the board) and when the tab is shown again, at most once per CARD_REFRESH_MS.
 */
export function useMyCard(page?: string): Card | null {
  const gw = useGateway()
  const { me } = useSession()
  const [card, setCard] = useState<Card | null>(null)
  const [may] = useState(() => gate(CARD_REFRESH_MS))
  const live = page !== undefined
  const read = useCallback(() => {
    if (!me) return
    void gw.request({ type: 'player.get', handle: me.handle }).then((r) => {
      if (!errorCode(r)) setCard((r.payload as { card?: Card }).card ?? null)
    }).catch(() => undefined)
  }, [gw, me])
  useEffect(() => {
    if (!me) return
    may(true)
    read()
    const offReady = gw.on('ready', () => (may(true), read()))
    if (!live) return offReady
    const shown = () => document.visibilityState === 'visible' && may() && read()
    document.addEventListener('visibilitychange', shown)
    return () => {
      offReady()
      document.removeEventListener('visibilitychange', shown)
    }
  }, [gw, me, read, live, may])
  useEffect(() => {
    if (live && me && may()) read()
  }, [page, live, me, may, read])
  return card
}

/** useMyGames is the player's latest finished games (null while loading). */
export function useMyGames(limit = 10): GameRow[] | null {
  const gw = useGateway()
  const { me } = useSession()
  const [games, setGames] = useState<GameRow[] | null>(null)
  useEffect(() => {
    if (!me) return
    const read = () =>
      gw.request({ type: 'player.games', player_id: me.account_id, limit }).then((r) => {
        setGames(errorCode(r) ? [] : ((r.payload as { games?: GameRow[] }).games ?? []))
      }).catch(() => setGames([]))
    void read()
    return gw.on('ready', () => void read())
  }, [gw, me, limit])
  return games
}

/** rating is the player's display rating in a pool, or undefined. */
export const rating = (card: Card | null, pool: string) => card?.ratings?.find((r) => r.pool === pool)
