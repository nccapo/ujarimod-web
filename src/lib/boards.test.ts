import { describe, expect, it } from 'vitest'
import { applyBoard, boardStyles, readBoardStyle } from './boards'

describe('board style', () => {
  it('reads only a known stored style', () => {
    expect(readBoardStyle('wood')).toBe('wood')
    expect(readBoardStyle('green')).toBe('green')
    expect(readBoardStyle('sand')).toBe('sand')
    expect(readBoardStyle('purple')).toBe('sand')
    expect(readBoardStyle(null)).toBe('sand')
  })
  it('sets data-board, and clears it for the default', () => {
    const root = { dataset: {} as DOMStringMap }
    applyBoard(root, 'marble')
    expect(root.dataset.board).toBe('marble')
    applyBoard(root, 'sand')
    expect(root.dataset.board).toBeUndefined()
  })
  it('keeps keys unique', () => {
    expect(new Set(boardStyles.map((b) => b.key)).size).toBe(boardStyles.length)
  })
})
