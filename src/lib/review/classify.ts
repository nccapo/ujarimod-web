import { Chess, type Square } from 'chess.js'
import { whiteShare, type Score } from '../engine/uci'
import { positionHash, type Book } from './openings'

// Game review: every move of a finished game gets a class (book, best,
// blunder…), every player an accuracy, from the engine's evaluation of
// each position (Bible: browser-analysis.md; game review runs on the same
// engine in the player's browser and never reaches the server).
//
// The measure is expected points: a score turned into the share of the
// game the side would be expected to take, 0 to 1, through lichess's
// winning-chances curve (engine/uci.ts whiteShare). A move's loss is how
// much of that the mover gave away against the engine's best move; the
// class follows from the loss, with these thresholds (as published for
// chess.com's Classification V2):
//
//   best        the engine's first choice
//   excellent   ≤ 0.02    good         ≤ 0.05
//   inaccuracy  ≤ 0.10    mistake      ≤ 0.20    blunder > 0.20
//
// and four classes that need more than the loss:
//
//   book        the position after the move is a named opening's position,
//               and every move before it was book too
//   great       the best move, and the only good one: the next best loses
//               at least GREAT_GAP
//   brilliant   a best or excellent move that offers material (a piece
//               left to be taken at a gain), after which the mover is not
//               worse, played in a position that was not already won
//   miss        a mistake or blunder right after the opponent's own mistake,
//               which gives back what the opponent gave and no more
//
// Accuracy is lichess's published formula (lila AccuracyPercent): each
// move's accuracy from the drop in the mover's winning chances, and a
// player's accuracy the mean of a volatility-weighted mean and the
// harmonic mean of their moves.

export type Cls = 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book' | 'inaccuracy' | 'mistake' | 'miss' | 'blunder'

