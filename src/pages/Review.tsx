import { Chess } from 'chess.js'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Api } from '@lichess-org/chessground/api'
import type { Config } from '@lichess-org/chessground/config'
import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Color as CgColor, Key } from '@lichess-org/chessground/types'
import { useParams } from 'react-router-dom'
import javakhaImage from '../assets/bots/javakha.jpg'
import { castleTarget, checkOf, destsOf, isPromotion } from '../lib/cg'
import { Ground } from '../lib/Ground'
import { pgnResult, type GameRecord } from '../lib/pgn'
import { DELETED_LABEL } from '../lib/deleted'
import { isDeletedId, useHandles } from '../lib/players'
import { useGameRecord } from '../lib/record'
import { accepts, classes, errors, notable, phaseClass, replay, review, type Cls, type GameReview, type MoveReview, type Phase, type PositionEval, type Side } from '../lib/review/classify'
import { evalText, intro, lineSwing, resultOf, summary, talk } from '../lib/review/coach'
import { boardBadge, clsColor, clsLabel, clsNag, glyph } from '../lib/review/glyphs'
import { loadBook, noBook, type Book } from '../lib/review/openings'
import { ENGINE_DIR, ENGINE_NAME, useEvals } from '../lib/review/useEvals'
import { useGateway, useSession } from '../lib/session'
import { Avatar } from '../shell/Avatar'
import { IconAnalysis, IconFirst, IconFlip, IconLast, IconNext, IconPrev, IconResume, IconStop } from '../shell/icons'
import { Panel, Stage, type Seat } from '../shell/Stage'
import { AnalysisBoard, useGameBack, type LocalGame } from './Analysis'
import './review.css'

// Game review (/game/:id/review, and in place from a bot game): the
// engine goes through the game in this browser, then
// ჯავახა, the coach, sums it up (accuracy, the moves by class, the
// phases) and talks through it move by move. Every move gets a mark on
// the board and in the list; a mistake can be tried again, and the best
// move shown. Like analysis, nothing here reaches the server: the review
// is worked out here and forgotten with the page (lib/review/*).

const COACH = 'ჯავახა'

/** Review is the /game/:id/review page. */
export function Review() {
  const { id = '' } = useParams()
  return <ReviewGame id={id} />
}

/** ReviewGame loads a finished platform game and reviews it; ← goes back to the game (useGameBack). */
export function ReviewGame({ id }: { id: string }) {
  const gw = useGateway()
  const { rec, error } = useGameRecord(gw, id)
  const back = useGameBack(id, rec)
  if (error) return <p className="error">{error}</p>
  if (!rec) return <p className="muted sh-loading">იტვირთება…</p>
  return <ReviewBoard rec={rec} onBack={back} />
}

type View = 'played' | 'best' | 'retry'
type Tried = { uci: string; san: string; fen: string; ok: boolean }

const phaseLabel: Record<Phase, string> = { opening: 'დებიუტი', middlegame: 'შუათამაში', endgame: 'ენდშპილი' }

const sideName = (s: Side) => (s === 'w' ? 'თეთრები' : 'შავები')

/** moveLabel is a move with its number: 12. Nf3 or 12… Nf6. */
const moveLabel = (ply: number, san: string) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'} ${san}`

