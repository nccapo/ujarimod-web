import { Chess } from 'chess.js'

// Reading what Stockfish says over UCI (browser-analysis §4–§5, §9). The
// engine scores from the side to move; everything here turns that into
// White's point of view once, so the rest of the app never has to ask
// whose turn it was. A mate stays a mate: it is never folded into a
// centipawn number (§9).

/** Score is White's view: centipawns, or moves to mate (negative: Black mates). */
export type Score = { cp: number } | { mate: number }

/** Line is one principal variation at one depth. */
export type Line = { multipv: number; depth: number; score: Score; pv: string[] }

/** Info is a parsed `info` line that carries a score and a line. */
export type Info = Line & { nodes?: number; nps?: number }

const UCI_MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/

/** isUciMove is true for a move written as UCI (e2e4, e7e8q). */
export const isUciMove = (s: string) => UCI_MOVE.test(s)

/**
 * parseInfo reads one engine line. It returns null for anything that is
 * not a scored line with moves: `info string`, currmove progress, and the
 * lowerbound/upperbound lines Stockfish prints when a search window fails
 * (they are not the line's value and make the score jump).
 */
export function parseInfo(line: string, turn: 'w' | 'b'): Info | null {
  if (!line.startsWith('info ')) return null
  const t = line.split(/\s+/)
  let depth = -1
  let multipv = 1
  let score: Score | null = null
  let nodes: number | undefined
  let nps: number | undefined
  let pv: string[] = []
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'string':
        return null
      case 'depth':
        depth = Number(t[++i])
        break
      case 'multipv':
        multipv = Number(t[++i])
        break
      case 'nodes':
        nodes = Number(t[++i])
        break
      case 'nps':
        nps = Number(t[++i])
        break
      case 'score': {
        const kind = t[++i]
        const n = Number(t[++i])
        if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') return null
        if (!Number.isFinite(n)) return null
        const sign = turn === 'w' ? 1 : -1
        if (kind === 'cp') score = { cp: sign * n }
        else if (kind === 'mate') score = { mate: sign * n }
        else return null
        break
      }
      case 'pv':
        pv = t.slice(i + 1).filter(isUciMove)
        i = t.length
        break
    }
  }
  if (!score || depth < 1 || !pv.length || !(multipv >= 1)) return null
  return { depth, multipv, score, pv, nodes, nps }
}

/** parseBestmove returns the move of a `bestmove` line ('(none)' when there is none), or null. */
export function parseBestmove(line: string): string | null {
  const m = /^bestmove\s+(\S+)/.exec(line)
  return m ? m[1] : null
}

const isMate = (s: Score): s is { mate: number } => 'mate' in s

/** formatScore writes a score for people: +0.4, -1.2, #3, #-2. */
export function formatScore(s: Score): string {
  if (isMate(s)) return s.mate === 0 ? '#' : `#${s.mate}`
  const v = s.cp / 100
  const r = Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(1)
  if (r === '0.0' || r === '-0.0') return '0.0'
  return v > 0 ? `+${r}` : r
}

/**
 * whiteShare is White's part of an evaluation bar, from 0 to 1. Centipawns
 * go through lichess's winning-chances curve, so a small edge moves the bar
 * a little and a big one does not run off the end; a mate fills it.
 */
export function whiteShare(s: Score): number {
  if (isMate(s)) return s.mate > 0 ? 1 : s.mate < 0 ? 0 : 0.5
  const cp = Math.max(-1000, Math.min(1000, s.cp))
  const chances = 2 / (1 + Math.exp(-0.00368208 * cp)) - 1
  return 0.5 + chances / 2
}

/** PvMove is a line move in both spellings. */
export type PvMove = { uci: string; san: string }

/**
 * pvSan turns a line into SAN from the position it was searched in. It
 * stops at the first move chess.js will not play: a line is only advice.
 */
export function pvSan(fen: string, pv: string[], max = 14): PvMove[] {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return []
  }
  const out: PvMove[] = []
  for (const uci of pv.slice(0, max)) {
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      out.push({ uci, san: m.san })
    } catch {
      break
    }
  }
  return out
}
