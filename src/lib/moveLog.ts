import { Chess } from 'chess.js'

// The live game's move list. Snapshots carry only the position and ply
// (game.record answers for finished games only), so the client finds each
// move as the legal one that leads from the position it knew to the new
// one. What it cannot find stays a gap: a move is never invented. The
// snapshot remains the truth; the list only names the steps between them.

/** MoveCell is one move: its ply (1 = White's first move) and SAN. */
export type MoveCell = { ply: number; san: string }

/** MoveLog is the moves found so far and the position they lead to. */
export type MoveLog = { fen: string; ply: number; moves: MoveCell[] }

type Position = { fen: string; ply?: number }

/** MAX_CHAIN is how many plies a missed update may skip and still be found. */
export const MAX_CHAIN = 2

/**
 * positionKey is what makes two FENs the same position for the list:
 * placement, side to move, castling and en passant, without the clock
 * counters. chess.js rewrites the en passant square to its own rule (only
 * when a capture is possible), so a server FEN that always names it after a
 * double step still matches.
 */
export function positionKey(fen: string): string {
  let norm = fen
  try {
    norm = new Chess(fen).fen()
  } catch {
    // Not a FEN chess.js reads: compare it as it is.
  }
  return firstFields(norm)
}

const firstFields = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

/**
 * chain finds the moves that lead from one position to another in exactly
 * n plies (1 or 2). It answers only when exactly one line fits: two lines
 * that end in the same position (a promotion captured at once) leave a gap.
 */
export function chain(from: string, to: string, n: number): string[] | null {
  if (n < 1 || n > MAX_CHAIN) return null
  const want = positionKey(to)
  const found: string[][] = []
  const walk = (fen: string, line: string[]) => {
    let moves
    try {
      moves = new Chess(fen).moves({ verbose: true })
    } catch {
      return
    }
    for (const m of moves) {
      if (found.length > 1) return
      if (line.length + 1 === n) {
        // chess.js wrote m.after, so it needs no rewriting.
        if (firstFields(m.after) === want) found.push([...line, m.san])
      } else walk(m.after, [...line, m.san])
    }
  }
  walk(from, [])
  return found.length === 1 ? found[0] : null
}

/** start is the list for a first snapshot: what came before it is unknown. */
export function start(s: Position): MoveLog {
  return { fen: s.fen, ply: s.ply ?? 0, moves: [] }
}

/**
 * advance adds the move(s) between the known position and a newer
 * snapshot. A snapshot at the same ply (a draw offer, a clock update)
 * changes nothing. One or two plies on, the line that leads there is added;
 * further, or with no line that fits, the list keeps what it had and the
 * missing plies become a gap.
 */
export function advance(log: MoveLog, s: Position): MoveLog {
  const ply = s.ply ?? 0
  const d = ply - log.ply
  if (d === 0 && positionKey(log.fen) === positionKey(s.fen)) return log
  if (d <= 0) {
    // The position changed without moving on: the moves from here are not known.
    return { fen: s.fen, ply, moves: log.moves.filter((m) => m.ply < ply) }
  }
  const line = chain(log.fen, s.fen, d)
  const moves = line ? [...log.moves, ...line.map((san, i) => ({ ply: log.ply + i + 1, san }))] : log.moves
  return { fen: s.fen, ply, moves }
}

/**
 * resume picks up a stored list after a reload. It is used only if its
 * position is the snapshot's, or leads to it within MAX_CHAIN plies;
 * anything else starts over with the earlier moves unknown.
 */
export function resume(stored: MoveLog | null, s: Position): MoveLog {
  const ply = s.ply ?? 0
  if (!stored || stored.ply > ply) return start(s)
  const d = ply - stored.ply
  if (d === 0) return positionKey(stored.fen) === positionKey(s.fen) ? stored : start(s)
  const line = chain(stored.fen, s.fen, d)
  if (!line) return start(s)
  return { fen: s.fen, ply, moves: [...stored.moves, ...line.map((san, i) => ({ ply: stored.ply + i + 1, san }))] }
}

/** hasGap says some ply before the position is not in the list. */
export function hasGap(log: Pick<MoveLog, 'ply' | 'moves'>): boolean {
  return moveRows(log.moves, log.ply).some((r) => 'gap' in r)
}

export type MoveRow = { n: number; white?: MoveCell; black?: MoveCell } | { gap: true }

/**
 * moveRows groups moves into numbered pairs (1. e4 e5) for the list. Plies
 * that are not known, before, between or after the moves, become one gap
 * row each run.
 */
export function moveRows(moves: MoveCell[], ply: number): MoveRow[] {
  const out: MoveRow[] = []
  let next = 1
  for (const m of [...moves].sort((a, b) => a.ply - b.ply)) {
    if (m.ply < next) continue
    if (m.ply > next) out.push({ gap: true })
    const n = Math.ceil(m.ply / 2)
    const prev = out[out.length - 1]
    if (m.ply % 2 === 1) out.push({ n, white: m })
    else if (m.ply === next && prev && 'n' in prev && prev.n === n && !prev.black) prev.black = m
    else out.push({ n, black: m })
    next = m.ply + 1
  }
  if (ply >= next) out.push({ gap: true })
  return out
}

/** load reads a stored list, or null if there is none or it is not one. */
export function load(store: Pick<Storage, 'getItem'>, key: string): MoveLog | null {
  try {
    const v = JSON.parse(store.getItem(key) ?? '') as MoveLog
    if (typeof v?.fen !== 'string' || typeof v.ply !== 'number' || !Array.isArray(v.moves)) return null
    if (!v.moves.every((m) => typeof m?.ply === 'number' && typeof m.san === 'string')) return null
    return v
  } catch {
    return null
  }
}

/** save stores the list; a full or blocked storage only costs the reload. */
export function save(store: Pick<Storage, 'setItem'>, key: string, log: MoveLog): void {
  try {
    store.setItem(key, JSON.stringify(log))
  } catch {
    // Nothing to do: the list still shows until the page reloads.
  }
}

/** storageKey is the sessionStorage key of a game's list. */
export const storageKey = (gameId: string) => `moves:${gameId}`
