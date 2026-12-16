import { useEffect, useRef } from 'react'

// A player who left the tab (say, while searching for an opponent) sees in
// the tab's title that a game is waiting for their move. No sound and no
// notification: only the title, and only while the tab is hidden.

export const TURN_TITLE = '♟ შენი სვლაა — Chessing'

/** TitleDoc is the part of document the cue uses. */
export type TitleDoc = {
  hidden: boolean
  title: string
  addEventListener(type: 'visibilitychange', fn: () => void): void
  removeEventListener(type: 'visibilitychange', fn: () => void): void
}

/**
 * turnCue shows TURN_TITLE while it is the player's move and the tab is
 * hidden, and puts the page's own title back when the tab is shown again,
 * the move is made or the cue stops.
 */
export function turnCue(doc: TitleDoc) {
  let own: string | null = null
  let myMove = false
  const apply = () => {
    const on = myMove && doc.hidden
    if (on && own === null) {
      own = doc.title
      doc.title = TURN_TITLE
    } else if (!on && own !== null) {
      doc.title = own
      own = null
    }
  }
  doc.addEventListener('visibilitychange', apply)
  return {
    set(mine: boolean) {
      myMove = mine
      apply()
    },
    stop() {
      myMove = false
      apply()
      doc.removeEventListener('visibilitychange', apply)
    },
  }
}

/** useTurnTitle runs turnCue on this document while the component is shown. */
export function useTurnTitle(myMove: boolean) {
  const cue = useRef<ReturnType<typeof turnCue> | null>(null)
  const latest = useRef(myMove)
  latest.current = myMove
  useEffect(() => {
    const c = turnCue(document)
    c.set(latest.current)
    cue.current = c
    return () => {
      c.stop()
      cue.current = null
    }
  }, [])
  useEffect(() => {
    cue.current?.set(myMove)
  }, [myMove])
}
