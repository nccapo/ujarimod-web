import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EngineController, type EngineState, type SearchRequest, type Update, type WorkerLike } from './controller'

// A fake engine: it records commands and answers the handshake; tests
// speak for it with say().
class FakeWorker implements WorkerLike {
  sent: string[] = []
  terminated = false
  onmessage: ((e: { data: unknown }) => void) | null = null
  onerror: ((e: unknown) => void) | null = null
  constructor(private answer = true) {}
  postMessage(m: string) {
    this.sent.push(m)
    if (!this.answer) return
    if (m === 'uci') queueMicrotask(() => this.say('id name Stockfish 19\nuciok'))
    if (m === 'isready') queueMicrotask(() => this.say('readyok'))
  }
  terminate() {
    this.terminated = true
  }
  say(text: string) {
    this.onmessage?.({ data: text })
  }
  go() {
    return this.sent.filter((s) => s.startsWith('go '))
  }
}

const req = (key: string, moves: string[] = []): SearchRequest => ({
  key,
  moves,
  turn: moves.length % 2 ? 'b' : 'w',
  multipv: 2,
  limits: { depth: 18, movetime: 3000 },
})

function setup(answer = true) {
  const workers: FakeWorker[] = []
  const states: EngineState[] = []
  const updates: Update[] = []
  const c = new EngineController({
    create: () => {
      const w = new FakeWorker(answer)
      workers.push(w)
      return w
    },
    onState: (s) => states.push(s),
    onUpdate: (u) => updates.push(u),
    throttleMs: 0,
    stopMs: 1000,
    loadMs: 5000,
  })
  return { c, workers, states, updates, w: () => workers[workers.length - 1] }
}

const flush = () => vi.advanceTimersByTimeAsync(0)

