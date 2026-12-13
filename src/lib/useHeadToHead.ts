import { useEffect, useState } from 'react'
import { errorCode } from './gateway'
import { fromRecord, headToHead, POOLS, type PoolId, type Tally } from './profile'
import { unsupported, type GameRow, type Reader } from './reads'
import { useSession } from './session'

export type H2H = { t: Tally; exact: boolean; byPool: { pool: PoolId; t: Tally }[]; last?: string }

/**
 * useHeadToHead is the signed-in player's record against another player:
 * Projections' exact record between the two (player.head-to-head). A
 * Gateway without that query gets the count from the viewer's latest 100
 * games instead (exact false). Null while loading, signed out or on failure.
 */
export function useHeadToHead(reader: Reader | null, theirId: string | undefined, theirHandle?: string): H2H | null {
  const { me, gateway } = useSession()
  const [h, setH] = useState<H2H | null>(null)
  useEffect(() => {
    setH(null)
    if (!me || !gateway || !reader || !theirId || theirId === me.account_id) return
    let live = true
    const approximate = async (): Promise<H2H> => {
      const first = await gateway.request({ type: 'player.games', player_id: me.account_id, limit: 50 })
      if (errorCode(first)) return { t: { games: 0, wins: 0, draws: 0, losses: 0 }, exact: false, byPool: [] }
      let page = first.payload as { games?: GameRow[]; next_cursor?: string }
      let all = page.games ?? []
      if (page.next_cursor) {
        const r2 = await gateway.request({ type: 'player.games', player_id: me.account_id, limit: 50, cursor: page.next_cursor }).catch(() => null)
        if (r2 && !errorCode(r2)) {
          page = r2.payload as typeof page
          all = [...all, ...(page.games ?? [])]
        }
      }
      return { t: headToHead(all, theirId, theirHandle), exact: false, byPool: [] }
    }
    const exact = async (): Promise<H2H> => {
      const r = await reader.headToHead!(me.account_id, theirId)
      const byPool = (r.by_pool ?? [])
        .filter((x) => (POOLS as readonly string[]).includes(x.pool ?? ''))
        .map((x) => ({ pool: x.pool as PoolId, t: fromRecord(x) }))
      return { t: fromRecord(r.record), exact: true, byPool, last: r.last_game_at }
    }
    void (reader.headToHead ? exact().catch((e) => (unsupported(e) ? approximate() : Promise.reject(e))) : approximate())
      .then((v) => live && setH(v))
      .catch(() => live && setH(null))
    return () => {
      live = false
    }
  }, [me, gateway, reader, theirId, theirHandle])
  return h
}

/** score is a tally as points: mine first, then theirs (a draw is half each). */
export const score = (t: Tally): [number, number] => [t.wins + t.draws / 2, t.losses + t.draws / 2]
