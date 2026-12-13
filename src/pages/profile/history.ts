import { useEffect, useState } from 'react'
import { poolShort, rangeSince, type PoolId, type Range } from '../../lib/profile'
import { unsupported, type Card, type HistoryPoint, type Reader } from '../../lib/reads'

// Rating histories are cached for a minute per player, pool, range and
// bucket, so moving between the profile's tabs does not ask Rating again.
const TTL = 60_000
const cache = new Map<string, { at: number; points: HistoryPoint[] }>()

export type Histories = {
  /** Points per pool, oldest first; a pool that is missing has not loaded (or failed). */
  points: Partial<Record<PoolId, HistoryPoint[]>>
  /** loading until every pool answered; unsupported when the Gateway has no rating.history. */
  state: 'loading' | 'ready' | 'unsupported'
}

/**
 * usePoolHistories reads the rating history of each given pool: one point
 * per game, or with bucket DAY the last game of each Tbilisi day. Pools the
 * player has no rating in are not asked (Rating answers an empty list).
 */
export function usePoolHistories(reader: Reader, card: Card, pools: PoolId[], range: Range = 'all', bucket?: 'DAY'): Histories {
  const id = card.player.player_id
  const rated = pools.filter((p) => card.ratings?.some((r) => r.pool === p && Number(r.games ?? 0) > 0))
  const wanted = rated.join(',')
  const key = (p: PoolId) => `${id}|${p}|${range}|${bucket ?? ''}`
  const fresh = (p: PoolId) => {
    const c = cache.get(key(p))
    return c && Date.now() - c.at < TTL ? c.points : undefined
  }
  const initial = (): Histories => {
    const points: Histories['points'] = {}
    for (const p of rated) {
      const c = fresh(p)
      if (c) points[p] = c
    }
    return { points, state: rated.every((p) => points[p]) ? 'ready' : 'loading' }
  }
  const [h, setH] = useState<Histories>(initial)

  useEffect(() => {
    const pools = wanted ? (wanted.split(',') as PoolId[]) : []
    let live = true
    setH(initial())
    const since = rangeSince(range) || undefined
    void Promise.all(
      pools.map(async (p) => {
        const c = fresh(p)
        if (c) return [p, c] as const
        const page = await reader.ratingHistory(card, poolShort(p), { since, bucket, limit: 500 })
        cache.set(key(p), { at: Date.now(), points: page.points })
        return [p, page.points] as const
      }),
    )
      .then((rows) => live && setH({ points: Object.fromEntries(rows), state: 'ready' }))
      .catch((e) => live && setH((cur) => ({ points: cur.points, state: unsupported(e) ? 'unsupported' : 'ready' })))
    return () => {
      live = false
    }
    // The pools, range and bucket decide the request; the card only for its player.
  }, [reader, id, wanted, range, bucket])

  return h
}
