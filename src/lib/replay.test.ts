import { expect, it } from 'vitest'
import { positions, rows } from './replay'

const moves = [
  { ply: 1, uci: 'e2e4', san: 'e4' },
  { ply: 2, uci: 'e7e5', san: 'e5' },
  { ply: 3, uci: 'g1f3', san: 'Nf3' },
]

it('replays positions from the start', () => {
  const p = positions(moves)
  expect(p).toHaveLength(4)
  expect(p[1]).toContain('4P3')
})

it('stops at a move it cannot replay', () => {
  expect(positions([...moves, { ply: 4, uci: 'x', san: 'Qxz9' }])).toHaveLength(4)
})

it('groups plies into move rows', () => {
  expect(rows(moves).map((r) => [r.n, r.white?.san, r.black?.san])).toEqual([[1, 'e4', 'e5'], [2, 'Nf3', undefined]])
})