/** The classes in the order of the summary table. */
export const classes: Cls[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder']

/** Classes worth a mark in the move list and a dot on the graph. */
export const notable = new Set<Cls>(['brilliant', 'great', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'])

/** Classes after which the review offers a retry and shows the better move. */
export const errors = new Set<Cls>(['inaccuracy', 'mistake', 'miss', 'blunder'])

export const GREAT_GAP = 0.15

export type Side = 'w' | 'b'

/** PositionEval is the engine's verdict on one position, White's view. */
export type PositionEval = {
  /** Expected points for White, 0 to 1. */
  white: number
  /** The engine's score; none for a finished position. */
  score?: Score
  /** The engine's first move and line. */
  best?: string
  pv: string[]
  /** The engine's second line, if the position has one. */
  second?: { uci: string; white: number; score: Score }
  /** The game is over in this position. */
  over?: 'mate' | 'draw'
  depth?: number
}

/** fromLines turns an engine result (best line first, White's view) into a PositionEval. */
export function fromLines(lines: { score: Score; pv: string[] }[], depth?: number): PositionEval | null {
  const [a, b] = lines
  if (!a?.pv.length) return null
  return {
    white: whiteShare(a.score),
    score: a.score,
    best: a.pv[0],
    pv: a.pv,
    ...(b?.pv.length ? { second: { uci: b.pv[0], white: whiteShare(b.score), score: b.score } } : {}),
    ...(depth ? { depth } : {}),
  }
}

/** terminal is the verdict on a finished position without the engine, or null if moves remain. */
export function terminal(fen: string): PositionEval | null {
  let c: Chess
  try {
    c = new Chess(fen)
  } catch {
    return null
  }
  if (c.isCheckmate()) return { white: c.turn() === 'w' ? 0 : 1, pv: [], over: 'mate' }
  if (c.isStalemate() || c.isInsufficientMaterial()) return { white: 0.5, pv: [], over: 'draw' }
  return null
}

export type Phase = 'opening' | 'middlegame' | 'endgame'

export type MoveReview = {
  /** 1 is White's first move. */
  ply: number
  side: Side
  san: string
  uci: string
  before: string
  after: string
  cls: Cls
  /** Expected points the mover gave away, 0 to 1. */
  loss: number
  /** The mover's expected points before (with best play) and after the move. */
  was: number
  now: number
  /** Lichess-style move accuracy, 0 to 100. */
  accuracy: number
  /** The engine's best move in the position before, when it differs from the move played. */
  bestUci?: string
  bestSan?: string
  phase: Phase
  /** The opening's name, for a book move that reaches a named position. */
  opening?: string
  /** The move offered material (the brilliant test), for the coach. */
  sacrifice?: boolean
}

export type SideStats = { accuracy: number; counts: Record<Cls, number>; phases: Record<Phase, { accuracy: number; moves: number; book: boolean } | null> }

export type GameReview = {
  moves: MoveReview[]
  white: SideStats
  black: SideStats
  /** The name of the last named book position the game reached. */
  opening?: string
  /** Expected points for White after each ply, 0 the start: the graph. */
  graph: number[]
}

const value: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

const moverPoints = (white: number, side: Side) => (side === 'w' ? white : 1 - white)

/** classOfLoss is the class a loss alone gives, for a move that is not the engine's first choice. */
export function classOfLoss(loss: number): Cls {
  if (loss <= 0.02) return 'excellent'
  if (loss <= 0.05) return 'good'
  if (loss <= 0.1) return 'inaccuracy'
  if (loss <= 0.2) return 'mistake'
  return 'blunder'
}

/**
 * moveAccuracy is lichess's accuracy of a move from the mover's winning
 * chances before and after it, in percent (lila AccuracyPercent, with its
 * +1 uncertainty bonus).
 */
export function moveAccuracy(before: number, after: number): number {
  if (after >= before) return 100
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411
  return Math.max(0, Math.min(100, raw + 1))
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

function stdDev(xs: number[]): number {
  const m = mean(xs)
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)))
}

/**
 * gameAccuracy is lichess's game accuracy for both sides from White's
 * winning chances (percent) after each ply, the start included. Each move
 * is weighted by how much the evaluation moved around it, so a calm game
 * does not drown out the moments that mattered.
 */
export function gameAccuracy(win: number[]): { w: number | null; b: number | null; moves: number[] } {
  const n = win.length
  if (n < 2) return { w: null, b: null, moves: [] }
  const size = Math.max(2, Math.min(8, Math.floor(n / 10)))
  const windows: number[][] = []
  for (let i = 0; i < Math.min(size, n) - 2; i++) windows.push(win.slice(0, size))
  for (let i = 0; i + size <= n; i++) windows.push(win.slice(i, i + size))
  const weights = windows.map((w) => Math.max(0.5, Math.min(12, stdDev(w))))
  const per: { side: Side; acc: number; weight: number }[] = []
  const moves: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const side: Side = i % 2 === 0 ? 'w' : 'b'
    const before = side === 'w' ? win[i] : 100 - win[i]
    const after = side === 'w' ? win[i + 1] : 100 - win[i + 1]
    const acc = moveAccuracy(before, after)
    moves.push(acc)
    per.push({ side, acc, weight: weights[i] ?? 1 })
  }
  const of = (side: Side) => {
    const xs = per.filter((p) => p.side === side)
    if (!xs.length) return null
    const weighted = xs.reduce((a, p) => a + p.acc * p.weight, 0) / xs.reduce((a, p) => a + p.weight, 0)
    const harmonic = xs.length / xs.reduce((a, p) => a + 1 / Math.max(p.acc, 0.1), 0)
    return (weighted + harmonic) / 2
  }
  return { w: of('w'), b: of('b'), moves }
}

/**
 * phaseOf says which part of the game a position belongs to, in the manner
 * of lichess's divider: the middlegame begins once few pieces are left or
 * a back rank has emptied out (or at move 16 at the latest), the endgame
 * once at most six pieces besides kings and pawns remain.
 */
export function phaseOf(fen: string, ply: number, already: Phase = 'opening'): Phase {
  const board = fen.split(' ')[0]
  const pieces = board.replace(/[^nbrqNBRQ]/g, '').length
  if (pieces <= 6) return 'endgame'
  if (already !== 'opening') return already
  const ranks = board.split('/')
  const count = (rank: string, re: RegExp) => rank.replace(re, '').length
  const sparse = count(ranks[7], /[^A-Z]/g) < 4 || count(ranks[0], /[^a-z]/g) < 4
  return pieces <= 10 || sparse || ply > 30 ? 'middlegame' : 'opening'
}

/**
 * gainOnCapture is what the opponent of the piece on sq would net by
 * taking it with their cheapest attacker: its value, minus that attacker's
 * if the square is defended. A rough static exchange, enough to tell an
 * offered piece from a protected one.
 */
