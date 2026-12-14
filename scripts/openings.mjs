// Builds the opening book of game review (src/lib/review/openings.json)
// from lichess's chess-openings data set (https://github.com/lichess-org/chess-openings,
// CC0: public domain).
//
//   git clone https://github.com/lichess-org/chess-openings /tmp/chess-openings
//   node scripts/openings.mjs /tmp/chess-openings [commit]
//
// Every named line is replayed with chess.js. Every position on the way
// is a book position; a position that ends a named line also carries the
// line's name. A position is stored as a 32-bit FNV-1a hash of the first
// four FEN fields (src/lib/review/openings.ts computes the same hash), so a
// game that reaches a book position by another move order is still in book.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Chess } from 'chess.js'

const dir = process.argv[2]
const commit = process.argv[3] ?? ''
if (!dir) {
  console.error('usage: node scripts/openings.mjs <chess-openings checkout> [commit]')
  process.exit(1)
}

/** Keep in step with positionHash in src/lib/review/openings.ts. */
function positionHash(fen) {
  const key = fen.split(' ').slice(0, 4).join(' ')
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

const lines = []
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(join(dir, `${f}.tsv`), 'utf8').split('\n').slice(1).filter(Boolean)
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t')
    const sans = pgn.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/)
    lines.push({ eco, name, sans })
  }
}

// Shorter lines first: a position's name is the one of the shortest line
// that ends there.
lines.sort((a, b) => a.sans.length - b.sans.length)

const names = []
const nameIndex = new Map()
const named = new Map() // hash -> name index
const book = new Set()
for (const l of lines) {
  const chess = new Chess()
  for (const san of l.sans) {
    chess.move(san)
    book.add(positionHash(chess.fen()))
  }
  const h = positionHash(chess.fen())
  if (named.has(h)) continue
  if (!nameIndex.has(l.name)) {
    nameIndex.set(l.name, names.length)
    names.push(l.name)
  }
  named.set(h, nameIndex.get(l.name))
}

const entries = [...book].sort((a, b) => a - b).map((h) => (named.has(h) ? `${h.toString(36)}~${named.get(h).toString(36)}` : h.toString(36)))
const out = {
  source: 'lichess-org/chess-openings (CC0)',
  commit,
  names,
  book: entries.join(','),
}
writeFileSync(new URL('../src/lib/review/openings.json', import.meta.url), JSON.stringify(out))
console.log(`${lines.length} lines, ${names.length} names, ${book.size} book positions`)
