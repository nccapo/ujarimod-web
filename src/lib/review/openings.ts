// The opening book of game review: which positions are theory, and the
// name of the opening. The data is lichess's chess-openings set (CC0),
// built into openings.json by scripts/openings.mjs. It is a separate
// chunk, loaded only when a review opens.

export type Book = {
  /** Every position of a named line, as positionHash. */
  has: (hash: number) => boolean
  /** The opening's name if a named line ends in this position. */
  name: (hash: number) => string | undefined
}

/**
 * positionHash is FNV-1a (32-bit) over the first four FEN fields:
 * placement, side to move, castling and en passant. Keep in step with
 * scripts/openings.mjs.
 */
export function positionHash(fen: string): number {
  const key = fen.split(' ').slice(0, 4).join(' ')
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

type Data = { names: string[]; book: string }

/** parseBook reads the built data: "hash" or "hash~nameIndex", base 36, comma separated. */
export function parseBook(data: Data): Book {
  const positions = new Map<number, number>()
  for (const entry of data.book.split(',')) {
    if (!entry) continue
    const [h, n] = entry.split('~')
    positions.set(parseInt(h, 36), n === undefined ? -1 : parseInt(n, 36))
  }
  return {
    has: (hash) => positions.has(hash),
    name: (hash) => {
      const i = positions.get(hash)
      return i === undefined || i < 0 ? undefined : data.names[i]
    },
  }
}

let loading: Promise<Book> | null = null

/** loadBook fetches the book once per page load. */
export function loadBook(): Promise<Book> {
  loading ??= import('./openings.json').then((m) => parseBook((m.default ?? m) as Data)).catch((e) => {
    loading = null
    throw e
  })
  return loading
}

/** An empty book: a review still works without the opening data, only with no book moves. */
export const noBook: Book = { has: () => false, name: () => undefined }
