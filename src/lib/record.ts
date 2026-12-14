import { useEffect, useState } from 'react'
import { errorCode, type Gateway } from './gateway'
import type { GameRecord } from './pgn'

/**
 * useGameRecord reads a finished game: game.record on the socket when
 * signed in, else the Gateway's public route GET /public/v1/games/{id}/record
 * (same payload). Game serves it only once the game is FINISHED; a live,
 * paused or aborted game is NOT_FOUND, so neither the move list nor analysis
 * can watch a game in progress.
 */
export function useGameRecord(gw: Gateway | null, id: string): { rec: GameRecord | null; error: string } {
  const [rec, setRec] = useState<GameRecord | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setRec(null)
    setError('')
    const done = (code: string, record: GameRecord | undefined) => {
      if (!live) return
      if (code) return setError(recordError(code))
      if (!record) return setError('პარტია ვერ ჩაიტვირთა.')
      setRec(record)
    }
    if (gw) {
      void gw
        .request({ type: 'game.record', game_id: id })
        .then((r) => done(errorCode(r), (r.payload as { record?: GameRecord } | undefined)?.record))
        .catch(() => live && setError('კავშირი შეწყდა — სცადე თავიდან.'))
    } else {
      void publicRecord(id)
        .then((r) => done(r.code, r.record))
        .catch(() => live && setError('კავშირი შეწყდა — სცადე თავიდან.'))
    }
    return () => {
      live = false
    }
  }, [gw, id])

  return { rec, error }
}

/** publicRecord reads a finished game signed out; code is "" on success. */
export async function publicRecord(id: string): Promise<{ code: string; record?: GameRecord }> {
  const res = await fetch(`/public/v1/games/${encodeURIComponent(id)}/record`, { headers: { Accept: 'application/json' }, credentials: 'omit' })
  const body = (await res.json().catch(() => ({}))) as { code?: string; record?: GameRecord }
  if (!res.ok) return { code: body.code || `HTTP_${res.status}` }
  return { code: '', record: body.record }
}

/** recordError is the Georgian text for a refused record read. */
export function recordError(code: string): string {
  if (code.endsWith('NOT_FOUND') || code === 'HTTP_404' || code === 'HTTP_400' || code.endsWith('INVALID_ARGUMENT'))
    return 'პარტია ვერ მოიძებნა ან ჯერ არ დასრულებულა. მიმდინარე პარტიის ყურება შეუძლებელია.'
  if (code === 'HTTP_429' || code.endsWith('RATE_LIMITED')) return 'ძალიან ბევრი მოთხოვნა — სცადე ცოტა ხანში.'
  if (code === 'HTTP_503' || code.endsWith('UNAVAILABLE') || code.endsWith('OVERLOADED') || code === 'HTTP_504') return 'სერვისი დროებით მიუწვდომელია — სცადე ცოტა ხანში.'
  return `პარტია ვერ ჩაიტვირთა: ${code}`
}
