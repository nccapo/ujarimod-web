import { Chess } from 'chess.js'
import { formatScore, type Score } from '../engine/uci'
import type { GameReview, MoveReview, PositionEval, Side } from './classify'

// ჯავახა is the coach of game review: he sums up the game, then talks
// through every move. What he says comes from the review itself (the
// classes, the scores, the engine's lines), so it is never made up; the
// wording varies, picked by the move's number so it stays put when the
// page redraws. The lines about one move are neutral (they fit both
// players' moves and a spectator); the summary speaks to the player when
// the person watching played the game. Like his lines in the bot game,
// these still want a native speaker's read.

/** Outcome of the game for White: 1, ½ or 0, or null if unknown. */
export type Result = 1 | 0.5 | 0 | null

export function resultOf(result?: string): Result {
  if (result === 'GAME_RESULT_WHITE_WIN') return 1
  if (result === 'GAME_RESULT_BLACK_WIN') return 0
  if (result === 'GAME_RESULT_DRAW') return 0.5
  return null
}

const pickBy = (n: number, xs: string[]) => xs[((n % xs.length) + xs.length) % xs.length]

const pct = (x: number) => `${Math.round(x)}%`

/**
 * summary is what the coach says when the review opens. me is the side of
 * the person watching, if they played.
 */
export function summary(r: GameReview, result: Result, me: Side | null): string {
  const n = r.moves.length
  if (!n) return 'სვლა არ გაკეთებულა — სამიმოხილვო არაფერია.'
  const wAcc = r.white.accuracy
  const bAcc = r.black.accuracy

  if (!me) {
    const lead = result === 1 ? 'თეთრებმა მოიგეს.' : result === 0 ? 'შავებმა მოიგეს.' : result === 0.5 ? 'პარტია ფრეთი დასრულდა.' : 'პარტია დასრულდა.'
    const better = Math.abs(wAcc - bAcc) < 3 ? 'ორივე მხარე თითქმის თანაბრად ზუსტი იყო' : wAcc > bAcc ? 'თეთრები უფრო ზუსტად თამაშობდნენ' : 'შავები უფრო ზუსტად თამაშობდნენ'
    return `${lead} ${better}: ${pct(wAcc)} და ${pct(bAcc)}.`
  }

  const mine = me === 'w' ? r.white : r.black
  const theirs = me === 'w' ? r.black : r.white
  const myPoints = r.graph.map((w) => (me === 'w' ? w : 1 - w))
  const best = Math.max(...myPoints)
  const worst = Math.min(...myPoints)
  const score: Result = result === null ? null : me === 'w' ? result : ((1 - result) as Result)
  const brilliant = mine.counts.brilliant > 0 ? ' ბრწყინვალე სვლაც იპოვე!' : ''
  const blunders = mine.counts.blunder

  if (score === 1) {
    if (worst <= 0.25) return `ცუდ დღეში იყავი, მაგრამ არ დანებდი და მოიგე. ასეთ ხასიათს ვაფასებ!${brilliant}`
    if (mine.accuracy >= 90) return `ძალიან სუფთა პარტია — ${pct(mine.accuracy)} სიზუსტე. ქე გეტყობა, რომ ვარჯიშობ!${brilliant}`
    if (theirs.counts.blunder + theirs.counts.mistake > 0) return `კარგი გამარჯვებაა. მეტოქემ შეცდომები დაუშვა და შენ არ აპატიე.${brilliant}`
    return `დამსახურებული გამარჯვება. შენი სიზუსტე — ${pct(mine.accuracy)}.${brilliant}`
  }
  if (score === 0) {
    if (best >= 0.75) return 'მოგებული პოზიცია გქონდა, მაგრამ ხელიდან გაგისხლტა. მოდი, ვნახოთ, სად აირია საქმე.'
    if (blunders === 1 && mine.accuracy >= 70) return 'კარგად თამაშობდი, მაგრამ ერთმა უხეშმა შეცდომამ ყველაფერი გადაწყვიტა.'
    if (mine.accuracy >= theirs.accuracy) return 'კარგად იბრძოდი, მაგრამ მეტოქემ საჭირო მომენტში უკეთ ითამაშა.'
    return `მეტოქემ ამჯერად უკეთ ითამაშა. შეცდომებზე ვისწავლოთ — მოდი, ერთად გადავხედოთ.${brilliant}`
  }
  if (score === 0.5) {
    if (best >= 0.75) return 'მოგების შანსი გქონდა, მაგრამ პარტია ფრეთი დასრულდა. ვნახოთ, სად გაგექცა.'
    if (worst <= 0.25) return `რთულ პოზიციას გადაურჩი და ფრე გამოგლიჯე. ყოჩაღ!${brilliant}`
    return `თანაბარი ბრძოლა იყო და ფრეც დამსახურებულია.${brilliant}`
  }
  return `შენი სიზუსტე — ${pct(mine.accuracy)}, მეტოქის — ${pct(theirs.accuracy)}.`
}

