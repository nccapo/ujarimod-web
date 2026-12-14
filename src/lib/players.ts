import { useEffect, useState } from 'react'
import type { Gateway } from './gateway'
import type { Who } from './deleted'

// Tournament rows carry player ids only; handles come from the public card
// (player.get). Kept for the tab: handles do not change during a visit. A
// closed account answers with player.deleted = true and no handle; it is
// remembered in `deleted` so pages render "deleted player" instead of
// waiting for a handle that never comes.
const handles = new Map<string, string>()
const deleted = new Set<string>()
const pending = new Map<string, Promise<void>>()

function load(gw: Gateway, id: string): Promise<void> {
  let p = pending.get(id)
  if (!p) {
    p = gw
      .request({ type: 'player.get', player_id: id })
      .then((r) => {
        const player = (r.payload as { card?: { player?: { handle?: string; deleted?: boolean } } } | undefined)?.card?.player
        if (player?.deleted) deleted.add(id)
        else if (player?.handle) handles.set(id, player.handle)
      })
      .catch(() => undefined)
      .finally(() => pending.delete(id))
    pending.set(id, p)
  }
  return p
}

/** whoOf is the row for a player id as far as it is known: handle, deleted, or neither yet. */
export function whoOf(id: string | undefined): Who {
  if (!id) return null
  return { player_id: id, handle: handles.get(id), deleted: deleted.has(id) }
}

/** useHandles resolves player ids to handles, a few requests at a time. Deleted players: see whoOf / isDeletedId. */
export function useHandles(gw: Gateway | null, ids: string[]): Map<string, string> {
  const [, setTick] = useState(0)
  const key = [...new Set(ids.filter(Boolean))].sort().join(',')
  useEffect(() => {
    if (!gw) return
    let live = true
    const missing = key ? key.split(',').filter((id) => !handles.has(id) && !deleted.has(id)) : []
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

/** isDeletedId says a resolved player id is a closed account. */
export const isDeletedId = (id: string | undefined) => !!id && deleted.has(id)
