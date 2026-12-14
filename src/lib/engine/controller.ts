import { isUciMove, parseBestmove, parseInfo, type Line } from './uci'

// EngineController drives one Stockfish worker (browser-analysis §5).
//
// States: idle → loading → ready → searching → stopping → ready, plus
// error and disposed. One search runs at a time. A new request does not
// start until the running search has answered `stop` with `bestmove`, so
// every info line belongs to the search the controller started last;
// UCI lines carry no request id of their own. If the engine does not
// answer a stop in time, the worker is thrown away and a new one is
// loaded: that loses only the running computation. Each worker has a
// generation, and output from an older generation is dropped.
//
// Commands are built here from checked moves only. Nothing a person types,
// and no PGN text, is ever passed to the engine (§4).

export type EngineState = 'idle' | 'loading' | 'ready' | 'searching' | 'stopping' | 'error' | 'disposed'

/** WorkerLike is what the controller needs of a Worker (a fake in tests). */
export type WorkerLike = {
  postMessage(message: string): void
  terminate(): void
  onmessage: ((e: { data: unknown }) => void) | null
  onerror: ((e: unknown) => void) | null
}

export type Limits = { depth: number; movetime: number }

export type SearchRequest = {
  /** Who asked: the caller's node and settings. Updates carry it back. */
  key: string
  /** Moves from the standard start position, as UCI, so the engine knows the history (repetitions). */
  moves: string[]
  turn: 'w' | 'b'
  multipv: number
  limits: Limits
  /** Stockfish's Skill Level, 0 (weakest) to 20 (full strength, the default). The bot plays with it; analysis never sets it. */
  skill?: number
}

export type SearchStatus = 'running' | 'done' | 'stopped'

export type Update = {
  key: string
  status: SearchStatus
  depth: number
  nodes?: number
  nps?: number
  /** Best line first. */
  lines: Line[]
  /** The move the engine chose, once the search has ended (not on 'running'). */
  bestmove?: string
}

export type Options = {
  create: () => WorkerLike
  onState: (s: EngineState) => void
  onUpdate: (u: Update) => void
  hashMb?: number
  /** Time to load and answer uci/isready. */
  loadMs?: number
  /** Time to answer stop with bestmove before the worker is replaced. */
  stopMs?: number
  /** At most one running update per this many milliseconds. */
  throttleMs?: number
}

type Current = { req: SearchRequest; lines: Line[]; depth: number; nodes?: number; nps?: number; bestmove?: string }

const MAX_MULTIPV = 5
const FULL_SKILL = 20

export class EngineController {
  private o: Required<Options>
  private worker: WorkerLike | null = null
  private gen = 0
  private state: EngineState = 'idle'
  private current: Current | null = null
  private pending: SearchRequest | null = null
  private multipv = 1
  private skill = FULL_SKILL
  private waiting: { token: string; resolve: () => void } | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private flushTimer: ReturnType<typeof setTimeout> | null = null
  private lastFlush = 0

  constructor(options: Options) {
    this.o = { hashMb: 16, loadMs: 20_000, stopMs: 3_000, throttleMs: 120, ...options }
  }

  get status(): EngineState {
    return this.state
  }

  /** start loads the engine. Only on the person's request (§6). */
  async start(): Promise<void> {
    if (this.state === 'disposed') return
    if (this.state !== 'idle' && this.state !== 'error') return
    await this.boot()
  }

  /** analyse searches a position; it replaces any search running or waiting. */
  analyse(req: SearchRequest): void {
    if (this.state === 'disposed') return
    if (!req.moves.every(isUciMove)) throw new Error('engine: a move is not UCI')
    this.pending = req
    this.pump()
  }

  /** stop ends the running search and forgets any waiting one. */
  stop(): void {
    this.pending = null
    if (this.state === 'searching') this.sendStop()
  }

  /** dispose stops the worker for good: leaving the page. */
  dispose(): void {
    this.kill()
    this.pending = null
    this.current = null
    this.set('disposed')
  }