function gainOnCapture(chess: Chess, sq: Square, worth: number): number {
  const piece = chess.get(sq)
  if (!piece) return 0
  const them = piece.color === 'w' ? 'b' : 'w'
  const attackers = chess.attackers(sq, them)
  if (!attackers.length) return 0
  const cheapest = Math.min(...attackers.map((a) => value[chess.get(a)?.type ?? 'k'] || 100))
  const defended = chess.attackers(sq, piece.color).length > 0
  return worth - (defended ? cheapest : 0)
}

/**
 * sacrifice says whether a move offers material: the moved piece, or
 * another piece of the mover that was safe before, can now be taken at a
 * gain of two points or more (less whatever the move itself captured).
 * Pawns do not count as offered pieces; a pawn that promotes is worth a
 * pawn.
 */
export function sacrifice(before: string, uci: string): boolean {
  const chess = new Chess(before)
  const from = uci.slice(0, 2) as Square
  const to = uci.slice(2, 4) as Square
  const moving = chess.get(from)
  if (!moving) return false
  const side = moving.color
  // Pieces that were already en prise before the move are not newly offered.
  const hungBefore = new Set<string>()
  for (const row of chess.board()) for (const p of row) if (p && p.color === side && p.type !== 'p' && p.type !== 'k' && gainOnCapture(chess, p.square, value[p.type]) >= 2) hungBefore.add(p.square)
  let captured = 0
  try {
    const m = chess.move({ from, to, promotion: uci[4] })
    captured = m.captured ? value[m.captured] : 0
  } catch {
    return false
  }
  const movedWorth = moving.type === 'p' ? 1 : value[moving.type]
  if (moving.type !== 'p' && moving.type !== 'k' && gainOnCapture(chess, to, movedWorth) - captured >= 2) return true
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.color !== side || p.type === 'p' || p.type === 'k' || p.square === to || hungBefore.has(p.square)) continue
      if (gainOnCapture(chess, p.square, value[p.type]) - captured >= 2) return true
    }
  }
  return false
}

/**
 * obvious says whether the only good move is one anybody would see: it
 * answers a check, rescues a piece that was en prise, or takes a piece the
 * opponent left en prise. Such a move is best, never great.
 */
export function obvious(before: string, uci: string): boolean {
  const chess = new Chess(before)
  if (chess.inCheck()) return true
  const from = uci.slice(0, 2) as Square
  const to = uci.slice(2, 4) as Square
  const moving = chess.get(from)
  if (moving && moving.type !== 'p' && moving.type !== 'k' && gainOnCapture(chess, from, value[moving.type]) >= 2) return true
  const target = chess.get(to)
  return !!target && gainOnCapture(chess, to, value[target.type]) >= 2
}

const sanOf = (fen: string, uci: string): string | undefined => {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
  } catch {
    return undefined
  }
}

const emptyCounts = (): Record<Cls, number> => Object.fromEntries(classes.map((c) => [c, 0])) as Record<Cls, number>

export type Played = { san: string; uci: string }

/**
 * review classifies a game. fens are the positions from the start (fens[i]
 * is the position after i plies), moves the plies between them, evals the
 * engine's verdict on each position (a finished position may come from
 * terminal()). A move whose two positions are not both evaluated is left
 * out, so a partial review can be shown while the engine works.
 */
