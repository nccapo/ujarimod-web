import { useEffect, useRef, useState } from 'react'
import { EngineController, type EngineState, type Limits, type WorkerLike } from '../engine/controller'
import { fromLines, terminal, type PositionEval } from './classify'

// The engine pass of game review: Stockfish in this browser (the same
// vendored build as analysis) evaluates every position of the game once,
// from the start to the end, with two lines (the second tells a great move
// from a best one). It is a bounded job the player asked for by opening
// the review, so it goes on in a hidden tab; leaving the page frees the
// worker. Results are kept for the page's life (never stored), so going
// back to the game and into the review again does not start over.

export const ENGINE_DIR = '/engine/stockfish-19.0.2'
export const ENGINE_URL = `${ENGINE_DIR}/stockfish-19-lite-single.js`
export const ENGINE_NAME = 'Stockfish 19 lite'

/** Per position: depth 16 is reached in about 0.3 s on a laptop; slower machines stop at the time cap. */
export const REVIEW_LIMITS: Limits = { depth: 16, movetime: 400 }

const supported = () => typeof WebAssembly === 'object' && typeof Worker === 'function'

const cache = new Map<string, (PositionEval | null)[]>()
const CACHE_MAX = 8

function remember(key: string, evals: (PositionEval | null)[]) {
  cache.delete(key)
  cache.set(key, evals)
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string)
}

export type EvalsState = 'unsupported' | 'loading' | 'running' | 'done' | 'error'

export type Evals = {
  evals: (PositionEval | null)[]
  /** Positions evaluated so far, in order from the start. */
  done: number
  total: number
  state: EvalsState
  retry: () => void
}

/**
 * useEvals evaluates the positions after each move list prefix. moves are
 * UCI from the standard start; fens[i] is the position after i moves.
 */
export function useEvals(moves: string[], fens: string[], create: () => WorkerLike = () => new Worker(ENGINE_URL) as unknown as WorkerLike): Evals {
  const key = moves.join(' ')
  const total = fens.length
  const [evals, setEvals] = useState<(PositionEval | null)[]>(() => cache.get(key) ?? [])
  const [engine, setEngine] = useState<EngineState>('idle')
  const [attempt, setAttempt] = useState(0)
  const createRef = useRef(create)

  const done = countDone(evals, total)
  const complete = done >= total

  useEffect(() => {
    // The positions the game ended in need no engine.
    const start = (cache.get(key) ?? []).slice()
    for (let i = 0; i < total; i++) if (!start[i]) start[i] = terminal(fens[i]) ?? start[i] ?? null
    setEvals(start)
    remember(key, start)
    if (countDone(start, total) >= total || !supported()) return

    const list = start
    let current = -1
    const next = () => {
      const i = list.findIndex((e, n) => n < total && !e)
      return i < 0 ? total : i
    }
    const ask = (c: EngineController) => {
      current = next()
      if (current >= total) return
      const turn = fens[current].split(' ')[1] === 'b' ? 'b' : 'w'
      c.analyse({ key: `rv:${current}`, moves: moves.slice(0, current), turn, multipv: 2, limits: REVIEW_LIMITS })
    }
    const c: EngineController = new EngineController({
      create: createRef.current,
      hashMb: 32,
      onState: (s) => {
        if (ctl !== c) return
        setEngine(s)
        if (s === 'ready' && current < 0) ask(c)
      },
      onUpdate: (u) => {
        if (ctl !== c || u.key !== `rv:${current}`) return
        if (u.status === 'running') return
        if (u.status === 'done') {
          // A position the engine cannot score (none should reach here) counts as level.
          list[current] = fromLines(u.lines, u.depth) ?? { white: 0.5, pv: [] }
          setEvals(list.slice())
        }
        // A lost search (the worker was replaced) is asked again.
        ask(c)
      },
    })
    let ctl: EngineController | null = c
    void c.start()
    return () => {
      ctl = null
      c.dispose()
    }
    // fens follow moves.
  }, [key, total, attempt]) // eslint-disable-line react-hooks/exhaustive-deps

  let state: EvalsState
  if (complete) state = 'done'
  else if (!supported()) state = 'unsupported'
  else if (engine === 'error') state = 'error'
  else if (engine === 'searching' || engine === 'stopping' || engine === 'ready') state = 'running'
  else state = 'loading'

  return { evals, done, total, state, retry: () => setAttempt((a) => a + 1) }
}

/** countDone is how many positions from the start are evaluated without a gap. */
export function countDone(evals: (PositionEval | null | undefined)[], total: number): number {
  let n = 0
  while (n < total && evals[n]) n++
  return n
}