/** ReviewBoard reviews one finished game. */
export function ReviewBoard({ rec, onBack, local }: { rec: GameRecord; onBack?: () => void; local?: LocalGame }) {
  const gw = useGateway()
  const { me } = useSession()
  const handles = useHandles(gw, local ? [] : [rec.white_player_id, rec.black_player_id])

  const game = useMemo(() => replay(rec.moves ?? []), [rec])
  const uci = useMemo(() => game.played.map((m) => m.uci), [game])
  const ev = useEvals(uci, game.fens)
  const [book, setBook] = useState<Book | null>(null)
  useEffect(() => {
    let live = true
    loadBook().then(
      (b) => live && setBook(b),
      () => live && setBook(noBook),
    )
    return () => {
      live = false
    }
  }, [])
  const r = useMemo<GameReview | null>(() => (book ? review(game.fens, game.played, ev.evals, book) : null), [book, game, ev.evals])

  const [mode, setMode] = useState<'summary' | 'moves'>('summary')
  const [ply, setPly] = useState(0)
  const [view, setView] = useState<View>('played')
  const [tried, setTried] = useState<Tried | null>(null)
  const [playing, setPlaying] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const [analysing, setAnalysing] = useState(false)
  const apiRef = useRef<Api | null>(null)

  const last = game.played.length
  const ready = ev.state === 'done' && !!r
  const mySide: Side | null = me?.account_id === rec.white_player_id ? 'w' : me?.account_id === rec.black_player_id ? 'b' : null
  const result = resultOf(rec.result)

  const go = (p: number) => {
    setPly(Math.max(0, Math.min(last, p)))
    setView('played')
    setTried(null)
  }
  const goRef = useRef(go)
  goRef.current = go

  // Autoplay steps through the moves and stops at the end.
  useEffect(() => {
    if (!playing) return
    if (ply >= last) return setPlaying(false)
    const t = setTimeout(() => goRef.current(ply + 1), 1400)
    return () => clearTimeout(t)
  }, [playing, ply, last])

  // Arrow keys move through the game once the review has begun.
  const keysRef = useRef({ mode, ply, last })
  keysRef.current = { mode, ply, last }
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const k = keysRef.current
      if (k.mode !== 'moves') return
      if (e.key === 'ArrowLeft') goRef.current(k.ply - 1)
      else if (e.key === 'ArrowRight') goRef.current(k.ply + 1)
      else if (e.key === 'Home') goRef.current(0)
      else if (e.key === 'End') goRef.current(k.last)
      else return
      e.preventDefault()
      setPlaying(false)
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [])

  // Keep the current move in view in the list, scrolling the list only (so
  // the coach above it stays put).
  useEffect(() => {
    if (mode !== 'moves') return
    const on = document.querySelector<HTMLElement>('.rv-moves .is-on')
    const list = on?.closest<HTMLElement>('.rv-moves')
    if (!on || !list) return
    const a = on.getBoundingClientRect()
    const b = list.getBoundingClientRect()
    if (a.top < b.top) list.scrollTop -= b.top - a.top + 6
    else if (a.bottom > b.bottom) list.scrollTop += a.bottom - b.bottom + 6
  }, [ply, mode])

  // A wrong try goes back after a moment, so the player can try again.
  useEffect(() => {
    if (!tried || tried.ok) return
    const t = setTimeout(() => setTried(null), 1100)
    return () => clearTimeout(t)
  }, [tried])

  // The summary shows how the game ended; the review, the move it is on.
  const at = mode === 'summary' ? last : ply
  const move: MoveReview | undefined = r && mode === 'moves' && ply > 0 ? r.moves[ply - 1] : undefined
  const before = ply > 0 ? ev.evals[ply - 1] : undefined
  const after = ev.evals[ply]

  // What the board shows: the game at ply, the best move instead of the
  // one played, or the position before the move for a retry.
  const board = useMemo(() => {
    const shapes: DrawShape[] = []
    if (move && view === 'best' && move.bestUci) {
      const chess = new Chess(move.before)
      chess.move({ from: move.bestUci.slice(0, 2), to: move.bestUci.slice(2, 4), promotion: move.bestUci[4] })
      shapes.push({ orig: move.bestUci.slice(2, 4) as Key, customSvg: { html: boardBadge('best') } })
      return { fen: chess.fen(), last: move.bestUci, shapes, movable: false }
    }
    if (move && view === 'retry') {
      if (tried) {
        shapes.push({ orig: tried.uci.slice(2, 4) as Key, customSvg: { html: boardBadge(tried.ok ? 'best' : 'miss') } })
        return { fen: tried.fen, last: tried.uci, shapes, movable: false }
      }
      const prev = ply > 1 ? game.played[ply - 2].uci : ''
      return { fen: move.before, last: prev, shapes, movable: true }
    }
    const m = r && at > 0 ? r.moves[at - 1] : undefined
    if (m) {
      shapes.push({ orig: m.uci.slice(2, 4) as Key, customSvg: { html: boardBadge(m.cls) } })
      if (mode === 'moves' && m.bestUci && m.cls !== 'book') shapes.push({ orig: m.bestUci.slice(0, 2) as Key, dest: m.bestUci.slice(2, 4) as Key, brush: 'green' })
    }
    return { fen: game.fens[at], last: at > 0 ? game.played[at - 1].uci : '', shapes, movable: false }
  }, [move, view, tried, ply, at, r, mode, game])

  const orientation: CgColor = (mySide === 'b') !== flipped ? 'black' : 'white'
  const turn: CgColor = board.fen.split(' ')[1] === 'b' ? 'black' : 'white'
  const dests = useMemo(() => (board.movable ? destsOf(board.fen) : new Map()), [board])

  const onRetryMove = (from: string, to: string) => {
    if (!move || !before) return
    const target = castleTarget(board.fen, from, to)
    let uciMove = from + target
    if (isPromotion(board.fen, from, target)) uciMove += move.bestUci?.startsWith(uciMove) ? move.bestUci[4] : 'q'
    const chess = new Chess(board.fen)
    let san = ''
    try {
      san = chess.move({ from, to: target, promotion: uciMove[4] }).san
    } catch {
      return void apiRef.current?.set(config)
    }
    setTried({ uci: uciMove, san, fen: chess.fen(), ok: accepts(before, move.side, uciMove) })
  }
  const retryRef = useRef(onRetryMove)
  retryRef.current = onRetryMove

  const config = useMemo<Config>(
    () => ({
      fen: board.fen,
      orientation,
      turnColor: turn,
      check: checkOf(board.fen),
      lastMove: board.last ? ([board.last.slice(0, 2), board.last.slice(2, 4)] as Key[]) : undefined,
      coordinates: true,
      ranksPosition: 'left',
      animation: { enabled: true, duration: 220 },
      viewOnly: false,
      movable: { free: false, color: board.movable ? turn : undefined, dests, showDests: true, events: { after: (o: Key, d: Key) => retryRef.current(o, d) } },
      premovable: { enabled: false },
      draggable: { enabled: board.movable, showGhost: true },
      selectable: { enabled: board.movable },
      drawable: { enabled: true, visible: true, autoShapes: board.shapes },
    }),
    [board, orientation, turn, dests],
  )

  if (analysing) return <AnalysisBoard rec={rec} local={local} at={ply} onBack={() => setAnalysing(false)} />

  // A closed account shows as a deleted player, with no profile link.
  const nameOf = (id: string, fallback: string) => (isDeletedId(id) ? DELETED_LABEL : handles.get(id) ?? fallback)
  const white = local?.white ?? nameOf(rec.white_player_id, 'თეთრი')
  const black = local?.black ?? nameOf(rec.black_player_id, 'შავი')
  const people = {
    w: { name: white, id: rec.white_player_id, deleted: !local && isDeletedId(rec.white_player_id) },
    b: { name: black, id: rec.black_player_id, deleted: !local && isDeletedId(rec.black_player_id) },
  }
  const seat = (c: CgColor): Seat => {
    const p = c === 'white' ? people.w : people.b
    const mine = p.id === me?.account_id
    // A bot has no profile to link to.
    if (p.deleted) return { label: p.name, link: false }
    return local && !mine ? { label: p.name, link: false, image: local.botImage } : { handle: p.name, me: mine }
  }
  const top: CgColor = orientation === 'white' ? 'black' : 'white'
  const avatarOf = (s: Side) => {
    const p = people[s]
    const mine = p.id === me?.account_id
    if (p.deleted) return <Avatar size={56} className="rv-face" />
    return local && !mine ? <Avatar src={local.botImage} size={56} className="rv-face" /> : <Avatar handle={p.name} size={56} me={mine} className="rv-face" />
  }

  const shown = ev.evals[at] ?? (at > 0 ? ev.evals[at - 1] : undefined)
  const scores = ev.evals.slice(0, ev.done).map((e) => evalText(e))
  const evalBar = (
    <EvalBar white={shown?.white ?? 0.5} text={evalText(shown)} flipped={orientation === 'black'} />
  )

  const chips = (
    <>
      <span className="sh-chip">{pgnResult[rec.result ?? ''] ?? '*'}</span>
      {r?.opening && <span className="sh-chip rv-chip-opening" title={r.opening}>{r.opening}</span>}
    </>
  )

  const graph = (
    <EvalGraph
      graph={r?.graph ?? ev.evals.slice(0, ev.done).map((e) => e?.white ?? 0.5)}
      scores={scores}
      total={game.fens.length}
      moves={r?.moves ?? []}
      cur={mode === 'moves' ? ply : -1}
      onPick={(p) => {
        if (!ready) return
        setMode('moves')
        setPlaying(false)
        go(p)
      }}
    />
  )

  const progress = game.fens.length > 1 ? ev.done / game.fens.length : 0

  return (
    <Stage
      top={seat(top)}
      bottom={seat(top === 'white' ? 'black' : 'white')}
      board={
        <>
          <Ground config={config} apiRef={apiRef} />
          {evalBar}
        </>
      }
      panel={
        mode === 'summary' ? (
          <Panel
            key="summary"
            title="მიმოხილვა"
            onBack={onBack}
            chips={chips}
            footer={
              <button
                type="button"
                className="sh-btn sh-btn-primary sh-btn-xl sh-btn-block rv-start"
                disabled={!ready || !last}
                onClick={() => {
                  setMode('moves')
                  go(0)
                }}
              >
                {ready || !last ? 'მიმოხილვის დაწყება' : `ანალიზი… ${Math.round(progress * 100)}%`}
              </button>
            }
          >
            <div className="rv">
              <Coach live>
                {ev.state === 'unsupported' ? (
                  <p>ამ ბრაუზერში ძრავი ვერ ეშვება, ამიტომ პარტიას ვერ გადავხედავ.</p>
                ) : ev.state === 'error' ? (
                  <>
                    <p>ძრავი ვერ ჩაიტვირთა.</p>
                    <button type="button" className="sh-btn sh-btn-glass rv-small" onClick={ev.retry}>თავიდან ცდა</button>
                  </>
                ) : ready && r ? (
                  <p>{summary(r, result, mySide)}</p>
                ) : (
                  <>
                    <p>პარტიას ვაანალიზებ, ერთი წუთით… {ev.done > 1 && last ? <span className="rv-count">{Math.min(ev.done, last)} / {last}</span> : null}</p>
                    <div className="rv-progress" role="progressbar" aria-label="ანალიზი" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                      <span style={{ width: `${(progress * 100).toFixed(1)}%` }} />
                    </div>
                  </>
                )}
              </Coach>
              {graph}
              <SummaryTable review={r} ready={ready} white={white} black={black} avatar={avatarOf} />
              <p className="an-note">
                მიმოხილვა შენს ბრაუზერში მზადდება და არსად ინახება.{' '}
                <a href={`${ENGINE_DIR}/SOURCE.txt`} target="_blank" rel="noreferrer">{ENGINE_NAME} · GPL-3.0</a>
              </p>
            </div>
          </Panel>
        ) : (
          <Panel
            key="moves"
            title="მიმოხილვა"
            onBack={() => {
              setPlaying(false)
              setMode('summary')
              go(0)
            }}
            chips={chips}
            footer={
              <div className="rv-foot">
                {graph}
                <div className="rv-nav">
                  <button type="button" className="sh-btn sh-btn-glass" onClick={() => (setPlaying(false), go(0))} aria-label="დასაწყისი" title="დასაწყისი (Home)"><IconFirst size={20} /></button>
                  <button type="button" className="sh-btn sh-btn-glass" onClick={() => (setPlaying(false), go(ply - 1))} aria-label="წინა სვლა" title="წინა სვლა (←)"><IconPrev size={20} /></button>
                  <button type="button" className="sh-btn sh-btn-glass" onClick={() => (ply >= last ? (go(0), setPlaying(true)) : setPlaying((p) => !p))} aria-pressed={playing} aria-label={playing ? 'შეჩერება' : 'ავტომატური ჩვენება'} title={playing ? 'შეჩერება' : 'ავტომატური ჩვენება'}>
                    {playing ? <IconStop size={20} /> : <IconResume size={20} />}
                  </button>
                  <button type="button" className="sh-btn sh-btn-glass" onClick={() => (setPlaying(false), go(ply + 1))} aria-label="შემდეგი სვლა" title="შემდეგი სვლა (→)"><IconNext size={20} /></button>
                  <button type="button" className="sh-btn sh-btn-glass" onClick={() => (setPlaying(false), go(last))} aria-label="ბოლო" title="ბოლო (End)"><IconLast size={20} /></button>
                </div>
                <div className="rv-tools">
                  <button type="button" className="sh-btn sh-btn-glass rv-small" onClick={() => (setPlaying(false), setAnalysing(true))}><IconAnalysis size={18} /> ანალიზი</button>
                  <button type="button" className="gm-tool" onClick={() => setFlipped((f) => !f)} title="დაფის შემობრუნება" aria-label="დაფის შემობრუნება"><IconFlip size={20} /></button>
                </div>
              </div>
            }
          >
            <div className="rv rv-review">
              <MoveCoach
                review={r!}
                move={move}
                ply={ply}
                view={view}
                tried={tried}
                before={before}
                after={after}
                atEnd={ply >= last}
                onNext={() => {
                  setPlaying(false)
                  if (ply >= last) {
                    setMode('summary')
                    go(0)
                  } else go(ply + 1)
                }}
                onBest={() => (setPlaying(false), setTried(null), setView((v) => (v === 'best' ? 'played' : 'best')))}
                onRetry={() => (setPlaying(false), setTried(null), setView((v) => (v === 'retry' ? 'played' : 'retry')))}
              />
              <MoveList moves={r?.moves ?? []} cur={ply} onPick={(p) => (setPlaying(false), go(p))} />
            </div>
          </Panel>
        )
      }
    />
  )
}

