import { describe, expect, it } from 'vitest'
import { followOffer, offerNotes, offerOwner, type MyOffer } from './drawOffer'

const active = (ply: number, offer?: string) => ({ status: 'GAME_STATUS_ACTIVE', ply, open_draw_offer_id: offer })

/** run feeds snapshots in order and returns the notes, one per snapshot. */
function run(first: MyOffer | null, ...snaps: { status: string; ply?: number; open_draw_offer_id?: string }[]) {
  let mine = first
  return snaps.map((s) => {
    const r = followOffer(mine, s)
    mine = r.mine
    return r.note
  })
}

const offer = (ply: number): MyOffer => ({ id: 'o1', ply, seen: false })

describe('followOffer', () => {
  it('says nothing while the offer is open or when there is none', () => {
    expect(run(offer(10), active(10, 'o1'), active(10, 'o1'))).toEqual([null, null])
    expect(run(null, active(10))).toEqual([null])
  })

  it('reports a decline when the offer closes at the same ply', () => {
    expect(run(offer(10), active(10, 'o1'), active(10))).toEqual([null, 'declined'])
  })

  it('reports a lapsed offer when the opponent moved instead', () => {
    expect(run(offer(10), active(10, 'o1'), active(11))).toEqual([null, 'expired'])
  })

  it('counts from the last snapshot that showed the offer, so my own move does not count', () => {
    // Offered on my move, then moved: the offer stays open over my move.
    expect(run(offer(10), active(10, 'o1'), active(11, 'o1'), active(11))).toEqual([null, null, 'declined'])
    expect(run(offer(10), active(10, 'o1'), active(11, 'o1'), active(12))).toEqual([null, null, 'expired'])
  })

  it('says nothing once the game is over or paused', () => {
    expect(run(offer(10), active(10, 'o1'), { status: 'GAME_STATUS_FINISHED', ply: 10 })).toEqual([null, null])
    expect(run(offer(10), active(10, 'o1'), { status: 'GAME_STATUS_PAUSED', ply: 10 })).toEqual([null, null])
  })

  it('waits for an offer it has not seen open yet', () => {
    expect(run(offer(10), active(10), active(10, 'o1'), active(10))).toEqual([null, null, 'declined'])
  })

  it('reports once', () => {
    expect(run(offer(10), active(10, 'o1'), active(10), active(11))).toEqual([null, 'declined', null])
  })

  it('treats a different open offer as the end of mine', () => {
    expect(run(offer(10), active(10, 'o1'), active(10, 'o2'))).toEqual([null, 'declined'])
  })

  it('has Georgian text for each note', () => {
    expect(offerNotes.expired).toContain('სვლა')
    expect(offerNotes.declined).toContain('უარი')
  })
})

describe('offerOwner', () => {
  const snap = (id?: string, side?: string) => ({ status: 'GAME_STATUS_ACTIVE', ply: 8, open_draw_offer_id: id, open_draw_offer_side: side })

  it('has no owner without an open offer', () => {
    expect(offerOwner(snap(), 'COLOR_WHITE', 'o1')).toBe('none')
    expect(offerOwner(null, 'COLOR_WHITE', '')).toBe('none')
  })

  it('knows my own offer after a reload from the offering side', () => {
    expect(offerOwner(snap('o1', 'COLOR_WHITE'), 'COLOR_WHITE', '')).toBe('mine')
    expect(offerOwner(snap('o1', 'COLOR_BLACK'), 'COLOR_WHITE', '')).toBe('theirs')
  })

  it('waits for the seat before deciding by side', () => {
    expect(offerOwner(snap('o1', 'COLOR_BLACK'), undefined, '')).toBe('unknown')
  })

  it('falls back to the remembered id when the server names no side', () => {
    expect(offerOwner(snap('o1'), 'COLOR_WHITE', 'o1')).toBe('mine')
    expect(offerOwner(snap('o1', 'COLOR_UNSPECIFIED'), 'COLOR_WHITE', 'o1')).toBe('mine')
    expect(offerOwner(snap('o2'), 'COLOR_WHITE', 'o1')).toBe('theirs')
  })
})
