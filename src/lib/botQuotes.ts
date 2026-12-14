import { Chess } from 'chess.js'
import type { Outcome, Played, Side } from './bot'
import { verdict } from './bot'

// ჯავახა talks: one line with every move he makes, and at the start and
// the end of a game. The line is picked at random from the group that fits
// what just happened on the board (his capture, a check, the player taking
// his piece…), never the same line twice in a row. The lines were written
// for the bot and still want a native speaker's read.

export type Mood =
  | 'start'
  | 'move'
  | 'slow'
  | 'capture'
  | 'check'
  | 'ouch'
  | 'checked'
  | 'castle'
  | 'promote'
  | 'queen'
  | 'knight'
  | 'takeback'
  | 'win'
  | 'lose'
  | 'draw'
  | 'resigned'

export const quotes: Record<Mood, string[]> = {
  start: [
    'მოდი, ვნახოთ, რა შეგიძლია.',
    'ჯავახა მზადაა. შენ?',
    'წესები ვიცი. დაახლოებით.',
    'დღეს კარგ ფორმაში ვარ. მგონი.',
    'ფიგურები დავალაგე, ჩაი დავისხი. დავიწყოთ.',
    'გაფრთხილებ: ბავშვობაში ეზოს ჩემპიონი ვიყავი.',
  ],
  move: [
    'ეს სვლა ბებიაჩემმა მასწავლა.',
    'ჰმ... ასე ვითამაშოთ.',
    'ნუ ჩქარობ, ჭადრაკი მარათონია.',
    'ეს სვლა ხვალ გაგიკვირდება.',
    'გეგმა მაქვს. ჯერ არ ვიცი, რა გეგმა, მაგრამ მაქვს.',
    'ეს სვლა ტელევიზორში ვნახე.',
    'მშვიდად, მშვიდად... ყველაფერი კონტროლის ქვეშაა.',
    'შენი ჯერია. არ მეჩქარება.',
    'ეს სვლა ჩემს დღიურში ჩავწერე.',
    'ვიცი, ვიცი, გენიალურია.',
    'ერთი წუთით მეგონა, რომ ვაგებდი. მერე გადამიარა.',
    'ამ პოზიციაში ხაჭაპური მომინდა.',
    'ჩემი ფიგურები ჩემზე უკეთ თამაშობენ.',
    'აბა, ახლა შენ რას იზამ?',
    'სვლა გავაკეთე და არ ვნანობ. ჯერჯერობით.',
    'დაფა ისე გამოიყურება, როგორც ჩემი ოთახი.',
    'ეს ჩემი საიდუმლო იარაღია. ოღონდ არავის უთხრა.',
    'ვაზროვნებ, მაშასადამე ვთამაშობ.',
    'ასეთ სვლებს წიგნებში არ წერენ. ჯერ.',
    'ამ სვლაზე სამი დღე ვფიქრობდი. კარგი, სამი წამი.',
    'ცენტრი ჩემია. ან, ყოველ შემთხვევაში, ასე მგონია.',
    'ეს სვლა მეზობელს დავანახე, მოეწონა.',
    'რა ლამაზი პოზიციაა. ვისთვის — არ ვიცი.',
    'ნელა, მაგრამ დარწმუნებით.',
    'ზოგჯერ საუკეთესო სვლა ისაა, რომელსაც არ ელოდები.',
    'კარგი, შენი რიგია. მე ჩაის დავლევ.',
  ],
  slow: [
    'ყავა გამიცივდა, სანამ შენ ფიქრობდი.',
    'დიდხანს იფიქრე. ღირდა?',
    'ცოტა ხანიც და სადილის დრო მოვა.',
    'მეგონა, ჩაგეძინა.',
  ],
  capture: [
    'ეს ფიგურა მე წავიღე, თუ არ გეწყინება.',
    'მადლობა საჩუქრისთვის!',
    'ნამცხვარივით გემრიელი იყო.',
    'ერთი ნაკლები. ბევრი დარჩა.',
    'ბოდიში, მაგრამ ეს ახლა ჩემია.',
    'ამას ტყუილად დატოვე.',
    'ჯიბეში ჩავიდე. მერე დაგიბრუნებ. არა.',
  ],
  check: [
    'შახი! მეფეს ფრთხილად!',
    'ხომ არ შეგეშინდა? შახია.',
    'მეფე, დაიმალე!',
    'შახი. უბრალოდ შეგახსენებ, რომ აქ ვარ.',
    'კაკუნ-კაკუნ. ვინ არის? შახი.',
  ],
  ouch: [
    'აუ! ეგ ჩემი საყვარელი ფიგურა იყო.',
    'ვაიმე. დედაჩემს არ უთხრა.',
    'ეს ტაქტიკური უკანდახევა იყო.',
    'არაუშავს, მაინც არ მომწონდა.',
    'ეგ ფიგურა სპეციალურად დაგიტოვე. რა თქმა უნდა.',
    'კარგი, ეგ ჩავთვალოთ, რომ შენ გაჩუქე... არა, მოიცა.',
  ],
  checked: [
    'რა მოხდა? მეფეს ეძინა.',
    'კარგი, კარგი, გავიქეცი.',
    'შახი მე? ვინ მოიფიქრა ეს წესები?',
    'მეფეს ასეთი მოპყრობა არ უყვარს.',
  ],
  castle: [
    'მეფე სახლში გავაპარე.',
    'ციხე-სიმაგრე მზადაა.',
    'როქი. მეფესაც სჭირდება დასვენება.',
  ],
  promote: [
    'პაიკი ლაზიერი გახდა. ოცნებები ახდება!',
    'პატარა პაიკი გაიზარდა.',
  ],
  queen: [
    'ლაზიერი სასეირნოდ გავიდა.',
    'ლაზიერი ბრძოლაში შედის. ფრთხილად.',
    'ჩემი ლაზიერი დღეს ძალიან ენერგიულია.',
  ],
  knight: [
    'ცხენი ხტება, ცხენი ხტება...',
    'ჩემი მხედარი დღეს განსაკუთრებით ხტუნავს.',
    'მხედარი კუთხიდან კუთხეში. ვერ დაიჭერ.',
  ],
  takeback: [
    'კარგი, არ დავინახე. თავიდან სცადე.',
    'წაშლილია. მე არაფერი მახსოვს.',
    'ერთხელ კიდევ? კარგი, მეგობრულად.',
  ],
  win: [
    'მატი! ნუ წუხარ, მე ყველას ვუგებ. თითქმის.',
    'კარგი პარტია იყო. ჩემთვის.',
    'რევანში? მე არ მეჩქარება.',
    'მატი. ახლა კი ხაჭაპურის დროა.',
  ],
  lose: [
    'როგორ?! ეს ჩემს სცენარში არ ეწერა.',
    'კარგი, ამჯერად შენ მოიგე. მომავალში ვნახოთ.',
    'ვაღიარებ, ძლიერი ხარ.',
    'ეს არ ითვლება, მზე თვალში მანათებდა.',
  ],
  draw: [
    'ფრე. მეგობრობამ გაიმარჯვა.',
    'არავინ წააგო — იდეალურია.',
    'ფრე. ორივე გმირები ვართ.',
  ],
  resigned: [
    'უკვე? ახლა ხომ იწყებოდა ყველაზე საინტერესო!',
    'დანებება მიღებულია. ჩაი გინდა?',
    'კარგი, ამჯერად მოგიგე. შემდეგში უფრო მაგრად ვითამაშოთ.',
  ],
}

