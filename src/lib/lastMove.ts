// The board highlights the squares the last move touched. Snapshots carry
// only the position, so the squares come from comparing the previous FEN
// with the new one: a move changes 2 squares, castling 4, en passant 3.
// More than 4 changes means a jump (reconnect, first load): no highlight.

function squares(fen: string): Map<string, string> {
  const out = new Map<string, string>()
  const rows = fen.split(' ')[0]?.split('/') ?? []
  rows.forEach((row, i) => {
    let file = 0
    for (const ch of row) {
      if (/\d/.test(ch)) file += Number(ch)
      else {
        out.set(`${'abcdefgh'[file]}${8 - i}`, ch)
        file += 1
      }
    }
  })
  return out
}

/** changed lists the squares whose piece differs between two positions. */
export function changed(before: string | null | undefined, after: string | null | undefined): string[] {
  if (!before || !after || before.split(' ')[0] === after.split(' ')[0]) return []
  const a = squares(before)
  const b = squares(after)
  const out: string[] = []
  for (const f of 'abcdefgh')
    for (let r = 1; r <= 8; r++) {
      const s = `${f}${r}`
      if (a.get(s) !== b.get(s)) out.push(s)
    }
  return out.length >= 2 && out.length <= 4 ? out : []
}
