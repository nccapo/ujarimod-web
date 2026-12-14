import { useEffect, useState } from 'react'
import { accounts, actorKind, chunk, LookupMax, type AccountRef } from '../lib/accounts'
import { useSession } from '../lib/session'

// Audit actors and subjects are account ids; Identity's ?ids= lookup turns
// them into handles. Kept in memory for the tab (handles never change, and
// a closed account stays closed). An id Identity does not know is
// remembered as null so it is not asked again.
const refs = new Map<string, AccountRef | null>()
const inFlight = new Set<string>()

/** remember stores rows the page already has (search results, the card). */
export function rememberRefs(rows: AccountRef[]) {
  for (const r of rows) refs.set(r.account_id.toLowerCase(), { account_id: r.account_id, handle: r.handle, closed: r.closed })
}

export function refOf(id: string): AccountRef | null | undefined {
  return refs.get(id.toLowerCase())
}

/** useAccountRefs resolves the account ids among `ids` (others are ignored) and re-renders as they arrive. */
export function useAccountRefs(ids: string[]): (id: string) => AccountRef | null | undefined {
  const { token } = useSession()
  const [, setTick] = useState(0)
  const key = [...new Set(ids.filter((id) => actorKind(id) === 'account').map((id) => id.toLowerCase()))].sort().join(',')
  useEffect(() => {
    const missing = key ? key.split(',').filter((id) => !refs.has(id) && !inFlight.has(id)) : []
    if (missing.length === 0) return
    let live = true
    missing.forEach((id) => inFlight.add(id))
    void (async () => {
      for (const part of chunk(missing, LookupMax)) {
        try {
          const found = await accounts.lookup(await token(), part)
          rememberRefs(found)
          for (const id of part) if (!refs.has(id)) refs.set(id, null)
        } catch {
          // Leave them unresolved; the next render may try again.
        } finally {
          part.forEach((id) => inFlight.delete(id))
        }
        if (live) setTick((t) => t + 1)
      }
    })()
    return () => {
      live = false
    }
  }, [key, token])
  return refOf
}