const pieceValue: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

/** material is a side's material minus the other's, in pawns. */
function material(chess: Chess, side: Side): number {
  let sum = 0
  for (const row of chess.board()) for (const p of row) if (p) sum += (p.color === side ? 1 : -1) * pieceValue[p.type]
  return sum
}

/**
 * lineSwing plays a line from a position and returns the SAN moves played
 * and how the side's material changed (in pawns) by the end. It stops
 * after max plies, at an even ply so the last capture's answer is in.
 */
export function lineSwing(fen: string, pv: string[], side: Side, max = 6): { sans: string[]; swing: number } {
  const chess = new Chess(fen)
  const start = material(chess, side)
  const sans: string[] = []
  for (const uci of pv.slice(0, max)) {
    try {
      sans.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san)
    } catch {
      break
    }
  }
  return { sans, swing: material(chess, side) - start }
}

const mateIn = (s: Score | undefined, side: Side): number | null => {
  if (!s || !('mate' in s) || s.mate === 0) return null
  const forSide = side === 'w' ? s.mate : -s.mate
  return forSide
}

/** Words of the eval: the score after the move, from White's view (+1.2, #3). */
export function evalText(e: PositionEval | null | undefined): string {
  if (!e) return ''
  if (e.over === 'mate') return e.white === 1 ? '1-0' : '0-1'
  if (e.over === 'draw') return '½-½'
  return e.score ? formatScore(e.score) : ''
}

export type MoveTalk = { title: string; text: string }

const titles: Record<MoveReview['cls'], string> = {
  brilliant: '{san} ბრწყინვალე სვლაა!!',
  great: '{san} დიდებული სვლაა!',
  best: '{san} საუკეთესო სვლაა',
  excellent: '{san} შესანიშნავი სვლაა',
  good: '{san} კარგი სვლაა',
  book: '{san} თეორიული სვლაა',
  inaccuracy: '{san} უზუსტობაა',
  mistake: '{san} შეცდომაა',
  miss: '{san} გაშვებული შანსია',
  blunder: '{san} უხეში შეცდომაა',
}

const lines: Record<MoveReview['cls'], string[]> = {
  brilliant: ['მასალის გაწირვა, რომელზეც მეტოქეს პასუხი არ აქვს.', 'ფიგურა გაიწირა და პოზიცია მაინც გაძლიერდა. ასეთ სვლებს ბაღისკიდეზე წლობით იხსენებენ.'],
  great: ['ერთადერთი სვლა, რომელიც აქ მუშაობდა — ძნელი საპოვნელი იყო.', 'ბევრი სვლა იყო, მაგრამ მხოლოდ ეს ინარჩუნებდა პოზიციას. კარგი თვალია!'],
  best: ['ზუსტად ასე ითამაშებდა ძრავიც.', 'სწორედ ეს უნდოდა პოზიციას.', 'ზუსტი სვლაა, დასამატებელი არაფერი მაქვს.', 'ჩემი ბებიაც ასე ითამაშებდა. ის კარგი მოთამაშე იყო.'],
  excellent: ['ძალიან კარგია — თითქმის საუკეთესოს ტოლი.', 'მყარი სვლაა, პოზიცია არ დაზარალებულა.'],
  good: ['ცუდი არ არის, თუმცა უფრო ძლიერი სვლაც იყო.', 'სვლა დასაშვებია, მაგრამ ცოტა უპირატესობა დაიკარგა.'],
  book: ['ასე თამაშობენ თეორიაში.', 'ეს სვლა ყველა სახელმძღვანელოშია.'],
  inaccuracy: ['პატარა უზუსტობაა, მაგრამ ჭადრაკში წვრილმანი არ არსებობს.', 'სვლა ცოტა სუსტია — პოზიციამ უკეთესი იცოდა.'],
  mistake: ['ეს სვლა უპირატესობის მნიშვნელოვან ნაწილს კარგავს.', 'აქ საქმე აირია. ასეთ მომენტში მეტი სიფრთხილე გმართებდა.'],
  miss: ['მეტოქემ შეცდომა დაუშვა, მაგრამ ის არ გამოყენებულა.', 'ოქროს შანსი იყო, მაგრამ ხელიდან გაიპარა.'],
  blunder: ['ეს სვლა პარტიის ბედს ცვლის.', 'რავა იყო ეს? ასეთი სვლის შემდეგ პოზიცია ინგრევა.'],
}

