import { Chess } from 'chess.js'
import type { RecordMove } from './pgn'

/**
 * positions replays the server's SAN moves from the standard start: index 0
 * is the start, index i the position after ply i. The record is the truth;
 * if a move cannot be replayed locally the list stops there and the caller
 * shows the server's final FEN for the end.
 */
export function positions(moves: RecordMove[]): string[] {
  const chess = new Chess()
  const out = [chess.fen()]
  for (const m of moves) {
    try {
      chess.move(m.san)
    } catch {
      break
    }
    out.push(chess.fen())
  }
  return out
}

/** rows groups plies into numbered move pairs. */
export function rows(moves: RecordMove[]): { n: number; white?: RecordMove; black?: RecordMove }[] {
  const out: { n: number; white?: RecordMove; black?: RecordMove }[] = []
  for (const m of moves) {
    const n = Math.ceil(m.ply / 2)
    if (m.ply % 2 === 1) out.push({ n, white: m })
    else if (out.length && out[out.length - 1].n === n) out[out.length - 1].black = m
    else out.push({ n, black: m })
  }
  return out
}
