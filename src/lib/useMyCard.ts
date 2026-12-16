import { useCallback, useEffect, useRef, useState } from 'react'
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
 * RATING_RECHECK_MS is when a live card re-reads after a rated game ended,
 * counted from the end: Rating rates the game a few seconds later, and no
 * push says when. The checks bypass the CARD_REFRESH_MS throttle and stop
 * as soon as the card's ratings moved, so a game costs at most four reads.
 */
export const RATING_RECHECK_MS = [3_000, 8_000, 15_000, 30_000] as const

type RatingSignal = 'expect' | 'settled'
const ratingListeners = new Set<(s: RatingSignal) => void>()

/**
 * expectRating tells the live card that a rated game just ended: it follows
 * up on RATING_RECHECK_MS even after the player has left the board.
 */
export function expectRating() {
  for (const l of ratingListeners) l('expect')
}

/**
 * ratingSettled tells the live card that the game's rating change is known:
 * it reads once now, without waiting for the next follow-up.
 */
export function ratingSettled() {
  for (const l of ratingListeners) l('settled')
}

/** ratingsKey fingerprints a card's ratings, to see whether they moved. */
export const ratingsKey = (card: Card | null) =>
  JSON.stringify((card?.ratings ?? []).map((r) => [r.pool, r.display_rating, r.games ?? 0]))

/**
 * followUp runs check at each of delays (ms from now) until done() says the
 * awaited change arrived; it returns a stop function.
 */
export function followUp(delays: readonly number[], check: () => void, done: () => boolean): () => void {
  const timers = delays.map((d) => setTimeout(() => {
    if (done()) return stop()
    check()
  }, d))
  const stop = () => timers.forEach(clearTimeout)
  return stop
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
  const key = useRef(ratingsKey(null))
  const read = useCallback(() => {
    if (!me) return
    void gw.request({ type: 'player.get', handle: me.handle }).then((r) => {
      if (errorCode(r)) return
      const c = (r.payload as { card?: Card }).card ?? null
      key.current = ratingsKey(c)
      setCard(c)
    }).catch(() => undefined)
  }, [gw, me])
  // After a rated game the live card follows up until its ratings move
  // (see expectRating), so the sidebar does not wait for the throttle.
  useEffect(() => {
    if (!live || !me) return
    let stop = () => {}
    const on = (s: RatingSignal) => {
      if (s === 'settled') {
        // Read now; a follow-up still running stops once the ratings moved.
        may(true)
        read()
        return
      }
      stop()
      const before = key.current
      stop = followUp(RATING_RECHECK_MS, () => (may(true), read()), () => key.current !== before)
    }
    ratingListeners.add(on)
    return () => {
      ratingListeners.delete(on)
      stop()
    }
  }, [live, me, may, read])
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