  private set(s: EngineState) {
    if (this.state === s) return
    this.state = s
    this.o.onState(s)
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private kill() {
    this.clearTimer()
    if (this.flushTimer) clearTimeout(this.flushTimer)
    this.flushTimer = null
    this.waiting = null
    this.gen++
    if (this.worker) {
      this.worker.onmessage = null
      this.worker.onerror = null
      this.worker.terminate()
    }
    this.worker = null
  }

  private async boot(): Promise<void> {
    this.kill()
    this.set('loading')
    const gen = this.gen
    let w: WorkerLike
    try {
      w = this.o.create()
    } catch {
      this.set('error')
      return
    }
    this.worker = w
    w.onmessage = (e) => {
      if (gen !== this.gen || typeof e.data !== 'string') return
      for (const line of e.data.split('\n')) this.line(line.trim())
    }
    w.onerror = () => {
      if (gen !== this.gen) return
      this.fail()
    }
    try {
      await this.expect('uci', 'uciok', this.o.loadMs)
      if (gen !== this.gen) return
      this.post(`setoption name Hash value ${this.o.hashMb}`)
      this.multipv = 1
      this.skill = FULL_SKILL
      await this.expect('isready', 'readyok', this.o.loadMs)
      if (gen !== this.gen) return
    } catch {
      if (gen === this.gen) this.fail()
      return
    }
    this.set('ready')
    this.pump()
  }

  private fail() {
    this.kill()
    const lost = this.current
    this.current = null
    if (lost) this.emit(lost, 'stopped')
    this.set('error')
  }

  private post(cmd: string) {
    this.worker?.postMessage(cmd)
  }

  private expect(cmd: string, token: string, ms: number): Promise<void> {
    return new Promise((resolve, reject) => {
      this.clearTimer()
      this.timer = setTimeout(() => {
        this.waiting = null
        reject(new Error(`engine: no ${token}`))
      }, ms)
      this.waiting = {
        token,
        resolve: () => {
          this.clearTimer()
          resolve()
        },
      }
      this.post(cmd)
    })
  }

  private pump() {
    if (this.state !== 'ready' && this.state !== 'searching') return
    if (!this.pending) return
    if (this.state === 'searching') return this.sendStop()
    const req = this.pending
    this.pending = null
    const multipv = Math.max(1, Math.min(MAX_MULTIPV, Math.floor(req.multipv)))
    if (multipv !== this.multipv) {
      this.post(`setoption name MultiPV value ${multipv}`)
      this.multipv = multipv
    }
    const skill = Math.max(0, Math.min(FULL_SKILL, Math.floor(req.skill ?? FULL_SKILL)))
    if (skill !== this.skill) {
      this.post(`setoption name Skill Level value ${skill}`)
      this.skill = skill
    }
    const depth = Math.max(1, Math.min(99, Math.floor(req.limits.depth)))
    const movetime = Math.max(100, Math.floor(req.limits.movetime))
    this.current = { req, lines: [], depth: 0 }
    this.lastFlush = 0
    this.set('searching')
    this.post(`position startpos${req.moves.length ? ` moves ${req.moves.join(' ')}` : ''}`)
    this.post(`go depth ${depth} movetime ${movetime}`)
  }

  private sendStop() {
    this.set('stopping')
    this.post('stop')
    this.clearTimer()
    this.timer = setTimeout(() => {
      // The engine did not answer: replace it. Only this search is lost.
      const lost = this.current
      this.current = null
      if (lost) this.emit(lost, 'stopped')
      void this.boot()
    }, this.o.stopMs)
  }

  private line(line: string) {
    if (!line) return
    if (this.waiting && line === this.waiting.token) {
      const w = this.waiting
      this.waiting = null
      w.resolve()
      return
    }
    const cur = this.current
    if (line.startsWith('info ')) {
      if (!cur) return
      const info = parseInfo(line, cur.req.turn)
      if (!info || info.multipv > this.multipv) return
      // The best line sets the depth shown; the other lines keep their
      // last value until the engine reaches them at the new depth.
      if (info.multipv === 1) cur.depth = info.depth
      cur.lines[info.multipv - 1] = { multipv: info.multipv, depth: info.depth, score: info.score, pv: info.pv }
      if (info.nodes !== undefined) cur.nodes = info.nodes
      if (info.nps !== undefined) cur.nps = info.nps
      this.flushSoon(cur)
      return
    }
    const bestmove = parseBestmove(line)
    if (bestmove !== null) {
      if (!cur) return
      if (isUciMove(bestmove)) cur.bestmove = bestmove
      const wasStopping = this.state === 'stopping'
      this.clearTimer()
      this.current = null
      this.emit(cur, wasStopping ? 'stopped' : 'done')
      this.set('ready')
      this.pump()
    }
  }

  private flushSoon(cur: Current) {
    const now = Date.now()
    const wait = this.lastFlush + this.o.throttleMs - now
    if (wait <= 0) {
      this.lastFlush = now
      this.emit(cur, 'running')
      return
    }
    if (this.flushTimer) return
    const gen = this.gen
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null
      if (gen !== this.gen || this.current !== cur) return
      this.lastFlush = Date.now()
      this.emit(cur, 'running')
    }, wait)
  }

  private emit(cur: Current, status: SearchStatus) {
    if (status !== 'running' && this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    this.o.onUpdate({
      key: cur.req.key,
      status,
      depth: cur.depth,
      nodes: cur.nodes,
      nps: cur.nps,
      lines: cur.lines.filter(Boolean).slice(),
      ...(status !== 'running' && cur.bestmove ? { bestmove: cur.bestmove } : {}),
    })
  }
}
