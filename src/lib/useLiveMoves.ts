import { useEffect, useRef, useState } from 'react'
import type { Snapshot } from './chess'
import { advance, load, resume, save, storageKey, type MoveLog } from './moveLog'

const store = (): Storage | null => {
  try {
    return sessionStorage
  } catch {
    return null
  }
}

/**
 * useLiveMoves is the move list of a running game, built from its snapshots
 * (see moveLog). It is kept in sessionStorage by game id, so a reload keeps
 * it when the stored position still leads to the fresh snapshot. Null until
 * the first snapshot.
 */
export function useLiveMoves(gameId: string, snap: Snapshot | null): MoveLog | null {
  const [log, setLog] = useState<{ id: string; log: MoveLog } | null>(null)
  const ref = useRef(log)

  useEffect(() => {
    // Until the new game's snapshot arrives, the page may still hold the last one's.
    if (!snap || (snap.game_id && snap.game_id !== gameId)) return
    const s = store()
    const key = storageKey(gameId)
    const prev = ref.current?.id === gameId ? ref.current.log : null
    const next = prev ? advance(prev, snap) : resume(s ? load(s, key) : null, snap)
    if (next === prev) return
    if (s) save(s, key, next)
    ref.current = { id: gameId, log: next }
    setLog(ref.current)
  }, [gameId, snap])

  return log?.id === gameId ? log.log : null
}
