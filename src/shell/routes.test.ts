import { describe, expect, it } from 'vitest'
import { boardPage } from './routes'

describe('boardPage', () => {
  it('knows the play, live game and analysis pages', () => {
    expect(boardPage('/play')).toBe(true)
    expect(boardPage('/play/online')).toBe(true)
    expect(boardPage('/game/abc')).toBe(true)
    expect(boardPage('/game/abc/analysis')).toBe(true)
  })
  it('leaves profiles, search and finished-game records as normal pages', () => {
    expect(boardPage('/player/nicolas')).toBe(false)
    expect(boardPage('/players')).toBe(false)
    expect(boardPage('/game/abc/moves')).toBe(false)
    expect(boardPage('/home')).toBe(false)
  })
})
