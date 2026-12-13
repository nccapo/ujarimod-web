import { Chess } from 'chess.js'
import type { Score } from '../engine/uci'
import type { RecordMove } from '../pgn'

// The research workspace of browser analysis (browser-analysis §1, §4).
//
// The tree starts as a copy of a finished game's moves: those nodes are
// the origin and can be neither changed nor deleted. A move tried from any
// position becomes a new branch beside the origin, never a replacement.
// Nothing in here talks to the Game service; the tree lives only on this
// page (OPEN-A03: session only, with a PGN export).

export type Node = {
  id: string
  parent: string | null
  ply: number
  /** Empty at the root. */
  san: string
  uci: string
  fen: string
  /** The origin game's moves; the first child, when there is one, is the origin line. */
  origin: boolean
  children: string[]
}

export type Tree = { root: string; nodes: Record<string, Node>; seq: number }

export const ROOT = 'r'

const START = new Chess().fen()

/**
 * fromGame copies a finished game into a tree. Like the move list, it
 * stops at a move chess.js cannot replay: the analysis then covers the
 * moves before it.
 */
export function fromGame(moves: RecordMove[]): Tree {
  const chess = new Chess()
  const nodes: Record<string, Node> = { [ROOT]: { id: ROOT, parent: null, ply: 0, san: '', uci: '', fen: START, origin: true, children: [] } }
  let parent = ROOT
  for (const m of moves) {
    let played
    try {
      played = chess.move(m.san)
    } catch {
      break
    }
    const ply = nodes[parent].ply + 1
    const id = `g${ply}`
    nodes[id] = {
      id,
      parent,
      ply,
      san: played.san,
      uci: played.from + played.to + (played.promotion ?? ''),
      fen: chess.fen(),
      origin: true,
      children: [],
    }
    nodes[parent].children.push(id)
    parent = id
  }
  return { root: ROOT, nodes, seq: 0 }
}

/**
 * play makes a move from a node. A move that is already a child is
 * reused (the same move twice is one branch). Returns the tree unchanged
 * and a null id for an illegal move.
 */
export function play(tree: Tree, at: string, uci: string): { tree: Tree; id: string | null } {
  const from = tree.nodes[at]
  if (!from) return { tree, id: null }
  const existing = from.children.find((c) => tree.nodes[c].uci === uci)
  if (existing) return { tree, id: existing }
  let move
  const chess = new Chess(from.fen)
  try {
    move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  } catch {
    return { tree, id: null }
  }
  const seq = tree.seq + 1
  const id = `v${seq}`
  const node: Node = {
    id,
    parent: at,
    ply: from.ply + 1,
    san: move.san,
    uci: move.from + move.to + (move.promotion ?? ''),
    fen: chess.fen(),
    origin: false,
    children: [],
  }
  return {
    tree: { root: tree.root, seq, nodes: { ...tree.nodes, [at]: { ...from, children: [...from.children, id] }, [id]: node } },
    id,
  }
}

/** remove deletes a branch from this node down. Origin moves stay. */
export function remove(tree: Tree, id: string): Tree {
  const node = tree.nodes[id]
  if (!node || node.origin || !node.parent) return tree
  const nodes = { ...tree.nodes }
  const drop = (n: string) => {
    for (const c of nodes[n].children) drop(c)
    delete nodes[n]
  }
  drop(id)
  const parent = nodes[node.parent]
  nodes[node.parent] = { ...parent, children: parent.children.filter((c) => c !== id) }
  return { ...tree, nodes }
}

/** path is the nodes from the first move to this one (the root left out). */
export function path(tree: Tree, id: string): Node[] {
  const out: Node[] = []
  for (let n: Node | undefined = tree.nodes[id]; n && n.parent; n = tree.nodes[n.parent]) out.push(n)
  return out.reverse()
}

/** movesTo is the UCI moves from the start to this node. */
export const movesTo = (tree: Tree, id: string) => path(tree, id).map((n) => n.uci)

/** next is the main continuation: the first child. */
export const next = (tree: Tree, id: string): string | null => tree.nodes[id]?.children[0] ?? null

/** lineEnd follows the main continuation to its end. */
export function lineEnd(tree: Tree, id: string): string {
  let cur = id
  for (let n = next(tree, cur); n; n = next(tree, cur)) cur = n
  return cur
}

/** onOrigin says whether a node is still on the game as played. */
export const onOrigin = (tree: Tree, id: string) => !!tree.nodes[id]?.origin

/** moveNumber is "12." for White's move and "12…" for Black's. */
export const moveNumber = (ply: number, black: boolean) => (black ? `${Math.ceil(ply / 2)}…` : `${Math.ceil(ply / 2)}.`)

/**
 * movetext writes the tree as PGN movetext with variations in brackets
 * (PGN standard §8.2.5) and, where known, a lichess-style [%eval]
 * comment. A variation's first move always carries its number.
 */
export function movetext(tree: Tree, evals: (id: string) => Score | undefined = () => undefined): string[] {
  const tokens: string[] = []
  const evalComment = (id: string) => {
    const s = evals(id)
    if (!s) return
    const v = 'mate' in s ? `#${s.mate}` : (s.cp / 100).toFixed(2)
    tokens.push(`{ [%eval ${v}] }`)
  }
  const move = (n: Node, numbered: boolean) => {
    const white = n.ply % 2 === 1
    if (white) tokens.push(`${(n.ply + 1) / 2}.`)
    else if (numbered) tokens.push(`${n.ply / 2}...`)
    tokens.push(n.san)
    evalComment(n.id)
  }
  const walk = (from: string, numbered: boolean) => {
    let at = from
    let force = numbered
    while (tree.nodes[at].children.length) {
      const [main, ...alts] = tree.nodes[at].children.map((c) => tree.nodes[c])
      move(main, force)
      for (const alt of alts) {
        tokens.push('(')
        move(alt, true)
        walk(alt.id, false)
        tokens.push(')')
      }
      force = alts.length > 0
      at = main.id
    }
  }
  walk(tree.root, false)
  return tokens
}
