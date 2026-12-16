import { useEffect, useRef, useState } from 'react'

// What became of the player's own draw offer. The Game service closes an
// offer when its target answers (declines) or moves instead of answering
// (the offer lapses); an accepted offer ends the game. Snapshots say only
// that no offer is open any more, so the client tells these apart by the
// ply: a closing snapshot further on than the last one that still showed
// the offer means the opponent moved.

/** MyOffer is the player's own offer as the page follows it. */
export type MyOffer = { id: string; ply: number; seen: boolean }

/** OfferNote is what the panel says once the offer is gone. */
export type OfferNote = 'expired' | 'declined'

export const offerNotes: Record<OfferNote, string> = {
  expired: 'შეთავაზების ვადა გავიდა — მეტოქემ სვლა გააკეთა',
  declined: 'მეტოქემ ფრეზე უარი თქვა',
}

type OfferSnapshot = { status: string; ply?: number; open_draw_offer_id?: string }

/**
 * followOffer takes the next snapshot. While the offer is open it remembers
 * the ply. Once a snapshot that showed it no longer does, the offer is over:
 * in a running game the note says whether the opponent moved or declined; a
 * game that ended (an accepted draw) or stopped says nothing. An offer the
 * page never saw open (its reply carried no snapshot yet) waits.
 */
export function followOffer(mine: MyOffer | null, s: OfferSnapshot): { mine: MyOffer | null; note: OfferNote | null } {
  if (!mine) return { mine: null, note: null }
  const ply = s.ply ?? 0
  if (s.open_draw_offer_id === mine.id) return { mine: { id: mine.id, ply, seen: true }, note: null }
  if (!mine.seen) return { mine, note: null }
  if (s.status !== 'GAME_STATUS_ACTIVE') return { mine: null, note: null }
  return { mine: null, note: ply > mine.ply ? 'expired' : 'declined' }
}

/** NOTE_MS is how long the note stays in the panel. */
export const NOTE_MS = 6000

/**
 * useOfferNote follows the offer the player made (its id from the
 * offer-draw reply) through the snapshots and returns the note to show,
 * for NOTE_MS, once it is gone.
 */
export function useOfferNote(myOffer: string, snap: OfferSnapshot | null): OfferNote | null {
  const mine = useRef<MyOffer | null>(null)
  const followed = useRef('')
  const [note, setNote] = useState<{ note: OfferNote; n: number } | null>(null)

  useEffect(() => {
    if (myOffer && myOffer !== followed.current) {
      followed.current = myOffer
      mine.current = { id: myOffer, ply: snap?.ply ?? 0, seen: false }
      setNote(null)
    }
    if (!snap) return
    const r = followOffer(mine.current, snap)
    mine.current = r.mine
    if (r.note) setNote((p) => ({ note: r.note as OfferNote, n: (p?.n ?? 0) + 1 }))
  }, [myOffer, snap])

  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), NOTE_MS)
    return () => clearTimeout(t)
  }, [note])

  return note?.note ?? null
}
