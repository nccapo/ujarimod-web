// Captured pieces and the material lead, read from a position alone: what a
// side has captured is what the other side is missing from its starting set
// (promotions can make a count negative; those are shown as nothing).

const START: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 }
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }
const ORDER = ['q', 'r', 'b', 'n', 'p']

export type Material = { captured: string[]; lead: number }

/** material is, for white and black, the pieces each has taken and its lead in points. */
export function material(fen: string): { white: Material; black: Material } {
  const count: Record<string, number> = {}
  for (const ch of fen.split(' ')[0] ?? '') if (/[a-zA-Z]/.test(ch)) count[ch] = (count[ch] ?? 0) + 1
  const score = (lower: boolean) => ORDER.reduce((n, p) => n + VALUE[p] * (count[lower ? p : p.toUpperCase()] ?? 0), 0)
  const taken = (victimLower: boolean) =>
    ORDER.flatMap((p) => Array(Math.max(0, START[p] - (count[victimLower ? p : p.toUpperCase()] ?? 0))).fill(p) as string[])
  const diff = score(false) - score(true)
  return {
    white: { captured: taken(true), lead: Math.max(0, diff) },
    black: { captured: taken(false), lead: Math.max(0, -diff) },
  }
}

const glyph: Record<string, string> = { q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
/** glyphs shows captured pieces as chess symbols, e.g. "♜♞♟♟". */
export const glyphs = (pieces: string[]) => pieces.map((p) => glyph[p] ?? '').join('')
