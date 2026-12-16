import { Chess } from 'chess.js'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Api } from '@lichess-org/chessground/api'
import type { Config } from '@lichess-org/chessground/config'
import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Color as CgColor, Key } from '@lichess-org/chessground/types'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { fromGame, lineEnd, movesTo, movetext, play, remove, ROOT, type Node, type Tree } from '../lib/analysis/tree'
import { castleTarget, checkOf, destsOf, isPromotion, turnOf, type PromotionRole } from '../lib/cg'
import { EngineController, type EngineState, type Limits, type Update, type WorkerLike } from '../lib/engine/controller'
import { formatScore, pvSan, whiteShare, type Score } from '../lib/engine/uci'
import { Ground } from '../lib/Ground'
import { pgnFileName, pgnHeaders, pgnResult, wrap, type GameRecord } from '../lib/pgn'
import { isDeletedId, useHandles } from '../lib/players'
import { DELETED_LABEL } from '../lib/deleted'
import { PromotionPicker } from '../lib/PromotionPicker'
import { backTarget, type GameState } from '../lib/postgame'
import { useGameRecord } from '../lib/record'
import { useGateway, useSession } from '../lib/session'
import { IconDownload, IconFirst, IconFlip, IconHistory, IconLast, IconNext, IconPrev, IconResume, IconReview, IconStop, IconTrash } from '../shell/icons'
import { Panel, Stage } from '../shell/Stage'
import './analysis.css'

// Analysis of a finished game (Bible: browser-analysis.md, ADR-005;
// OPEN-A01–A04 as decided on 2026-12-13).
//
// The page copies the game's moves into a research tree and from then on
// never talks to Game again: it has no way to send a move, a result or an
// evaluation anywhere. Stockfish runs here, in a Web Worker, only after
// the person switches it on; the lite single-threaded build needs no
// cross-origin isolation. Variations live only as long as the page; the
// PGN export is the way to keep them. No accuracy or blunder labels: only
// the engine's score, lines and depth.

const ENGINE_DIR = '/engine/stockfish-19.0.2'
const ENGINE_URL = `${ENGINE_DIR}/stockfish-19-lite-single.js`
const ENGINE_NAME = 'Stockfish 19 lite'
const MULTIPV = 3

type Mode = 'quick' | 'deep'
const modes: Record<Mode, { label: string; limits: Limits }> = {
  quick: { label: 'სწრაფი', limits: { depth: 18, movetime: 3_000 } },
  deep: { label: 'ღრმა', limits: { depth: 30, movetime: 20_000 } },
}

const supported = () => typeof WebAssembly === 'object' && typeof Worker === 'function'

/** ending is why no move can be played here (the engine is not asked), or null. */
function ending(fen: string): { text: string; label: string; share: number } | null {
  let c: Chess
  try {
    c = new Chess(fen)
  } catch {
    return null
  }
  if (c.isCheckmate()) return c.turn() === 'w' ? { text: 'მატი', label: '0-1', share: 0 } : { text: 'მატი', label: '1-0', share: 1 }
  if (c.isStalemate()) return { text: 'პატი', label: '½-½', share: 0.5 }
  if (c.isInsufficientMaterial()) return { text: 'ფრე — არასაკმარისი მასალა', label: '½-½', share: 0.5 }
  return null
}

/** Analysis is the /game/:id/analysis page. */
export function Analysis() {
  const { id = '' } = useParams()
  return <GameAnalysis id={id} />
}

/**
 * useGameBack is the ← of /game/:id/analysis and /game/:id/review: back
 * through history when the game page opened them, else to the game (its
 * players) or its public record (anyone else). See backTarget.
 */
export function useGameBack(id: string, rec: GameRecord | null): () => void {
  const nav = useNavigate()
  const { state } = useLocation()
  const { me } = useSession()
  const white = rec?.white_player_id ?? ''
  const black = rec?.black_player_id ?? ''
  return useCallback(() => {
    const to = backTarget(id, state, me?.account_id, [white, black])
    if (to === -1) nav(-1)
    else nav(to, { state: { resultClosed: true } satisfies GameState })
  }, [id, state, me?.account_id, white, black, nav])
}

/** GameAnalysis loads a finished game and opens it on the analysis board; ← goes back to the game. */
export function GameAnalysis({ id }: { id: string }) {
  const gw = useGateway()
  const { rec, error } = useGameRecord(gw, id)
  const back = useGameBack(id, rec)
  if (error) return <p className="error">{error}</p>
  if (!rec) return <p className="muted sh-loading">იტვირთება…</p>
  return <AnalysisBoard rec={rec} onBack={back} links />
}