describe('EngineController', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('does nothing until started, then handshakes and becomes ready', async () => {
    const { c, workers, states } = setup()
    c.analyse(req('a'))
    expect(workers).toHaveLength(0)
    await c.start()
    expect(workers[0].sent.slice(0, 3)).toEqual(['uci', 'setoption name Hash value 16', 'isready'])
    expect(states).toContain('ready')
  })

  it('searches the queued position with built commands only', async () => {
    const { c, w, states } = setup()
    c.analyse(req('a', ['e2e4', 'e7e5']))
    await c.start()
    expect(w().sent).toContain('setoption name MultiPV value 2')
    expect(w().sent).toContain('position startpos moves e2e4 e7e5')
    expect(w().go()).toEqual(['go depth 18 movetime 3000'])
    expect(states[states.length - 1]).toBe('searching')
    expect(() => c.analyse(req('b', ['e2e4; quit']))).toThrow()
  })

  it("reports lines in White's view and finishes on bestmove", async () => {
    const { c, w, updates } = setup()
    await c.start()
    c.analyse(req('a', ['e2e4']))
    w().say('info depth 12 multipv 1 score cp 30 nodes 100 nps 1000 pv e7e5 g1f3')
    w().say('info depth 12 multipv 2 score cp 45 pv c7c5')
    w().say('bestmove e7e5')
    const last = updates[updates.length - 1]
    expect(last.status).toBe('done')
    expect(last.key).toBe('a')
    expect(last.depth).toBe(12)
    expect(last.lines.map((l) => l.score)).toEqual([{ cp: -30 }, { cp: -45 }])
    expect(c.status).toBe('ready')
  })

  it('waits for the old search to stop before starting the next, and never mixes their lines', async () => {
    const { c, w, updates } = setup()
    await c.start()
    c.analyse(req('a'))
    c.analyse(req('b', ['d2d4']))
    expect(w().sent[w().sent.length - 1]).toBe('stop')
    expect(w().go()).toHaveLength(1)
    // Lines still arriving belong to a, the search actually running.
    w().say('info depth 5 multipv 1 score cp 20 pv e2e4')
    w().say('bestmove e2e4')
    expect(updates.filter((u) => u.key === 'a').map((u) => u.status)).toEqual(['running', 'stopped'])
    expect(w().go()).toHaveLength(2)
    expect(w().sent).toContain('position startpos moves d2d4')
    w().say('info depth 7 multipv 1 score cp 10 pv d7d5')
    const b = updates.filter((u) => u.key === 'b')
    expect(b[b.length - 1].lines[0].pv).toEqual(['d7d5'])
  })

  it('keeps only the newest of several waiting requests', async () => {
    const { c, w } = setup()
    await c.start()
    c.analyse(req('a'))
    c.analyse(req('b', ['d2d4']))
    c.analyse(req('c', ['c2c4']))
    w().say('bestmove e2e4')
    expect(w().sent).not.toContain('position startpos moves d2d4')
    expect(w().sent).toContain('position startpos moves c2c4')
  })

  it('replaces a worker that does not answer stop, and drops its late output', async () => {
    const { c, workers, updates } = setup()
    await c.start()
    c.analyse(req('a'))
    c.analyse(req('b', ['g1f3']))
    const old = workers[0]
    await vi.advanceTimersByTimeAsync(1000)
    await flush()
    expect(old.terminated).toBe(true)
    expect(workers).toHaveLength(2)
    expect(workers[1].sent).toContain('position startpos moves g1f3')
    const before = updates.length
    old.say('info depth 30 multipv 1 score cp 999 pv e2e4')
    old.say('bestmove e2e4')
    expect(updates.length).toBe(before)
  })

  it('goes to error when the engine does not load, and can be started again', async () => {
    const { c, workers } = setup(false)
    const started = c.start()
    await vi.advanceTimersByTimeAsync(5000)
    await started
    expect(c.status).toBe('error')
    expect(workers[0].terminated).toBe(true)
    void c.start()
    expect(workers).toHaveLength(2)
  })

  it('carries the chosen move on the final update only', async () => {
    const { c, w, updates } = setup()
    await c.start()
    c.analyse(req('a'))
    w().say('info depth 3 multipv 1 score cp 20 pv e2e4')
    // A weakened engine may choose a move that is not its line's first.
    w().say('bestmove d2d4 ponder d7d5')
    expect(updates.filter((u) => u.status === 'running').every((u) => u.bestmove === undefined)).toBe(true)
    expect(updates[updates.length - 1]).toMatchObject({ status: 'done', bestmove: 'd2d4' })
  })

  it('sets Skill Level only when it changes, and restores full strength for a request without one', async () => {
    const { c, w } = setup()
    await c.start()
    const skillCmds = () => w().sent.filter((s) => s.startsWith('setoption name Skill Level'))
    c.analyse({ ...req('a'), skill: 3 })
    w().say('bestmove e2e4')
    c.analyse({ ...req('b'), skill: 3 })
    w().say('bestmove e2e4')
    expect(skillCmds()).toEqual(['setoption name Skill Level value 3'])
    c.analyse({ ...req('c'), skill: 99 })
    w().say('bestmove e2e4')
    c.analyse(req('d'))
    expect(skillCmds()).toEqual(['setoption name Skill Level value 3', 'setoption name Skill Level value 20'])
    // The option goes before the search it applies to.
    const sent = w().sent
    expect(sent.indexOf('setoption name Skill Level value 3')).toBeLessThan(sent.indexOf('go depth 18 movetime 3000'))
  })

  it('stop ends the search; dispose kills the worker', async () => {
    const { c, w, updates } = setup()
    await c.start()
    c.analyse(req('a'))
    c.stop()
    w().say('bestmove e2e4')
    expect(updates[updates.length - 1].status).toBe('stopped')
    expect(c.status).toBe('ready')
    c.dispose()
    expect(w().terminated).toBe(true)
    expect(c.status).toBe('disposed')
    c.analyse(req('b'))
    expect(w().go()).toHaveLength(1)
  })
})