/** Glyph is a class's mark. */
export function Glyph({ cls, size = 22, className = '' }: { cls: Cls; size?: number; className?: string }) {
  return <svg viewBox="0 0 32 32" width={size} height={size} className={`rv-glyph ${className}`} aria-hidden focusable="false" dangerouslySetInnerHTML={{ __html: glyph(cls) }} />
}

/** Coach is ჯავახა with a speech bubble. */
function Coach({ children, live = false, bubbleKey }: { children: ReactNode; live?: boolean; bubbleKey?: string | number }) {
  return (
    <div className="rv-coach">
      <img className="rv-coach-face" src={javakhaImage} alt={COACH} width={64} height={64} />
      <div key={bubbleKey} className="rv-bubble" role={live ? 'status' : undefined} aria-live={live ? 'polite' : undefined}>
        {children}
      </div>
    </div>
  )
}

function MoveCoach({
  review,
  move,
  ply,
  view,
  tried,
  before,
  after,
  atEnd,
  onNext,
  onBest,
  onRetry,
}: {
  review: GameReview
  move?: MoveReview
  ply: number
  view: View
  tried: Tried | null
  before?: PositionEval | null
  after?: PositionEval | null
  atEnd: boolean
  onNext: () => void
  onBest: () => void
  onRetry: () => void
}) {
  let head: ReactNode = null
  let text: ReactNode
  if (!move) {
    text = intro(review)
  } else if (view === 'retry') {
    head = <b className="rv-say-title">იპოვე უკეთესი სვლა</b>
    if (!tried) text = `${sideName(move.side)} თამაშობენ. ${move.san}-ის ნაცვლად რა სჯობდა? გააკეთე სვლა დაფაზე.`
    else if (tried.ok) {
      head = (
        <b className="rv-say-title"><Glyph cls="best" size={22} /> {tried.san} — სწორია!</b>
      )
      text = 'ზუსტად ეს სვლა უნდოდა პოზიციას.'
    } else {
      head = (
        <b className="rv-say-title"><Glyph cls="miss" size={22} /> {tried.san} — არა</b>
      )
      text = 'ეს სვლა არ გამოდგება. კიდევ სცადე.'
    }
  } else if (view === 'best' && move.bestSan && before) {
    const line = lineSwing(move.before, before.pv, move.side, 8).sans
    head = (
      <b className="rv-say-title"><Glyph cls="best" size={22} /> {move.bestSan} საუკეთესო სვლა იყო</b>
    )
    text = (
      <>
        ძრავის ხაზი: <span className="rv-line">{numbered(move.ply, line)}</span>
      </>
    )
  } else {
    const t = talk(move, before, after)
    head = (
      <b className="rv-say-title">
        <Glyph cls={move.cls} size={22} /> <span>{t.title}</span>
      </b>
    )
    text = t.text
  }
  const score = view === 'played' && move ? evalText(after) : ''
  const canFix = !!move && !!move.bestSan && view !== 'retry' && errors.has(move.cls)
  const canBest = !!move && !!move.bestSan && move.cls !== 'book' && view !== 'retry'

  return (
    <div className="rv-movecoach">
      <Coach live bubbleKey={`${ply}-${view}-${tried?.uci ?? ''}`}>
        {(head || score) && (
          <div className="rv-say-head">
            {head}
            {score && <span className={`rv-score${(after?.white ?? 0.5) < 0.5 ? ' is-black' : ''}`}>{score}</span>}
          </div>
        )}
        <p>{text}</p>
      </Coach>
      {(canBest || canFix || view !== 'played') && (
        <div className="rv-actions">
          {view === 'played' ? (
            <>
              {canBest && <button type="button" className="sh-btn sh-btn-glass rv-small" onClick={onBest}><Glyph cls="best" size={18} /> საუკეთესო</button>}
              {canFix && <button type="button" className="sh-btn sh-btn-glass rv-small" onClick={onRetry}><RetryIcon /> კიდევ სცადე</button>}
            </>
          ) : view === 'best' ? (
            <button type="button" className="sh-btn sh-btn-glass rv-small" onClick={onBest}>ნათამაშებ სვლაზე დაბრუნება</button>
          ) : (
            <>
              {!tried?.ok && <button type="button" className="sh-btn sh-btn-glass rv-small" onClick={onBest}><Glyph cls="best" size={18} /> პასუხის ნახვა</button>}
              <button type="button" className="sh-btn sh-btn-glass rv-small" onClick={onRetry}>გაუქმება</button>
            </>
          )}
        </div>
      )}
      <button type="button" className="sh-btn sh-btn-primary sh-btn-lg sh-btn-block rv-next" onClick={onNext}>
        {atEnd ? 'შეჯამებაზე დაბრუნება' : 'შემდეგი'} <ArrowIcon />
      </button>
    </div>
  )
}