/** Local names a game that is not on the platform (a bot game): its players' names and PGN event, and no platform link. */
export type LocalGame = { white: string; black: string; event: string; botImage?: string }

/**
 * AnalysisBoard is the research workspace for one finished game. Opening
 * it is the player's request for the engine (browser-analysis §6), so
 * Stockfish starts at once.
 */
export function AnalysisBoard({ rec, onBack, local, at, links }: { rec: GameRecord; onBack?: () => void; local?: LocalGame; at?: number; links?: boolean }) {
  const id = rec.game_id
  const gw = useGateway()
  const { me } = useSession()
  const handles = useHandles(gw, local ? [] : [rec.white_player_id, rec.black_player_id])

  const [tree, setTree] = useState<Tree | null>(null)
  const [cur, setCur] = useState(ROOT)
  const [flipped, setFlipped] = useState(false)
  const [promoting, setPromoting] = useState<{ from: string; to: string } | null>(null)

  const [engineOn, setEngineOn] = useState(false)
  const [state, setState] = useState<EngineState>('idle')
  const [mode, setMode] = useState<Mode>('quick')
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(() => !document.hidden)
  const [results, setResults] = useState<Map<string, Update>>(() => new Map())
  const ctl = useRef<EngineController | null>(null)
  const apiRef = useRef<Api | null>(null)
  const treeRef = useRef(tree)
  treeRef.current = tree

  // The copy: once per loaded game, opened at the last move (or at the
  // move the review was showing).
  useEffect(() => {
    const t = fromGame(rec.moves ?? [])
    setTree(t)
    setCur(at !== undefined && t.nodes[at === 0 ? ROOT : `g${at}`] ? (at === 0 ? ROOT : `g${at}`) : lineEnd(t, ROOT))
    setResults(new Map())
  }, [rec]) // eslint-disable-line react-hooks/exhaustive-deps -- at matters only when the board opens

  // The engine starts with the board and stops with it: leaving frees the
  // worker (§5). One controller per mount, so React's dev double-mount
  // leaves no worker behind.
  useEffect(() => {
    if (!supported()) return
    const c: EngineController = new EngineController({
      create: () => new Worker(ENGINE_URL) as unknown as WorkerLike,
      onState: (s) => ctl.current === c && setState(s),
      onUpdate: (u) => ctl.current === c && setResults((m) => new Map(m).set(u.key, u)),
      hashMb: 16,
    })
    ctl.current = c
    setEngineOn(true)
    void c.start()
    return () => {
      ctl.current = null
      c.dispose()
      setEngineOn(false)
    }
  }, [])

  // A hidden tab stops searching; it picks up again when seen (§6).
  useEffect(() => {
    const seen = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [])

  const node: Node | undefined = tree?.nodes[cur]
  const fen = node?.fen ?? ''
  const over = useMemo(() => (fen ? ending(fen) : null), [fen])
  const key = `${cur}|${mode}`
  const result = results.get(key)
  const done = result?.status === 'done'

  // One search: the selected position in the selected mode. Results are
  // kept per node and mode, so going back to an analysed move does not
  // search again; a stopped search is shown as stopped, never as done.
  useEffect(() => {
    const c = ctl.current
    const t = treeRef.current
    if (!c || !engineOn || !t || !t.nodes[cur]) return
    if (!visible || paused || over || done) return c.stop()
    c.analyse({ key, moves: movesTo(t, cur), turn: turnOf(t.nodes[cur].fen) === 'white' ? 'w' : 'b', multipv: MULTIPV, limits: modes[mode].limits })
  }, [key, cur, mode, engineOn, visible, paused, over, done])

  const retry = () => {
    setPaused(false)
    void ctl.current?.start()
  }

  // Moves on the board make or reuse a branch; the game's moves stay.
  const playUci = (uci: string) => {
    if (!tree) return
    const r = play(tree, cur, uci)
    if (!r.id) return void apiRef.current?.set(config)
    setTree(r.tree)
    setCur(r.id)
  }
  const onBoardMove = (from: string, to: string) => {
    if (!fen) return
    const target = castleTarget(fen, from, to)
    if (isPromotion(fen, from, target)) return void setPromoting({ from, to: target })
    playUci(from + target)
  }
  const moveRef = useRef(onBoardMove)
  moveRef.current = onBoardMove

  const go = (to: string | null | undefined) => {
    if (!to || !tree?.nodes[to]) return
    setPromoting(null)
    setCur(to)
  }
  const goRef = useRef({ go, tree, cur })
  goRef.current = { go, tree, cur }
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const { go, tree, cur } = goRef.current
      if (!tree) return
      const n = tree.nodes[cur]
      if (e.key === 'ArrowLeft') go(n?.parent)
      else if (e.key === 'ArrowRight') go(n?.children[0])
      else if (e.key === 'Home') go(ROOT)
      else if (e.key === 'End') go(lineEnd(tree, cur))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [])

  // Keep the selected move in view in the move list.
  useEffect(() => {
    document.querySelector('.an-tree .an-mv.is-on')?.scrollIntoView({ block: 'nearest' })
  }, [cur])

  const mine: CgColor = me?.account_id === rec?.black_player_id ? 'black' : 'white'
  const orientation: CgColor = flipped ? (mine === 'white' ? 'black' : 'white') : mine
  const turn = fen ? turnOf(fen) : 'white'
  const dests = useMemo(() => (fen && !over ? destsOf(fen) : new Map()), [fen, over])
  const best = engineOn && !over ? result?.lines[0]?.pv[0] : undefined
  const last = node?.uci ? ([node.uci.slice(0, 2), node.uci.slice(2, 4)] as Key[]) : undefined

  const config = useMemo<Config>(
    () => ({
      fen,
      orientation,
      turnColor: turn,
      check: fen ? checkOf(fen) : false,
      lastMove: last,
      coordinates: true,
      ranksPosition: 'left',
      animation: { enabled: true, duration: 200 },
      movable: { free: false, color: over ? undefined : turn, dests, showDests: true, events: { after: (o: Key, d: Key) => moveRef.current(o, d) } },
      premovable: { enabled: false },
      draggable: { enabled: true, showGhost: true },
      drawable: {
        enabled: true,
        visible: true,
        autoShapes: best ? ([{ orig: best.slice(0, 2) as Key, dest: best.slice(2, 4) as Key, brush: 'paleBlue' }] satisfies DrawShape[]) : [],
      },
    }),
    // last follows node.uci.
    [fen, orientation, turn, over, dests, best, node?.uci],
  )

  if (!tree || !node) return <p className="muted sh-loading">იტვირთება…</p>

  const nameOf = (id: string, fallback: string) => (isDeletedId(id) ? DELETED_LABEL : handles.get(id) ?? fallback)
  const white = local?.white ?? nameOf(rec.white_player_id, 'თეთრი')
  const black = local?.black ?? nameOf(rec.black_player_id, 'შავი')
  const seat = (c: CgColor) => {
    const id = c === 'white' ? rec.white_player_id : rec.black_player_id
    const mineSeat = id === me?.account_id
    const name = c === 'white' ? white : black
    // A bot or a deleted player has no profile to link to.
    if (!local && isDeletedId(id)) return { label: name, link: false }
    return local && !mineSeat ? { label: name, link: false, image: local.botImage } : { handle: name, me: mineSeat }
  }
  const top = orientation === 'white' ? 'black' : 'white'

  // The best known score of a node, for the PGN: a finished deep search,
  // else a finished quick one.
  const scoreOf = (nid: string): Score | undefined => {
    for (const m of ['deep', 'quick'] as const) {
      const u = results.get(`${nid}|${m}`)
      if (u?.status === 'done' && u.lines[0]) return u.lines[0].score
    }
    return undefined
  }

  const download = () => {
    const names = { white, black, site: location.origin, ...(local ? { event: local.event, link: false } : {}) }
    const evaluated = Object.keys(tree.nodes).some((n) => scoreOf(n))
    const headers = [...pgnHeaders(rec, names), ...(evaluated ? [`[Annotator "${ENGINE_NAME}, browser analysis"]`] : [])]
    const text = `${headers.join('\n')}\n\n${wrap([...movetext(tree, scoreOf), pgnResult[rec.result ?? ''] ?? '*'])}\n`
    const blob = new Blob([text], { type: 'application/x-chess-pgn' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = pgnFileName(rec, names).replace(/\.pgn$/, '_analysis.pgn')
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const removeHere = () => {
    if (node.origin || !node.parent) return
    const parent = node.parent
    setTree(remove(tree, cur))
    setCur(parent)
  }

  const score = result?.lines[0]?.score
  const scoreLabel = over ? over.label : score ? formatScore(score) : '…'
  const share = over ? over.share : score ? whiteShare(score) : 0.5

  return (
    <Stage
      top={seat(top)}
      bottom={seat(top === 'white' ? 'black' : 'white')}
      board={
        <>
          <Ground config={config} apiRef={apiRef} />
          {promoting && (
            <PromotionPicker
              square={promoting.to}
              color={turn}
              orientation={orientation}
              onPick={(role: PromotionRole) => {
                const p = promoting
                setPromoting(null)
                playUci(p.from + p.to + role)
              }}
              onCancel={() => {
                setPromoting(null)
                apiRef.current?.set(config)
              }}
            />
          )}
        </>
      }
      panel={
        <Panel
          title="ანალიზი"
          onBack={onBack}
          chips={
            <>
              <span className="sh-chip">{pgnResult[rec.result ?? ''] ?? '*'}</span>
              {!node.origin && <span className="sh-chip is-var">ვარიაცია</span>}
            </>
          }
          footer={
            <p className="an-note">
              ანალიზი შენს ბრაუზერში ხდება და პარტიის ჩანაწერს არ ცვლის. ვარიაციები მხოლოდ ამ გვერდზე ინახება — შესანახად ჩამოტვირთე PGN.{' '}
              <a href={`${ENGINE_DIR}/SOURCE.txt`} target="_blank" rel="noreferrer">{ENGINE_NAME} · GPL-3.0</a>
            </p>
          }
        >
          <div className="an">
            <EnginePanel
              state={state}
              mode={mode}
              paused={paused}
              over={over?.text}
              result={result}
              fen={fen}
              scoreLabel={scoreLabel}
              share={share}
              onRetry={retry}
              onMode={setMode}
              onPause={() => setPaused((p) => !p)}
              onPlay={playUci}
            />

            <div className="an-tree" role="list" aria-label="სვლები">
              <MoveTree tree={tree} cur={cur} onPick={go} />
              {!tree.nodes[ROOT].children.length && <p className="an-muted">სვლა არ გაკეთებულა.</p>}
            </div>

            <div className="an-nav">
              <button type="button" className="sh-btn sh-btn-glass" onClick={() => go(ROOT)} aria-label="დასაწყისი" title="დასაწყისი (Home)"><IconFirst size={20} /></button>
              <button type="button" className="sh-btn sh-btn-glass" onClick={() => go(node.parent)} aria-label="წინა სვლა" title="წინა სვლა (←)"><IconPrev size={20} /></button>
              <button type="button" className="sh-btn sh-btn-glass" onClick={() => go(node.children[0])} aria-label="შემდეგი სვლა" title="შემდეგი სვლა (→)"><IconNext size={20} /></button>
              <button type="button" className="sh-btn sh-btn-glass" onClick={() => go(lineEnd(tree, cur))} aria-label="ბოლო" title="ბოლო (End)"><IconLast size={20} /></button>
              <button type="button" className="sh-btn sh-btn-glass" onClick={() => setFlipped((f) => !f)} aria-label="დაფის შემობრუნება" title="დაფის შემობრუნება"><IconFlip size={20} /></button>
            </div>

            <div className="an-actions">
              {!node.origin && (
                <button type="button" className="sh-btn sh-btn-glass" onClick={removeHere}><IconTrash size={18} /> აქედან წაშლა</button>
              )}
              <button type="button" className="sh-btn sh-btn-glass" onClick={download}><IconDownload size={18} /> PGN ვარიაციებით</button>
              {links && !local && <Link className="sh-btn sh-btn-glass" to={`/game/${id}/review`}><IconReview size={18} /> მიმოხილვა</Link>}
              {links && !local && <Link className="sh-btn sh-btn-glass" to={`/game/${id}/moves`}><IconHistory size={18} /> პარტია</Link>}
            </div>
          </div>
        </Panel>
      }
    />
  )
}

function EnginePanel({
  state,
  mode,
  paused,
  over,
  result,
  fen,
  scoreLabel,
  share,
  onRetry,
  onMode,
  onPause,
  onPlay,
}: {
  state: EngineState
  mode: Mode
  paused: boolean
  over?: string
  result?: Update
  fen: string
  scoreLabel: string
  share: number
  onRetry: () => void
  onMode: (m: Mode) => void
  onPause: () => void
  onPlay: (uci: string) => void
}) {
  if (!supported()) {
    return <p className="an-box an-muted">ამ ბრაუზერში ძრავი ვერ ეშვება. დაფა და ვარიაციები მაინც მუშაობს.</p>
  }
  let status: ReactNode
  if (state === 'error') status = 'ძრავი ვერ ჩაიტვირთა.'
  else if (state === 'loading' || state === 'idle') status = 'ძრავი იტვირთება…'
  else if (over) status = over
  else if (paused) status = 'შეჩერებულია'
  else if (!result) status = 'ითვლის…'
  else if (result.status === 'done') status = `სიღრმე ${result.depth} · დასრულდა`
  else if (result.status === 'stopped') status = `სიღრმე ${result.depth} · შეწყდა`
  else status = `სიღრმე ${result.depth}`

  const lines = over ? [] : (result?.lines ?? [])

  return (
    <div className="an-box">
      <div className="an-head">
        <div className="an-eval">
          <b className="an-score">{scoreLabel}</b>
          <span className="an-status" role="status" aria-live="polite">{status}</span>
        </div>
        {state === 'error' ? (
          <button type="button" className="sh-btn sh-btn-glass an-small" onClick={onRetry}>თავიდან ცდა</button>
        ) : (
          <button type="button" className="sh-btn sh-btn-glass an-small" onClick={onPause} disabled={!!over} aria-pressed={paused}>
            {paused ? <><IconResume size={16} /> გაგრძელება</> : <><IconStop size={16} /> შეჩერება</>}
          </button>
        )}
      </div>
      <div className="an-bar" role="img" aria-label={`შეფასება ${scoreLabel}`}>
        <span style={{ width: `${(share * 100).toFixed(1)}%` }} />
      </div>
      <div className="an-modes" role="group" aria-label="ანალიზის რეჟიმი">
        {(Object.keys(modes) as Mode[]).map((m) => (
          <button key={m} type="button" className={`an-mode${m === mode ? ' is-on' : ''}`} aria-pressed={m === mode} onClick={() => onMode(m)}>
            {modes[m].label}
          </button>
        ))}
      </div>
      {lines.length > 0 && (
        <ol className="an-lines">
          {lines.map((l) => {
            const moves = pvSan(fen, l.pv, 10)
            if (!moves.length) return null
            return (
              <li key={l.multipv}>
                <button type="button" className="an-line" onClick={() => onPlay(moves[0].uci)} title="პირველი სვლის ცდა">
                  <b>{formatScore(l.score)}</b>
                  <span>{sanLine(fen, moves.map((m) => m.san))}</span>
                </button>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

/** sanLine numbers a line of SAN moves from the position it starts in. */
function sanLine(fen: string, sans: string[]): string {
  const parts = fen.split(' ')
  let n = Number(parts[5]) || 1
  let white = parts[1] !== 'b'
  const out: string[] = []
  sans.forEach((s, i) => {
    if (white) out.push(`${n}.`)
    else if (i === 0) out.push(`${n}…`)
    out.push(s)
    if (!white) n++
    white = !white
  })
  return out.join(' ')
}

/** MoveTree is the game's moves with the person's branches in brackets. */
function MoveTree({ tree, cur, onPick }: { tree: Tree; cur: string; onPick: (id: string) => void }) {
  const button = (n: Node, numbered: boolean) => {
    const white = n.ply % 2 === 1
    const num = white ? `${(n.ply + 1) / 2}. ` : numbered ? `${n.ply / 2}… ` : ''
    return (
      <button
        key={n.id}
        type="button"
        role="listitem"
        className={`an-mv${n.id === cur ? ' is-on' : ''}${n.origin ? '' : ' is-var'}`}
        aria-current={n.id === cur ? 'true' : undefined}
        onClick={() => onPick(n.id)}
      >
        {num && <span className="an-num">{num}</span>}
        {n.san}
      </button>
    )
  }
  const walk = (from: string, numbered: boolean, sink: ReactNode[]) => {
    let at = from
    let force = numbered
    while (tree.nodes[at].children.length) {
      const [main, ...alts] = tree.nodes[at].children.map((c) => tree.nodes[c])
      sink.push(button(main, force))
      for (const alt of alts) {
        const inner: ReactNode[] = [button(alt, true)]
        walk(alt.id, false, inner)
        sink.push(<span key={`b-${alt.id}`} className="an-branch">{inner}</span>)
      }
      force = alts.length > 0
      at = main.id
    }
  }
  const out: ReactNode[] = []
  walk(tree.root, false, out)
  return <>{out}</>
}