export function review(fens: string[], moves: Played[], evals: (PositionEval | null | undefined)[], book: Book): GameReview {
  const out: MoveReview[] = []
  let inBook = true
  let opening: string | undefined
  let phase: Phase = 'opening'
  const graph: number[] = []
  for (let i = 0; i < fens.length; i++) {
    const e = evals[i]
    if (!e) break
    graph.push(e.white)
  }
  for (let i = 0; i < moves.length && i + 1 < fens.length; i++) {
    const before = fens[i]
    const after = fens[i + 1]
    const m = moves[i]
    const side: Side = before.split(' ')[1] === 'b' ? 'b' : 'w'
    phase = phaseOf(before, i, phase)
    const hash = positionHash(after)
    if (inBook && !book.has(hash)) inBook = false
    const named = inBook ? book.name(hash) : undefined
    if (named) opening = named
    const eb = evals[i]
    const ea = evals[i + 1]
    if (!eb || !ea) break
    const was = moverPoints(eb.white, side)
    const now = moverPoints(ea.white, side)
    const loss = Math.max(0, was - now)
    const isBest = !!eb.best && eb.best === m.uci
    let cls: Cls
    let sac = false
    const legal = new Chess(before).moves().length
    if (inBook) cls = 'book'
    else if (isBest || legal === 1) {
      cls = 'best'
      const prevMove = i > 0 ? moves[i - 1] : undefined
      const recapture = !!prevMove && prevMove.san.includes('x') && prevMove.uci.slice(2, 4) === m.uci.slice(2, 4)
      const second = eb.second ? moverPoints(eb.second.white, side) : undefined
      const mates = m.san.endsWith('#')
      if (legal > 1 && second !== undefined && was - second >= GREAT_GAP && !recapture && !mates && !obvious(before, m.uci)) cls = 'great'
    } else cls = classOfLoss(loss)

    // Brilliant: a sound offer of material in a position that was not
    // already won, or one that forces mate.
    const forcesMate = !!ea.score && 'mate' in ea.score && (side === 'w' ? ea.score.mate > 0 : ea.score.mate < 0)
    if (!inBook && legal > 1 && (cls === 'best' || cls === 'great' || cls === 'excellent') && (was < 0.95 || forcesMate) && now >= 0.45) {
      sac = sacrifice(before, m.uci)
      if (sac) cls = 'brilliant'
    }

    // Miss: giving back what the opponent's own mistake had given.
    if ((cls === 'mistake' || cls === 'blunder') && out.length) {
      const prev = out[out.length - 1]
      const theirLoss = prev.loss
      const mineBeforeTheirMistake = 1 - prev.was
      if (theirLoss >= 0.1 && now >= mineBeforeTheirMistake - 0.05) cls = 'miss'
    }

    out.push({
      ply: i + 1,
      side,
      san: m.san,
      uci: m.uci,
      before,
      after,
      cls,
      loss,
      was,
      now,
      accuracy: 0,
      ...(eb.best && !isBest && cls !== 'book' && cls !== 'brilliant' ? { bestUci: eb.best, bestSan: sanOf(before, eb.best) } : {}),
      phase,
      ...(named ? { opening: named } : {}),
      ...(sac ? { sacrifice: true } : {}),
    })
  }

  const acc = gameAccuracy(graph.slice(0, out.length + 1).map((w) => w * 100))
  out.forEach((m, i) => (m.accuracy = acc.moves[i] ?? 100))

  const stats = (side: Side): SideStats => {
    const mine = out.filter((m) => m.side === side)
    const counts = emptyCounts()
    for (const m of mine) counts[m.cls]++
    const phases = {} as SideStats['phases']
    for (const p of ['opening', 'middlegame', 'endgame'] as Phase[]) {
      const xs = mine.filter((m) => m.phase === p)
      phases[p] = xs.length ? { accuracy: mean(xs.map((m) => m.accuracy)), moves: xs.length, book: xs.every((m) => m.cls === 'book') } : null
    }
    return { accuracy: (side === 'w' ? acc.w : acc.b) ?? 0, counts, phases }
  }

  return { moves: out, white: stats('w'), black: stats('b'), opening, graph }
}

/**
 * phaseClass is the mark of a phase in the summary, from its accuracy (a
 * phase of book moves only is book).
 */
export function phaseClass(p: { accuracy: number; book: boolean }): Cls {
  if (p.book) return 'book'
  if (p.accuracy >= 90) return 'best'
  if (p.accuracy >= 80) return 'excellent'
  if (p.accuracy >= 65) return 'good'
  if (p.accuracy >= 50) return 'inaccuracy'
  if (p.accuracy >= 35) return 'mistake'
  return 'blunder'
}

/**
 * accepts says whether a move tried in a retry is good enough: the
 * engine's first choice, or its second when that is just as good.
 */
export function accepts(e: PositionEval, side: Side, uci: string): boolean {
  if (e.best === uci) return true
  if (e.second?.uci !== uci) return false
  return moverPoints(e.white, side) - moverPoints(e.second.white, side) <= 0.02
}

/**
 * replay plays a game's SAN moves from the start: the positions (fens[i]
 * after i moves) and the moves in both spellings. Like the move list, it
 * stops at a move chess.js cannot replay; the review then covers the moves
 * before it.
 */
export function replay(moves: { san: string }[]): { fens: string[]; played: Played[] } {
  const chess = new Chess()
  const fens = [chess.fen()]
  const played: Played[] = []
  for (const m of moves) {
    let mv
    try {
      mv = chess.move(m.san)
    } catch {
      break
    }
    played.push({ san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? '') })
    fens.push(chess.fen())
  }
  return { fens, played }
}