/** A player's move counts as slow after this long. */
export const SLOW_MS = 25_000

/**
 * moodOf is what ჯავახა reacts to after his own move (the last one in
 * moves): what his move did first, then what the player's move before it
 * did, then how long the player thought.
 */
export function moodOf(moves: Played[], playerMs = 0): Mood {
  const chess = new Chess()
  const verbose = moves.map((m) => chess.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] }))
  const mine = verbose[verbose.length - 1]
  const theirs = verbose[verbose.length - 2]
  if (!mine) return 'move'
  if (mine.san.includes('+')) return 'check'
  if (mine.promotion) return 'promote'
  if (mine.captured) return 'capture'
  if (theirs?.captured) return 'ouch'
  if (theirs?.san.includes('+')) return 'checked'
  if (mine.flags.includes('k') || mine.flags.includes('q')) return 'castle'
  if (playerMs >= SLOW_MS) return 'slow'
  // A piece's own line now and then, so they stay a surprise.
  if (mine.piece === 'q' && Math.random() < 0.5) return 'queen'
  if (mine.piece === 'n' && Math.random() < 0.35) return 'knight'
  return 'move'
}

/** endMood is his line for a finished game, from his side. */
export function endMood(o: Outcome, me: Side): Mood {
  if (o.termination === 'TERMINATION_RESIGNATION') return 'resigned'
  const v = verdict(o, me)
  return v === 'win' ? 'lose' : v === 'loss' ? 'win' : 'draw'
}

/** pick is a random line of the mood, other than last when there is another. */
export function pick(mood: Mood, last?: string, rnd = Math.random): string {
  const pool = quotes[mood]
  const choices = pool.length > 1 ? pool.filter((q) => q !== last) : pool
  return choices[Math.floor(rnd() * choices.length) % choices.length]
}