const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '')

/**
 * reason is a fact about the move from the engine's lines, if there is a
 * plain one to say: a mate it gives or allows or misses, material it wins
 * or loses.
 */
export function reason(m: MoveReview, before: PositionEval | null | undefined, after: PositionEval | null | undefined): string | null {
  const side = m.side
  const them: Side = side === 'w' ? 'b' : 'w'
  if (m.san.endsWith('#')) return 'მატი! პარტია დასრულდა.'
  const mineAfter = mateIn(after?.score, side)
  if (mineAfter !== null && mineAfter > 0) return `მატამდე ${mineAfter} სვლა რჩება.`
  if (mineAfter !== null && mineAfter < 0) return `ამის შემდეგ მეტოქეს მატი აქვს ${-mineAfter} სვლაში.`
  const mineBefore = mateIn(before?.score, side)
  if (m.bestSan && mineBefore !== null && mineBefore > 0) return `${m.bestSan} მატს იძლეოდა ${mineBefore} სვლაში.`
  if (after?.pv.length && (m.cls === 'mistake' || m.cls === 'blunder' || m.cls === 'miss' || m.cls === 'inaccuracy')) {
    const { sans, swing } = lineSwing(m.after, after.pv, them)
    if (swing >= 2) return `მეტოქე მასალას იგებს: ${sans.slice(0, 3).join(' ')}.`
  }
  if (m.bestSan && before?.pv.length && before.best === m.bestUci) {
    const { swing } = lineSwing(m.before, before.pv, side)
    if (swing >= 2) return `${m.bestSan} მასალას მოიგებდა.`
  }
  if ((m.cls === 'best' || m.cls === 'great' || m.cls === 'excellent') && after?.pv.length) {
    const { sans, swing } = lineSwing(m.after, after.pv, them)
    if (swing <= -2) return `ეს მასალას იგებს: ${m.san} ${sans.slice(0, 2).join(' ')}.`
  }
  return null
}

/** talk is what the coach says about one move. */
export function talk(m: MoveReview, before: PositionEval | null | undefined, after: PositionEval | null | undefined): MoveTalk {
  const title = fill(titles[m.cls], { san: m.san })
  const parts: string[] = []
  if (m.cls === 'book') parts.push(m.opening ? `${m.opening}.` : pickBy(m.ply, lines.book))
  else parts.push(pickBy(m.ply, lines[m.cls]))
  const why = reason(m, before, after)
  if (why) parts.push(why)
  if (m.bestSan && m.cls !== 'book' && !(why && why.startsWith(m.bestSan))) {
    if (m.cls === 'good' || m.cls === 'excellent') parts.push(`საუკეთესო იყო ${m.bestSan}.`)
    else if (m.cls === 'miss') parts.push(`${m.bestSan} უპირატესობას შეინარჩუნებდა.`)
    else if (m.cls === 'inaccuracy') parts.push(`უკეთესი იყო ${m.bestSan}.`)
    else if (m.cls === 'mistake' || m.cls === 'blunder') parts.push(`სწორი იყო ${m.bestSan}.`)
  }
  return { title, text: parts.join(' ') }
}

/** intro is what the coach says before the first move. */
export function intro(r: GameReview): string {
  return r.opening ? `პარტია დაიწყო ასე: ${r.opening}. გადავხედოთ სვლა-სვლა.` : 'გადავხედოთ პარტიას სვლა-სვლა.'
}
