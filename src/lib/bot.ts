import { Chess } from 'chess.js'
import javakhaImage from '../assets/bots/javakha.jpg'
import type { Limits } from './engine/controller'
import type { GameRecord } from './pgn'

// Playing against a bot: Stockfish in the player's browser, the same
// vendored engine as analysis (browser-analysis §0). A bot game never
// reaches the server: it is unrated and kept only in this browser (see
// botSave). So here, unlike a platform game, chess.js does decide the result
// (mate, stalemate and the draw rules); there is no server snapshot to
// trust instead.

export type Bot = { id: string; name: string; image: string; tagline: string }

export const javakha: Bot = { id: 'javakha', name: 'ჯავახა', image: javakhaImage, tagline: 'Stockfish 19 — თამაშობს შენს ბრაუზერში' }

export type Level = { level: number; label: string; skill: number; limits: Limits }

// Stockfish's Skill Level (0–20) picks a weaker move on purpose; the depth
// and time cap keep the low levels from finding deep tactics anyway.
export const levels: Level[] = [
  { level: 1, label: 'დამწყები', skill: 0, limits: { depth: 1, movetime: 100 } },
  { level: 2, label: 'დამწყები', skill: 2, limits: { depth: 2, movetime: 150 } },
  { level: 3, label: 'მოყვარული', skill: 4, limits: { depth: 4, movetime: 200 } },
  { level: 4, label: 'მოყვარული', skill: 7, limits: { depth: 6, movetime: 300 } },
  { level: 5, label: 'გამოცდილი', skill: 10, limits: { depth: 8, movetime: 400 } },
  { level: 6, label: 'გამოცდილი', skill: 13, limits: { depth: 10, movetime: 600 } },
  { level: 7, label: 'ოსტატი', skill: 16, limits: { depth: 13, movetime: 900 } },
  { level: 8, label: 'მაქსიმუმი', skill: 20, limits: { depth: 18, movetime: 1500 } },
]

export const levelOf = (n: number): Level => levels.find((l) => l.level === n) ?? levels[0]

export type Side = 'white' | 'black'
export type SideChoice = Side | 'random'

export const pickSide = (c: SideChoice, rnd = Math.random): Side => (c === 'random' ? (rnd() < 0.5 ? 'white' : 'black') : c)

export const START = new Chess().fen()

/** Played is one move of the game: UCI, SAN and the position after it. */
export type Played = { uci: string; san: string; fen: string }

function replay(moves: Played[]): Chess {
  const chess = new Chess()
  for (const m of moves) chess.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] })
  return chess
}

/** play adds a move if it is legal in the game's position, else returns null. */
export function play(moves: Played[], uci: string): Played[] | null {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null
  const chess = replay(moves)
  try {
    const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    return [...moves, { uci: m.from + m.to + (m.promotion ?? ''), san: m.san, fen: chess.fen() }]
  } catch {
    return null
  }
}

/**
 * takeback undoes the player's last move and the bot's reply to it, so it
 * is the player's turn again. Before the bot has answered, only the
 * player's move goes.
 */
export function takeback(moves: Played[], me: Side): Played[] {
  const mine = me === 'white' ? 0 : 1 // my moves' index parity: White plays 0, 2, 4…
  let n = moves.length
  if (n && (n - 1) % 2 !== mine) n-- // the bot's reply
  if (n && (n - 1) % 2 === mine) n-- // my move
  return moves.slice(0, n)
}

export type Result = 'GAME_RESULT_WHITE_WIN' | 'GAME_RESULT_BLACK_WIN' | 'GAME_RESULT_DRAW'
export type Outcome = { result: Result; termination: string }

/** outcome is how the game ended on the board, or null while it goes on. */
export function outcome(moves: Played[]): Outcome | null {
  const chess = replay(moves)
  if (chess.isCheckmate())
    return { result: chess.turn() === 'w' ? 'GAME_RESULT_BLACK_WIN' : 'GAME_RESULT_WHITE_WIN', termination: 'TERMINATION_CHECKMATE' }
  const draw = (termination: string): Outcome => ({ result: 'GAME_RESULT_DRAW', termination })
  if (chess.isStalemate()) return draw('TERMINATION_STALEMATE')
  if (chess.isInsufficientMaterial()) return draw('TERMINATION_INSUFFICIENT_MATERIAL')
  if (chess.isThreefoldRepetition()) return draw('TERMINATION_THREEFOLD_REPETITION')
  if (chess.isDrawByFiftyMoves()) return draw('TERMINATION_FIFTY_MOVES')
  return null
}

/** resigned is the outcome when the player gives up. */
export const resigned = (me: Side): Outcome => ({
  result: me === 'white' ? 'GAME_RESULT_BLACK_WIN' : 'GAME_RESULT_WHITE_WIN',
  termination: 'TERMINATION_RESIGNATION',
})

/** verdict is the result from the player's side. */
export function verdict(o: Outcome, me: Side): 'win' | 'loss' | 'draw' {
  if (o.result === 'GAME_RESULT_DRAW') return 'draw'
  return (o.result === 'GAME_RESULT_WHITE_WIN') === (me === 'white') ? 'win' : 'loss'
}

export const BOT_PLAYER_ID = 'bot'

/**
 * record makes a finished bot game look like a platform game record, so
 * the analysis board and the PGN export take it as they are. The ids are
 * placeholders: the record never leaves the page.
 */
export function record(moves: Played[], o: Outcome, me: Side, meId: string, started: Date, finished: Date): GameRecord {
  return {
    game_id: 'bot',
    white_player_id: me === 'white' ? meId : BOT_PLAYER_ID,
    black_player_id: me === 'black' ? meId : BOT_PLAYER_ID,
    result: o.result,
    termination: o.termination,
    started_at: started.toISOString(),
    finished_at: finished.toISOString(),
    moves: moves.map((m, i) => ({ ply: i + 1, uci: m.uci, san: m.san })),
    final_fen: moves.length ? moves[moves.length - 1].fen : START,
  }
}
