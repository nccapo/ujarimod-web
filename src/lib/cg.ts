import { Chess } from 'chess.js'
import type { Color as CgColor, Dests, Key } from '@lichess-org/chessground/types'
import type { Color } from './chess'
import { pieceCodes, pieceSets, pieceUrl } from './pieces'

// Helpers that turn a FEN into what chessground draws. chess.js only
// suggests: the server's snapshot stays the truth for every position.

export const cgColor = (c: Color): CgColor => (c === 'COLOR_BLACK' ? 'black' : 'white')

/** turnOf is the side to move in a FEN. */
export const turnOf = (fen: string): CgColor => (fen.split(' ')[1] === 'b' ? 'black' : 'white')

/** checkOf is the side in check, or false. */
export function checkOf(fen: string): CgColor | false {
  try {
    return new Chess(fen).inCheck() ? turnOf(fen) : false
  } catch {
    return false
  }
}

/**
 * destsOf lists the legal moves of the side to move, by origin square. A
 * castling king may also be dropped on its own rook (chessground's
 * rookCastle); castleTarget turns that back into the king's square.
 */
export function destsOf(fen: string): Dests {
  const out: Dests = new Map()
  let moves
  try {
    moves = new Chess(fen).moves({ verbose: true })
  } catch {
    return out
  }
  const add = (from: Key, to: Key) => {
    const list = out.get(from)
    if (!list) out.set(from, [to])
    else if (!list.includes(to)) list.push(to)
  }
  for (const m of moves) {
    add(m.from as Key, m.to as Key)
    if (m.flags.includes('k')) add(m.from as Key, `h${m.from[1]}` as Key)
    if (m.flags.includes('q')) add(m.from as Key, `a${m.from[1]}` as Key)
  }
  return out
}

/** castleTarget maps a king dropped on its own rook to the castling square chess.js expects. */
export function castleTarget(fen: string, from: string, to: string): string {
  try {
    const chess = new Chess(fen)
    const king = chess.get(from as never)
    const rook = chess.get(to as never)
    if (king?.type === 'k' && rook?.type === 'r' && rook.color === king.color && from[1] === to[1] && from[0] === 'e') {
      if (to[0] === 'h') return `g${to[1]}`
      if (to[0] === 'a') return `c${to[1]}`
    }
  } catch {
    // Not a position chess.js reads: leave the move as it is.
  }
  return to
}

/** isPromotion says whether from→to is a legal pawn move onto the last rank. */
export function isPromotion(fen: string, from: string, to: string): boolean {
  try {
    return new Chess(fen).moves({ square: from as never, verbose: true }).some((m) => m.to === to && !!m.promotion)
  } catch {
    return false
  }
}

export type PromotionRole = 'q' | 'n' | 'r' | 'b'

/** promotionRoles is the picker's order: the usual choice first. */
export const promotionRoles: PromotionRole[] = ['q', 'n', 'r', 'b']

const placement = (fen: string) => fen.split(' ')[0]

/**
 * lastMove finds the move that turned one position into the next, as
 * [from, to]. Snapshots carry only the position, so the move is the legal
 * one that leads there. No such move (first load, reconnect after several
 * moves) means no highlight.
 */
export function lastMove(before: string | null | undefined, after: string | null | undefined): Key[] {
  if (!before || !after || placement(before) === placement(after)) return []
  let chess
  try {
    chess = new Chess(before)
  } catch {
    return []
  }
  for (const m of chess.moves({ verbose: true })) {
    if (placement(m.after) === placement(after)) return [m.from as Key, m.to as Key]
  }
  return []
}

const roles: Record<string, string> = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' }

/** pieceCss draws every piece set on a chessground board, one class per set (pieces-<set>). */
export function pieceCss(): string {
  const rules: string[] = []
  for (const { key } of pieceSets)
    for (const code of pieceCodes) {
      const url = pieceUrl(key, code)
      if (url) rules.push(`.ujr-ground.pieces-${key} piece.${roles[code[1]]}.${code[0] === 'w' ? 'white' : 'black'}{background-image:url("${url}")}`)
    }
  return rules.join('\n')
}
