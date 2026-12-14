import { describe, expect, it } from 'vitest'
import { pieceCodes, pieceSets, pieceUrl, readPieceSet } from './pieces'

describe('piece set', () => {
  it('reads only a known stored set', () => {
    expect(readPieceSet('fantasy')).toBe('fantasy')
    expect(readPieceSet('merida')).toBe('merida')
    expect(readPieceSet('pixel')).toBe('pixel')
    expect(readPieceSet('cburnett')).toBe('cburnett')
    expect(readPieceSet('alpha')).toBe('cburnett')
    expect(readPieceSet(null)).toBe('cburnett')
  })
  it('has all twelve pieces in every set', () => {
    for (const { key } of pieceSets) {
      for (const code of pieceCodes) expect(pieceUrl(key, code), `${key}/${code}`).toBeTruthy()
    }
  })
})
