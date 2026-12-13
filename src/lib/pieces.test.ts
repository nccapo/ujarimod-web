import { describe, expect, it } from 'vitest'
import { pieceCodes, pieceRender, pieceSets, pieceUrl, readPieceSet } from './pieces'

describe('piece set', () => {
  it('reads only a known stored set', () => {
    expect(readPieceSet('fantasy')).toBe('fantasy')
    expect(readPieceSet('cburnett')).toBe('cburnett')
    expect(readPieceSet('alpha')).toBe('cburnett')
    expect(readPieceSet(null)).toBe('cburnett')
  })
  it('has all twelve pieces in every set', () => {
    for (const { key } of pieceSets) {
      for (const code of pieceCodes) expect(pieceUrl(key, code), `${key}/${code}`).toBeTruthy()
    }
  })
  it('renders every piece code the board asks for', () => {
    expect(Object.keys(pieceRender).sort()).toEqual([...pieceCodes].sort())
  })
})