/** numbered writes a line of SAN moves with move numbers, starting at the given ply. */
function numbered(ply: number, sans: string[]): string {
  const out: string[] = []
  sans.forEach((s, i) => {
    const p = ply + i
    if (p % 2 === 1) out.push(`${(p + 1) / 2}.`)
    else if (i === 0) out.push(`${p / 2}…`)
    out.push(s)
  })
  return out.join(' ')
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} aria-hidden focusable="false">
      <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function RetryIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden focusable="false">
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4" fill="none" stroke="#5B8FD0" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** SummaryTable is the players, their accuracy, their moves by class and their phases. */
function SummaryTable({ review, ready, white, black, avatar }: { review: GameReview | null; ready: boolean; white: string; black: string; avatar: (s: Side) => ReactNode }) {
  const acc = (s: Side) => (ready && review ? (s === 'w' ? review.white : review.black).accuracy.toFixed(1) : '…')
  return (
    <div className="rv-table">
      <div className="rv-row rv-row-head">
        <span />
        <span className="rv-name" title={white}>{white}</span>
        <span />
        <span className="rv-name" title={black}>{black}</span>
      </div>
      <div className="rv-row rv-row-players">
        <span className="rv-label">მოთამაშეები</span>
        <span className="rv-cell">{avatar('w')}</span>
        <span />
        <span className="rv-cell">{avatar('b')}</span>
      </div>
      <div className="rv-row">
        <span className="rv-label">სიზუსტე</span>
        <b className="rv-acc is-white" aria-label={`თეთრების სიზუსტე ${acc('w')}`}>{acc('w')}</b>
        <span />
        <b className="rv-acc is-black" aria-label={`შავების სიზუსტე ${acc('b')}`}>{acc('b')}</b>
      </div>
      <hr className="rv-sep" />
      {classes.map((c) => {
        const w = ready && review ? review.white.counts[c] : null
        const b = ready && review ? review.black.counts[c] : null
        return (
          <div className="rv-row rv-row-count" key={c}>
            <span className="rv-label">{clsLabel[c]}</span>
            <b className={`rv-num${w === 0 ? ' is-zero' : ''}`} style={{ color: clsColor[c] }}>{w ?? '–'}</b>
            <span className="rv-cell"><Glyph cls={c} size={30} /></span>
            <b className={`rv-num${b === 0 ? ' is-zero' : ''}`} style={{ color: clsColor[c] }}>{b ?? '–'}</b>
          </div>
        )
      })}
      <hr className="rv-sep" />
      {(['opening', 'middlegame', 'endgame'] as Phase[]).map((p) => {
        const cell = (s: Side) => {
          const ph = ready && review ? (s === 'w' ? review.white : review.black).phases[p] : null
          if (!ph) return <span className="rv-cell rv-dash">–</span>
          const c = phaseClass(ph)
          return (
            <span className="rv-cell" title={`${clsLabel[c]} · ${ph.accuracy.toFixed(0)}%`}>
              <Glyph cls={c} size={30} />
            </span>
          )
        }
        return (
          <div className="rv-row rv-row-count" key={p}>
            <span className="rv-label">{phaseLabel[p]}</span>
            {cell('w')}
            <span />
            {cell('b')}
          </div>
        )
      })}
    </div>
  )
}

