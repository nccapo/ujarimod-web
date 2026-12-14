// PGN export of a finished game (game.record, proto ujr.game.v1.GameRecord)
// per the PGN standard: the seven-tag roster, then TimeControl,
// Termination, UTC date/time and clock comments.

export type RecordMove = {
  ply: number
  uci: string
  san: string
  white_remaining_ms?: string
  black_remaining_ms?: string
  played_at?: string
}

export type GameRecord = {
  game_id: string
  context?: { origin_type?: string; tournament_id?: string }
  white_player_id: string
  black_player_id: string
  rating_policy_id?: string
  time_control?: { initial_ms?: string; increment_ms?: string }
  result?: string
  termination?: string
  started_at?: string
  finished_at?: string
  moves?: RecordMove[]
  final_fen?: string
}

export const pgnResult: Record<string, string> = {
  GAME_RESULT_WHITE_WIN: '1-0',
  GAME_RESULT_BLACK_WIN: '0-1',
  GAME_RESULT_DRAW: '1/2-1/2',
}

// PGN Termination values (standard §9.8.1).
const pgnTermination: Record<string, string> = {
  TERMINATION_TIMEOUT: 'time forfeit',
  TERMINATION_TIMEOUT_VS_INSUFFICIENT_MATERIAL: 'time forfeit',
  TERMINATION_NO_FIRST_MOVE: 'abandoned',
}

// The reason in words, as the final comment.
const reasonText: Record<string, string> = {
  TERMINATION_CHECKMATE: 'checkmate',
  TERMINATION_RESIGNATION: 'resignation',
  TERMINATION_TIMEOUT: 'time forfeit',
  TERMINATION_STALEMATE: 'stalemate',
  TERMINATION_DRAW_AGREEMENT: 'draw by agreement',
  TERMINATION_NO_FIRST_MOVE: 'no first move within the limit',
  TERMINATION_THREEFOLD_REPETITION: 'threefold repetition',
  TERMINATION_FIFTY_MOVES: 'fifty-move rule',
  TERMINATION_INSUFFICIENT_MATERIAL: 'insufficient material',
  TERMINATION_TIMEOUT_VS_INSUFFICIENT_MATERIAL: 'time forfeit against insufficient material',
}

const tag = (name: string, value: string) => `[${name} "${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`

const pad = (n: number) => String(n).padStart(2, '0')

/** clk formats remaining milliseconds as PGN %clk h:mm:ss. */
export function clk(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

function utc(iso: string | undefined): { date: string; time: string } {
  if (!iso) return { date: '????.??.??', time: '??:??:??' }
  const d = new Date(iso)
  return {
    date: `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`,
  }
}

/** tbilisiDate is the game's date in Georgia (sporting-rules: Tbilisi time). */
function tbilisiDate(iso: string | undefined): string {
  if (!iso) return '????.??.??'
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
  return parts.replace(/-/g, '.')
}

/** wrap joins movetext tokens into lines of at most 79 characters. */
export function wrap(tokens: string[]): string {
  const lines: string[] = []
  let line = ''
  for (const t of tokens) {
    if (line && line.length + 1 + t.length > 79) {
      lines.push(line)
      line = t
    } else line = line ? `${line} ${t}` : t
  }
  if (line) lines.push(line)
  return lines.join('\n')
}

/** link false leaves out the Link tag: a game that is not on the platform (a bot game). */
export type PgnNames = { white: string; black: string; site: string; event?: string; link?: boolean }

/** pgnHeaders is the tag section of a finished game's PGN. */
export function pgnHeaders(r: GameRecord, n: PgnNames): string[] {
  const result = pgnResult[r.result ?? ''] ?? '*'
  const start = r.started_at ?? r.finished_at
  const { date, time } = utc(start)
  const initial = Math.round(Number(r.time_control?.initial_ms ?? 0) / 1000)
  const increment = Math.round(Number(r.time_control?.increment_ms ?? 0) / 1000)
  const tournament = r.context?.origin_type === 'ORIGIN_TYPE_TOURNAMENT'
  const event = n.event ?? (tournament ? 'Ujarimod tournament' : 'Ujarimod Friendly')
  return [
    tag('Event', event),
    tag('Site', n.site),
    tag('Date', tbilisiDate(start)),
    tag('Round', '-'),
    tag('White', n.white),
    tag('Black', n.black),
    tag('Result', result),
    tag('UTCDate', date),
    tag('UTCTime', time),
    tag('TimeControl', initial ? `${initial}+${increment}` : '-'),
    tag('Termination', pgnTermination[r.termination ?? ''] ?? (result === '*' ? 'unterminated' : 'normal')),
    ...(n.link === false ? [] : [tag('Link', `${n.site}/game/${r.game_id}/moves`)]),
  ]
}

/** toPGN renders a finished game; names are handles (OPEN-V04: public). */
export function toPGN(r: GameRecord, n: PgnNames): string {
  const result = pgnResult[r.result ?? ''] ?? '*'
  const headers = pgnHeaders(r, n)
  // One comment per move: the clock after it, and after the last move the
  // reason the game ended (two adjacent comments trip some readers).
  const tokens: string[] = []
  const moves = r.moves ?? []
  const reason = reasonText[r.termination ?? '']
  moves.forEach((m, i) => {
    if (m.ply % 2 === 1) tokens.push(`${(m.ply + 1) / 2}.`)
    tokens.push(m.san)
    const left = m.ply % 2 === 1 ? m.white_remaining_ms : m.black_remaining_ms
    const notes = [left !== undefined ? `[%clk ${clk(Number(left))}]` : '', i === moves.length - 1 ? (reason ?? '') : ''].filter(Boolean)
    if (notes.length) tokens.push(`{${notes.join(' ')}}`)
  })
  if (!moves.length && reason) tokens.push(`{${reason}}`)
  tokens.push(result)
  return `${headers.join('\n')}\n\n${wrap(tokens)}\n`
}

/** pgnFileName is a safe download name. */
export function pgnFileName(r: GameRecord, n: PgnNames): string {
  const safe = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '') || 'player'
  return `ujarimod_${safe(n.white)}_vs_${safe(n.black)}_${tbilisiDate(r.started_at ?? r.finished_at).replace(/\./g, '-')}.pgn`
}
