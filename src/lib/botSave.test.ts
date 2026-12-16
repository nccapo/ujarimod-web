import { describe, expect, it } from 'vitest'
import { play, type Played } from './bot'
import { clearGame, encodeGame, GAME_KEY, readSavedGame, saveGame, storedGame, type SavedGame } from './botSave'

const game = (...uci: string[]): Played[] => {
  let m: Played[] = []
  for (const u of uci) {
    const next = play(m, u)
    if (!next) throw new Error(`illegal ${u}`)
    m = next
  }
  return m
}

const started = new Date('2026-12-16T10:00:00.000Z')
const saved = (moves: Played[], me: SavedGame['me'] = 'white', level = 3): SavedGame => ({ level, me, moves, started })
const raw = (o: Record<string, unknown>) => JSON.stringify({ v: 1, level: 3, me: 'white', moves: ['e2e4'], started: started.toISOString(), ...o })

function memory() {
  const m = new Map<string, string>()
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  }
}

describe('saved bot game', () => {
  it('keeps only the level, the side, the moves as UCI and the start', () => {
    const g = saved(game('e2e4', 'e7e5', 'g1f3'), 'black', 5)
    expect(JSON.parse(encodeGame(g))).toEqual({ v: 1, level: 5, me: 'black', moves: ['e2e4', 'e7e5', 'g1f3'], started: '2026-12-16T10:00:00.000Z' })
  })

  it('rebuilds the game exactly, SAN and positions included', () => {
    const g = saved(game('e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'), 'white', 7)
    expect(readSavedGame(encodeGame(g))).toEqual(g)
  })

  it('keeps promotions and castling', () => {
    const castled = game('e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1g1')
    expect(readSavedGame(encodeGame(saved(castled)))?.moves.at(-1)?.san).toBe('O-O')
    const promo = game('a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'b8c6', 'b7a8q')
    expect(readSavedGame(encodeGame(saved(promo)))?.moves.at(-1)?.san).toBe('bxa8=Q')
  })

  it('leaves the bot to move when it was the bot’s turn', () => {
    const g = readSavedGame(encodeGame(saved(game('e2e4'), 'white')))!
    expect(g.moves.at(-1)!.fen.split(' ')[1]).toBe('b')
    expect(g.me).toBe('white')
  })

  it('ignores nothing, junk and other formats', () => {
    expect(readSavedGame(null)).toBeNull()
    expect(readSavedGame('')).toBeNull()
    expect(readSavedGame('{not json')).toBeNull()
    expect(readSavedGame('null')).toBeNull()
    expect(readSavedGame('"e2e4"')).toBeNull()
    expect(readSavedGame('[1,2]')).toBeNull()
    expect(readSavedGame(raw({ v: 2 }))).toBeNull()
    expect(readSavedGame(raw({ v: undefined }))).toBeNull()
    expect(readSavedGame(JSON.stringify({ level: 3, me: 'white', moves: [{ uci: 'e2e4', san: 'e4', fen: '' }] }))).toBeNull()
  })

  it('ignores bad fields', () => {
    expect(readSavedGame(raw({}))).not.toBeNull()
    expect(readSavedGame(raw({ level: 0 }))).toBeNull()
    expect(readSavedGame(raw({ level: 9 }))).toBeNull()
    expect(readSavedGame(raw({ level: '3' }))).toBeNull()
    expect(readSavedGame(raw({ me: 'random' }))).toBeNull()
    expect(readSavedGame(raw({ started: 'yesterday' }))).toBeNull()
    expect(readSavedGame(raw({ started: 5 }))).toBeNull()
    expect(readSavedGame(raw({ moves: 'e2e4' }))).toBeNull()
    expect(readSavedGame(raw({ moves: [] }))).toBeNull()
    expect(readSavedGame(raw({ moves: ['e2e4', 7] }))).toBeNull()
    expect(readSavedGame(raw({ moves: Array(1201).fill('e2e4') }))).toBeNull()
  })

  it('ignores illegal moves', () => {
    expect(readSavedGame(raw({ moves: ['e2e5'] }))).toBeNull()
    expect(readSavedGame(raw({ moves: ['e2e4', 'e2e4'] }))).toBeNull()
    expect(readSavedGame(raw({ moves: ['e2e4; drop'] }))).toBeNull()
  })

  it('ignores a game that is already over', () => {
    expect(readSavedGame(raw({ moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'] }))).toBeNull()
    expect(readSavedGame(raw({ moves: ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'] }))).toBeNull()
  })

  it('saves, loads and clears through the store', () => {
    const s = memory()
    const g = saved(game('d2d4', 'd7d5'), 'black', 2)
    saveGame(g, s)
    expect(s.m.has(GAME_KEY)).toBe(true)
    expect(storedGame(s)).toEqual(g)
    clearGame(s)
    expect(storedGame(s)).toBeNull()
  })

  it('does not keep a game with no moves', () => {
    const s = memory()
    saveGame(saved(game('e2e4')), s)
    saveGame(saved([]), s)
    expect(s.m.has(GAME_KEY)).toBe(false)
  })

  it('removes an unusable stored value', () => {
    const s = memory()
    s.setItem(GAME_KEY, '{broken')
    expect(storedGame(s)).toBeNull()
    expect(s.m.has(GAME_KEY)).toBe(false)
  })

  it('survives a store that throws or is missing', () => {
    const boom = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('full') }, removeItem: () => { throw new Error('denied') } }
    expect(storedGame(boom)).toBeNull()
    expect(() => saveGame(saved(game('e2e4')), boom)).not.toThrow()
    expect(() => clearGame(boom)).not.toThrow()
  })
})