/** MoveList is the game's moves in pairs, each with its mark. */
function MoveList({ moves, cur, onPick }: { moves: MoveReview[]; cur: number; onPick: (ply: number) => void }) {
  const rows: [MoveReview, MoveReview | undefined][] = []
  for (let i = 0; i < moves.length; i += 2) rows.push([moves[i], moves[i + 1]])
  const cell = (m?: MoveReview) => {
    if (!m) return <span />
    const mark = notable.has(m.cls)
    return (
      <button
        type="button"
        className={`rv-mv${m.ply === cur ? ' is-on' : ''}`}
        onClick={() => onPick(m.ply)}
        aria-current={m.ply === cur ? 'true' : undefined}
        aria-label={`${moveLabel(m.ply, m.san)}, ${clsLabel[m.cls]}`}
        style={mark ? { color: clsColor[m.cls] } : undefined}
      >
        <span className="rv-mv-mark">{mark && <Glyph cls={m.cls} size={20} />}</span>
        <span className="rv-mv-san">{m.san}</span>
        {clsNag[m.cls] && <span className="rv-sr">{clsNag[m.cls]}</span>}
      </button>
    )
  }
  return (
    <ol className="rv-moves" aria-label="სვლები">
      {rows.map(([w, b], i) => (
        <li key={i}>
          <span className="rv-mv-num">{i + 1}.</span>
          {cell(w)}
          {cell(b)}
        </li>
      ))}
    </ol>
  )
}

