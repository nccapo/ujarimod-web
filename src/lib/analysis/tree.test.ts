import { describe, expect, it } from 'vitest'
import type { RecordMove } from '../pgn'
import { fromGame, lineEnd, movesTo, movetext, next, path, play, remove, ROOT } from './tree'

const game: RecordMove[] = [
  { ply: 1, uci: 'e2e4', san: 'e4' },
  { ply: 2, uci: 'e7e5', san: 'e5' },
  { ply: 3, uci: 'g1f3', san: 'Nf3' },
  { ply: 4, uci: 'b8c6', san: 'Nc6' },
]

describe('fromGame', () => {
  it('copies the moves as the origin line', () => {
    const t = fromGame(game)
    expect(path(t, lineEnd(t, ROOT)).map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
    expect(Object.values(t.nodes).every((n) => n.origin)).toBe(true)
    expect(movesTo(t, 'g3')).toEqual(['e2e4', 'e7e5', 'g1f3'])
  })
  it('stops at a move it cannot replay', () => {
    const t = fromGame([game[0], { ply: 2, uci: 'e2e4', san: 'e4' }, game[2]])
    expect(lineEnd(t, ROOT)).toBe('g1')
  })
})

describe('play and remove', () => {
  it('adds a branch beside the game and never replaces it', () => {
    const t0 = fromGame(game)
    const { tree: t1, id } = play(t0, 'g2', 'f1c4')
    expect(id).toBe('v1')
    expect(t1.nodes.g2.children).toEqual(['g3', 'v1'])
    expect(next(t1, 'g2')).toBe('g3')
    expect(t1.nodes.v1).toMatchObject({ san: 'Bc4', origin: false, ply: 3 })
    // The copy given in is untouched.
    expect(t0.nodes.g2.children).toEqual(['g3'])
  })
  it('reuses a move that is already there, including the game move', () => {
    const t = fromGame(game)
    expect(play(t, 'g2', 'g1f3')).toEqual({ tree: t, id: 'g3' })
  })
  it('refuses an illegal move', () => {
    const t = fromGame(game)
    expect(play(t, 'g2', 'e1e3')).toEqual({ tree: t, id: null })
  })
  it('removes a branch and what follows it, but never the game', () => {
    let t = fromGame(game)
    t = play(t, 'g2', 'f1c4').tree
    t = play(t, 'v1', 'g8f6').tree
    expect(remove(t, 'g3')).toBe(t)
    const r = remove(t, 'v1')
    expect(r.nodes.v1).toBeUndefined()
    expect(r.nodes.v2).toBeUndefined()
    expect(r.nodes.g2.children).toEqual(['g3'])
    // Ids are not reused after a removal.
    expect(play(r, 'g2', 'd2d4').id).toBe('v3')
  })
})

describe('movetext', () => {
  it('writes variations in brackets with their move numbers', () => {
    let t = fromGame(game)
    t = play(t, 'g2', 'f1c4').tree
    t = play(t, 'v1', 'g8f6').tree
    t = play(t, 'g1', 'c7c5').tree
    expect(movetext(t).join(' ')).toBe('1. e4 e5 ( 1... c5 ) 2. Nf3 ( 2. Bc4 Nf6 ) 2... Nc6')
  })
  it('adds known evaluations as [%eval] comments', () => {
    const t = fromGame(game.slice(0, 2))
    const ev = (id: string) => (id === 'g1' ? { cp: 31 } : id === 'g2' ? { mate: -3 } : undefined)
    expect(movetext(t, ev).join(' ')).toBe('1. e4 { [%eval 0.31] } e5 { [%eval #-3] }')
  })
})
