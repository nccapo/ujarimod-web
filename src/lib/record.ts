import { useEffect, useState } from 'react'
import { errorCode, type Gateway } from './gateway'
import type { GameRecord } from './pgn'

/**
 * useGameRecord reads a finished game (game.record). Game serves it only
 * once the game is FINISHED, to anyone signed in; a live game is refused,
 * so neither the move list nor analysis can watch a game in progress.
 */
export function useGameRecord(gw: Gateway, id: string): { rec: GameRecord | null; error: string } {
  const [rec, setRec] = useState<GameRecord | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setRec(null)
    setError('')
    void gw
      .request({ type: 'game.record', game_id: id })
      .then((r) => {
        if (!live) return
        const c = errorCode(r)
        if (c === 'ERROR_CODE_NOT_FOUND') return setError('პარტია ვერ მოიძებნა ან ჯერ არ დასრულებულა. მიმდინარე პარტიის ყურება შეუძლებელია.')
        if (c) return setError(`პარტია ვერ ჩაიტვირთა: ${c}`)
        const record = (r.payload as { record?: GameRecord }).record
        if (!record) return setError('პარტია ვერ ჩაიტვირთა.')
        setRec(record)
      })
      .catch(() => live && setError('კავშირი შეწყდა — სცადე თავიდან.'))
    return () => {
      live = false
    }
  }, [gw, id])

  return { rec, error }
}
