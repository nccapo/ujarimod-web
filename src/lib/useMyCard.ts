import { useEffect, useState } from 'react'
import { errorCode } from './gateway'
import type { Card, GameRow } from './reads'
import { useGateway, useSession } from './session'

/** useMyCard is the signed-in player's own card (ratings, record, Ranking line). */
export function useMyCard(): Card | null {
  const gw = useGateway()
  const { me } = useSession()
  const [card, setCard] = useState<Card | null>(null)
  useEffect(() => {
    if (!me) return
    const read = () =>
      gw.request({ type: 'player.get', handle: me.handle }).then((r) => {
        if (!errorCode(r)) setCard((r.payload as { card?: Card }).card ?? null)
      }).catch(() => undefined)
    void read()
    return gw.on('ready', () => void read())
  }, [gw, me])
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
