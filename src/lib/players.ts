import { useEffect, useState } from 'react'
import type { Gateway } from './gateway'

// Tournament rows carry player ids only; handles come from the public card
// (player.get). Kept for the tab: handles do not change during a visit.
const handles = new Map<string, string>()
const pending = new Map<string, Promise<void>>()

function load(gw: Gateway, id: string): Promise<void> {
  let p = pending.get(id)
  if (!p) {
    p = gw
      .request({ type: 'player.get', player_id: id })
      .then((r) => {
        const h = (r.payload as { card?: { player?: { handle?: string } } } | undefined)?.card?.player?.handle
        if (h) handles.set(id, h)
      })
      .catch(() => undefined)
      .finally(() => pending.delete(id))
    pending.set(id, p)
  }
  return p
}

/** useHandles resolves player ids to handles, a few requests at a time. */
export function useHandles(gw: Gateway, ids: string[]): Map<string, string> {
  const [, setTick] = useState(0)
  const key = [...new Set(ids.filter(Boolean))].sort().join(',')
  useEffect(() => {
    let live = true
    const missing = key ? key.split(',').filter((id) => !handles.has(id)) : []
    void (async () => {
      // The Gateway allows a few requests in flight per socket.
      for (let i = 0; i < missing.length; i += 4) {
        await Promise.all(missing.slice(i, i + 4).map((id) => load(gw, id)))
        if (live) setTick((t) => t + 1)
      }
    })()
    return () => {
      live = false
    }
  }, [gw, key])
  return handles
}