/** EvalBar is the evaluation beside the board, White's share from White's side. */
function EvalBar({ white, text, flipped }: { white: number; text: string; flipped: boolean }) {
  const pct = Math.max(0, Math.min(100, white * 100))
  const whiteAhead = white >= 0.5
  return (
    <div className={`rv-evalbar${flipped ? ' is-flipped' : ''}`} role="img" aria-label={`შეფასება ${text || '0.0'}`}>
      <span className="rv-evalbar-white" style={{ height: `${pct.toFixed(1)}%` }} />
      <b className={`rv-evalbar-text ${whiteAhead ? 'is-white' : 'is-black'}`}>{text.replace(/^\+/, '')}</b>
    </div>
  )
}

const GRAPH_DOTS = new Set<Cls>(['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'])

/**
 * EvalGraph is the game's evaluation over time: White's expected points
 * as a cream area over the dark, a dot on every move worth a look. A tap
 * opens the review at that move.
 */
function EvalGraph({ graph, scores, total, moves, cur, onPick }: { graph: number[]; scores: string[]; total: number; moves: MoveReview[]; cur: number; onPick: (ply: number) => void }) {
  const [hover, setHover] = useState<number | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const span = Math.max(1, total - 1)
  const x = (i: number) => (i / span) * 100
  const y = (w: number) => 6 + (1 - w) * 88
  const path = graph.length
    ? `M0 100 ${graph.map((w, i) => `L${x(i).toFixed(2)} ${y(w).toFixed(2)}`).join(' ')} L${x(graph.length - 1).toFixed(2)} 100 Z`
    : ''
  const plyAt = (clientX: number) => {
    const box = ref.current?.getBoundingClientRect()
    if (!box || !graph.length) return null
    const p = Math.round(((clientX - box.left) / box.width) * span)
    return Math.max(0, Math.min(graph.length - 1, p))
  }
  const h = hover !== null ? hover : null
  const hm = h ? moves[h - 1] : undefined
  return (
    <div
      ref={ref}
      className="rv-graph"
      onPointerMove={(e) => setHover(plyAt(e.clientX))}
      onPointerLeave={() => setHover(null)}
      onClick={(e) => {
        const p = plyAt(e.clientX)
        if (p !== null) onPick(p)
      }}
      role="img"
      aria-label="შეფასების გრაფიკი"
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden focusable="false">
        {path && <path d={path} className="rv-graph-area" />}
        <line x1="0" x2="100" y1="50" y2="50" className="rv-graph-mid" vectorEffect="non-scaling-stroke" />
        {cur >= 0 && cur < graph.length && <line x1={x(cur)} x2={x(cur)} y1="0" y2="100" className="rv-graph-cur" vectorEffect="non-scaling-stroke" />}
        {h !== null && <line x1={x(h)} x2={x(h)} y1="0" y2="100" className="rv-graph-hover" vectorEffect="non-scaling-stroke" />}
      </svg>
      {moves.map((m) =>
        GRAPH_DOTS.has(m.cls) && m.ply < graph.length ? (
          <i key={m.ply} className={`rv-dot${m.ply === cur ? ' is-on' : ''}`} style={{ left: `${x(m.ply)}%`, top: `${y(graph[m.ply])}%`, background: clsColor[m.cls] }} />
        ) : null,
      )}
      {h !== null && (
        <span className={`rv-tip${x(h) > 60 ? ' is-left' : ''}`} style={{ left: `${x(h)}%` }}>
          {hm ? (
            <>
              <Glyph cls={hm.cls} size={16} /> {moveLabel(hm.ply, hm.san)}
            </>
          ) : (
            'დასაწყისი'
          )}
          {scores[h] && <b>{scores[h]}</b>}
        </span>
      )}
    </div>
  )
}
