import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Api } from '@lichess-org/chessground/api'
import type { Config } from '@lichess-org/chessground/config'
import type { Key } from '@lichess-org/chessground/types'
import {
  javakha,
  levelOf,
  levels,
  outcome,
  pickSide,
  play,
  record,
  resigned,
  START,
  takeback,
  verdict,
  type Outcome,
  type Played,
  type Side,
  type SideChoice,
} from '../lib/bot'
import { endMood, moodOf, pick, type Mood } from '../lib/botQuotes'
import { clearGame, saveGame, storedGame, type SavedGame } from '../lib/botSave'
import { castleTarget, checkOf, destsOf, isPromotion, turnOf, type PromotionRole } from '../lib/cg'
import { EngineController, type EngineState, type WorkerLike } from '../lib/engine/controller'
import { BoardView, Ground } from '../lib/Ground'
import { terminations } from '../lib/labels'
import { glyphs, material } from '../lib/material'
import { toPGN } from '../lib/pgn'
import { PromotionPicker } from '../lib/PromotionPicker'
import { useSession } from '../lib/session'
import { IconAnalysis, IconDownload, IconFlag, IconFlip, IconHalf, IconMedal, IconPlay, IconPrev, IconReview } from '../shell/icons'
import { Panel, Stage, type Seat } from '../shell/Stage'
import { AnalysisBoard } from './Analysis'
import { ReviewBoard } from './Review'
import { Sparks } from './Game'
import './analysis.css'
import './bot.css'

// /play/bot: a game against ჯავახა, Stockfish in this browser. Nothing is
// sent to the platform: the game is unrated (like analysis, browser-analysis
// §0). A game in progress is kept in this browser's localStorage (botSave)
// so that leaving the page does not lose it; coming back offers to carry
// on. The engine loads when the player starts or resumes a game, which is
// the request for it (§6).

const ENGINE_DIR = '/engine/stockfish-19.0.2'
const ENGINE_URL = `${ENGINE_DIR}/stockfish-19-lite-single.js`
const BOT = javakha
const SETUP_KEY = 'ujr.bot.setup'

const supported = () => typeof WebAssembly === 'object' && typeof Worker === 'function'

type Setup = { level: number; side: SideChoice }

function loadSetup(): Setup {
  try {
    const s = JSON.parse(localStorage.getItem(SETUP_KEY) ?? '') as Partial<Setup>
    const level = levelOf(Number(s.level)).level
    const side = s.side === 'white' || s.side === 'black' || s.side === 'random' ? s.side : 'random'
    return { level, side }
  } catch {
    return { level: 3, side: 'random' }
  }
}

type Live = { id: number; me: Side; level: number; moves: Played[]; over: Outcome | null; started: Date; finished?: Date }

const sideName = (s: Side) => (s === 'white' ? 'თეთრები' : 'შავები')

/** BotGame is the /play/bot page. */
export function BotGame() {
  const { me } = useSession()
  const [setup, setSetup] = useState<Setup>(loadSetup)
  const [game, setGame] = useState<Live | null>(null)
  // A game left unfinished in this browser, offered before the level picker.
  const [pending, setPending] = useState<SavedGame | null>(() => storedGame())
  const [flipped, setFlipped] = useState(false)
  const [promoting, setPromoting] = useState<{ from: string; to: string } | null>(null)
  const [resigning, setResigning] = useState(false)
  const [closedResult, setClosedResult] = useState(false)
  const [analysing, setAnalysing] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const apiRef = useRef<Api | null>(null)
  const gameRef = useRef(game)
  gameRef.current = game

  // What ჯავახა says: a new line with each of his moves and at the start and end.
  const [say, setSay] = useState<{ id: number; text: string } | null>(null)
  const sayRef = useRef(say)
  sayRef.current = say
  const speak = (mood: Mood) => setSay({ id: (sayRef.current?.id ?? 0) + 1, text: pick(mood, sayRef.current?.text) })
  // When the player's turn began, and how long their last move took.
  const turnFrom = useRef(0)
  const playerMs = useRef(0)
  const seq = useRef(0)

  // The engine: one controller for the page, its worker started with the first game.
  const ctl = useRef<EngineController | null>(null)
  const [engine, setEngine] = useState<EngineState>('idle')
  const [reply, setReply] = useState<{ key: string; uci: string } | null>(null)
  const [askTick, setAskTick] = useState(0)
  const asked = useRef<{ key: string; at: number; think: number } | null>(null)

  useEffect(() => {
    if (!supported()) return
    const c: EngineController = new EngineController({
      create: () => new Worker(ENGINE_URL) as unknown as WorkerLike,
      onState: (s) => ctl.current === c && setEngine(s),
      onUpdate: (u) => {
        if (ctl.current !== c) return
        if (u.status === 'done' && u.bestmove) setReply({ key: u.key, uci: u.bestmove })
        else if (u.status !== 'running' && asked.current?.key === u.key) {
          // The search was lost (the worker was replaced): ask again.
          asked.current = null
          setAskTick((t) => t + 1)
        }
      },
      hashMb: 16,
    })
    ctl.current = c
    return () => {
      ctl.current = null
      c.dispose()
    }
  }, [])

  useEffect(() => {
    localStorage.setItem(SETUP_KEY, JSON.stringify(setup))
  }, [setup])

  // Keep the game in this browser on every move; forget it once it is over.
  useEffect(() => {
    if (!game) return
    if (game.over) clearGame()
    else saveGame({ level: game.level, me: game.me, moves: game.moves, started: game.started })
  }, [game])

  // Closing or reloading the tab mid-game: let the browser ask first.
  const inProgress = !!game && !game.over && game.moves.length > 0
  useEffect(() => {
    if (!inProgress) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [inProgress])

  const moves = game?.moves ?? []
  const fen = moves.length ? moves[moves.length - 1].fen : START
  const turn = turnOf(fen)
  const level = levelOf(game?.level ?? pending?.level ?? setup.level)
  const key = game ? `${game.id}:${moves.length}` : ''
  const botTurn = !!game && !game.over && turn !== game.me
  const engineUp = engine === 'ready' || engine === 'searching' || engine === 'stopping'

  // The bot's move: ask once per position; a takeback or resignation stops it.
  useEffect(() => {
    const c = ctl.current
    if (!c) return
    if (!botTurn || !game) {
      asked.current = null
      return c.stop()
    }
    if (!engineUp || asked.current?.key === key) return
    // A short pause so that even the quick low levels do not answer instantly.
    asked.current = { key, at: Date.now(), think: 450 + Math.random() * 650 }
    c.analyse({ key, moves: game.moves.map((m) => m.uci), turn: turn === 'white' ? 'w' : 'b', multipv: 1, limits: level.limits, skill: level.skill })
  }, [key, botTurn, engineUp, askTick]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!reply || reply.key !== key || !botTurn) return
    const a = asked.current
    const wait = a && a.key === key ? Math.max(0, a.think - (Date.now() - a.at)) : 0
    const t = setTimeout(() => {
      const g = gameRef.current
      if (!g || g.over || `${g.id}:${g.moves.length}` !== reply.key) return
      const next = play(g.moves, reply.uci)
      if (!next) return
      const o = outcome(next)
      setGame({ ...g, moves: next, over: o, finished: o ? new Date() : undefined })
      speak(o ? endMood(o, g.me) : moodOf(next, playerMs.current))
      turnFrom.current = Date.now()
    }, wait)
    return () => clearTimeout(t)
  }, [reply, key, botTurn])

  const begin = (g: Omit<Live, 'id'>) => {
    seq.current++
    setGame({ ...g, id: seq.current })
    setPending(null)
    setFlipped(false)
    setPromoting(null)
    setResigning(false)
    setClosedResult(false)
    setAnalysing(false)
    setReviewing(false)
    setReply(null)
    asked.current = null
    turnFrom.current = Date.now()
    playerMs.current = 0
    void ctl.current?.start()
  }
  const start = (s: Setup = setup) => {
    begin({ me: pickSide(s.side), level: s.level, moves: [], over: null, started: new Date() })
    speak('start')
  }
  // Carry on exactly where it was left: if it was ჯავახა's turn, he moves next.
  const resume = (g: SavedGame) => begin({ me: g.me, level: g.level, moves: g.moves, over: null, started: g.started })
  const discard = () => {
    clearGame()
    setPending(null)
  }

  const myTurn = !!game && !game.over && turn === game.me
  const playUci = (uci: string) => {
    if (!game || !myTurn) return
    const next = play(game.moves, uci)
    if (!next) return void apiRef.current?.set(config)
    const o = outcome(next)
    setGame({ ...game, moves: next, over: o, finished: o ? new Date() : undefined })
    setResigning(false)
    playerMs.current = Date.now() - turnFrom.current
    if (o) speak(endMood(o, game.me))
  }
  const onBoardMove = (from: string, to: string) => {
    const target = castleTarget(fen, from, to)
    if (isPromotion(fen, from, target)) return void setPromoting({ from, to: target })
    playUci(from + target)
  }
  const moveRef = useRef(onBoardMove)
  moveRef.current = onBoardMove

  const mine: Side = game?.me ?? pending?.me ?? (setup.side === 'black' ? 'black' : 'white')
  const orientation: Side = flipped ? (mine === 'white' ? 'black' : 'white') : mine
  const dests = useMemo(() => (myTurn ? destsOf(fen) : new Map()), [myTurn, fen])
  const lastUci = moves.length ? moves[moves.length - 1].uci : ''

  const config = useMemo<Config>(
    () => ({
      fen,
      orientation,
      turnColor: turn,
      check: checkOf(fen),
      lastMove: lastUci ? ([lastUci.slice(0, 2), lastUci.slice(2, 4)] as Key[]) : undefined,
      coordinates: true,
      ranksPosition: 'left',
      animation: { enabled: true, duration: 200 },
      movable: { free: false, color: myTurn ? mine : undefined, dests, showDests: true, events: { after: (o: Key, d: Key) => moveRef.current(o, d) } },
      premovable: { enabled: false },
      draggable: { enabled: true, showGhost: true },
      drawable: { enabled: true, visible: true },
    }),
    [fen, orientation, turn, lastUci, myTurn, mine, dests],
  )

  // Keep the newest move in view.
  useEffect(() => {
    document.querySelector('.bt-moves li:last-child')?.scrollIntoView({ block: 'nearest' })
  }, [moves.length])

  const handle = me?.handle ?? 'შენ'
  const local = { white: mine === 'white' ? handle : BOT.name, black: mine === 'black' ? handle : BOT.name, event: `Chessing vs Javakha (Stockfish 19 lite, level ${level.level})`, botImage: BOT.image }
  // One record per finished game: the analysis board starts over when it gets a new one.
  const rec = useMemo(
    () => (game?.over ? record(game.moves, game.over, game.me, me?.account_id ?? 'me', game.started, game.finished ?? game.started) : null),
    [game, me?.account_id],
  )

  if (analysing && rec) return <AnalysisBoard rec={rec} local={local} onBack={() => (setAnalysing(false), setClosedResult(true))} />
  if (reviewing && rec) return <ReviewBoard rec={rec} local={local} onBack={() => (setReviewing(false), setClosedResult(true))} />

  const mat = material(fen)
  const taken = (s: Side): ReactNode => {
    const m = s === 'white' ? mat.white : mat.black
    return m.captured.length ? (
      <span className="st-captured" aria-label={`აყვანილი: ${m.captured.length}`}>
        <span className={s === 'white' ? 'is-black-pieces' : 'is-white-pieces'}>{glyphs(m.captured)}</span>
        {m.lead > 0 && <b>+{m.lead}</b>}
      </span>
    ) : (
      sideName(s)
    )
  }
  const botSide: Side = mine === 'white' ? 'black' : 'white'
  const seatOf = (s: Side): Seat =>
    s === botSide
      ? { label: BOT.name, link: false, image: BOT.image, note: game ? taken(s) : `დონე ${level.level} · ${level.label}`, thinking: botTurn, say: game ? (say ?? undefined) : undefined }
      : { handle: me?.handle, me: true, note: game ? taken(s) : undefined }
  const top: Side = orientation === 'white' ? 'black' : 'white'

  const download = () => {
    if (!rec) return
    const text = toPGN(rec, { ...local, site: location.origin, link: false })
    const url = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `chessing_vs_javakha_level${level.level}_${rec.started_at?.slice(0, 10) ?? ''}.pgn`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  if (!game && pending) {
    const last = pending.moves[pending.moves.length - 1]
    return (
      <Stage
        top={seatOf(top)}
        bottom={seatOf(top === 'white' ? 'black' : 'white')}
        board={<BoardView fen={last.fen} orientation={orientation} lastMove={[last.uci.slice(0, 2), last.uci.slice(2, 4)] as Key[]} animate={false} />}
        panel={<ResumePanel saved={pending} onResume={() => resume(pending)} onDiscard={discard} />}
      />
    )
  }

  if (!game) {
    return (
      <Stage
        top={seatOf(top)}
        bottom={seatOf(top === 'white' ? 'black' : 'white')}
        board={<BoardView fen={START} orientation={orientation} animate={false} />}
        panel={<SetupPanel setup={setup} onChange={setSetup} onStart={() => start()} />}
      />
    )
  }

  const v = game.over ? verdict(game.over, game.me) : null
  const tone = v === 'win' ? 'win' : v === 'loss' ? 'loss' : 'neutral'
  const resultText = v === 'win' ? 'შენ მოიგე!' : v === 'loss' ? `${BOT.name} მოიგო` : 'ფრე'
  const why = game.over ? (terminations[game.over.termination] ?? '') : ''
  const badge = (size: number) => (tone === 'win' ? <IconMedal size={size} /> : tone === 'loss' ? <IconFlag size={size} /> : <IconHalf size={size} />)
  const canTakeback = !game.over && moves.some((_, i) => (i % 2 === 0) === (game.me === 'white'))

  let status: ReactNode
  if (!supported()) status = <b>ამ ბრაუზერში ძრავი ვერ ეშვება.</b>
  else if (engine === 'error') status = <b>ძრავი ვერ ჩაიტვირთა.</b>
  else if (myTurn) status = <b>შენი სვლაა</b>
  else if (!engineUp) status = <b>{BOT.name} ემზადება…</b>
  else status = <b>{BOT.name} ფიქრობს…</b>

  return (
    <Stage
      top={seatOf(top)}
      bottom={seatOf(top === 'white' ? 'black' : 'white')}
      board={
        <>
          <Ground config={config} apiRef={apiRef} />
          {promoting && myTurn && (
            <PromotionPicker
              square={promoting.to}
              color={mine}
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
      overlay={
        game.over && !closedResult ? (
          <div className="st-overlay" role="dialog" aria-label={resultText}>
            <div className={`st-result is-${tone}`}>
              {tone === 'win' && <Sparks />}
              <button type="button" className="st-result-close" aria-label="დახურვა" onClick={() => setClosedResult(true)}>×</button>
              <div className="st-result-badge">{badge(32)}</div>
              <h2>{resultText}</h2>
              <p className="st-result-why">{why}</p>
              <div className="st-result-body">
                <button type="button" className="sh-btn sh-btn-primary sh-btn-lg sh-btn-block" onClick={() => start({ level: game.level, side: setup.side })}>რევანში</button>
                <button type="button" className="sh-btn sh-btn-glass sh-btn-block" onClick={() => setReviewing(true)}><IconReview size={20} /> პარტიის მიმოხილვა</button>
                <button type="button" className="sh-btn sh-btn-glass sh-btn-block" onClick={() => setAnalysing(true)}><IconAnalysis size={20} /> ანალიზი</button>
              </div>
            </div>
          </div>
        ) : undefined
      }
      panel={
        <Panel
          title={BOT.name}
          chips={
            <>
              <span className="sh-chip">დონე {level.level}</span>
              <span className="sh-chip"><span className={`sh-chip-dot is-${game.me}`} />{sideName(game.me)}</span>
              <span className="sh-chip">რეიტინგის გარეშე</span>
            </>
          }
          footer={<EngineNote />}
        >
          <div className="gm">
            {game.over ? (
              <>
                <div className={`gm-status is-${tone}`}>
                  <span className="sh-tile">{badge(20)}</span>
                  <span className="gm-status-text"><b>{resultText}</b><small>{why}</small></span>
                </div>
                <button type="button" className="sh-btn sh-btn-primary sh-btn-lg sh-btn-block" onClick={() => start({ level: game.level, side: setup.side })}>რევანში</button>
                <button type="button" className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block" onClick={() => setReviewing(true)}><IconReview size={22} /> პარტიის მიმოხილვა</button>
                <div className="gm-row">
                  <button type="button" className="sh-btn sh-btn-glass" onClick={() => setAnalysing(true)}><IconAnalysis size={20} /> ანალიზი</button>
                  <button type="button" className="sh-btn sh-btn-glass" onClick={download}><IconDownload size={20} /> PGN</button>
                </div>
                <button type="button" className="sh-btn sh-btn-glass sh-btn-block" onClick={() => setGame(null)}>დონის შეცვლა</button>
              </>
            ) : (
              <>
                <div className={`gm-status ${myTurn ? 'is-turn' : ''}`} role="status" aria-live="polite">
                  <span className="sh-tile"><IconPlay size={20} /></span>
                  <span className="gm-status-text">
                    {status}
                    <small>სვლა #{Math.floor(moves.length / 2) + 1}</small>
                  </span>
                  {engine === 'error' && (
                    <button type="button" className="sh-btn sh-btn-glass bt-retry" onClick={() => (asked.current = null, void ctl.current?.start())}>თავიდან ცდა</button>
                  )}
                </div>
                <div className="gm-row">
                  <button type="button" className="sh-btn sh-btn-glass sh-btn-lg" disabled={!canTakeback} onClick={() => (setPromoting(null), setResigning(false), setGame({ ...game, moves: takeback(game.moves, game.me) }), speak('takeback'), (turnFrom.current = Date.now()))}>
                    <IconPrev size={20} /> სვლის დაბრუნება
                  </button>
                  {resigning ? (
                    <button type="button" className="sh-btn sh-btn-danger sh-btn-lg" onClick={() => (setResigning(false), setGame({ ...game, over: resigned(game.me), finished: new Date() }), speak('resigned'))}>
                      <IconFlag size={20} /> დაადასტურე
                    </button>
                  ) : (
                    <button type="button" className="sh-btn sh-btn-glass sh-btn-lg" onClick={() => setResigning(true)}>
                      <IconFlag size={20} /> დანებება
                    </button>
                  )}
                </div>
                {resigning && <p className="pn-muted">დააჭირე „დაადასტურე“-ს დანებებისთვის.</p>}
              </>
            )}
            <MoveList moves={moves} />
            <div className="gm-tools">
              <button type="button" className="gm-tool" onClick={() => setFlipped((f) => !f)} title="დაფის შემობრუნება" aria-label="დაფის შემობრუნება">
                <IconFlip size={20} />
              </button>
            </div>
          </div>
        </Panel>
      }
    />
  )
}

function EngineNote() {
  return (
    <p className="an-note">
      პარტია ინახება მხოლოდ ამ ბრაუზერში და რეიტინგზე არ მოქმედებს.{' '}
      <a href={`${ENGINE_DIR}/SOURCE.txt`} target="_blank" rel="noreferrer">Stockfish 19 lite · GPL-3.0</a>
    </p>
  )
}

function ResumePanel({ saved, onResume, onDiscard }: { saved: SavedGame; onResume: () => void; onDiscard: () => void }) {
  const level = levelOf(saved.level)
  const n = saved.moves.length
  const myTurn = turnOf(saved.moves[n - 1].fen) === saved.me
  return (
    <Panel
      title={BOT.name}
      chips={
        <>
          <span className="sh-chip">დონე {level.level}</span>
          <span className="sh-chip"><span className={`sh-chip-dot is-${saved.me}`} />{sideName(saved.me)}</span>
          <span className="sh-chip">რეიტინგის გარეშე</span>
        </>
      }
      footer={<EngineNote />}
    >
      <div className="gm">
        <div className="gm-status is-turn" role="status">
          <span className="sh-tile"><IconPlay size={20} /></span>
          <span className="gm-status-text">
            <b>დაუმთავრებელი პარტია</b>
            <small>სვლა #{Math.floor(n / 2) + 1} · {myTurn ? 'შენი სვლაა' : 'ბოტის სვლაა'}</small>
          </span>
        </div>
        <button type="button" className="sh-btn sh-btn-primary sh-btn-lg sh-btn-block" onClick={onResume} disabled={!supported()}>
          გაგრძელება
        </button>
        <button type="button" className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block" onClick={onDiscard}>
          ახალი პარტია
        </button>
        {!supported() && <p className="pn-muted">ამ ბრაუზერში ძრავი ვერ ეშვება.</p>}
      </div>
    </Panel>
  )
}

function SetupPanel({ setup, onChange, onStart }: { setup: Setup; onChange: (s: Setup) => void; onStart: () => void }) {
  const level = levelOf(setup.level)
  const sides: { value: SideChoice; label: string }[] = [
    { value: 'white', label: 'თეთრები' },
    { value: 'random', label: 'შემთხვევით' },
    { value: 'black', label: 'შავები' },
  ]
  return (
    <Panel title="ითამაშე ბოტთან" footer={<EngineNote />}>
      <div className="bt">
        <div className="bt-hero">
          <img className="bt-face" src={BOT.image} alt="" width={84} height={84} />
          <div className="bt-who">
            <b>{BOT.name}</b>
            <span>{BOT.tagline}</span>
          </div>
        </div>

        <div className="bt-field">
          <div className="bt-label">
            <span>დონე</span>
            <b>{level.level} · {level.label}</b>
          </div>
          <div className="bt-levels" role="radiogroup" aria-label="დონე">
            {levels.map((l) => (
              <button
                key={l.level}
                type="button"
                role="radio"
                aria-checked={l.level === setup.level}
                aria-label={`დონე ${l.level}, ${l.label}`}
                className={l.level === setup.level ? 'is-on' : ''}
                onClick={() => onChange({ ...setup, level: l.level })}
              >
                {l.level}
              </button>
            ))}
          </div>
        </div>

        <div className="bt-field">
          <div className="bt-label"><span>ფერი</span></div>
          <div className="sh-seg" role="group" aria-label="ფერი">
            {sides.map((s) => (
              <button key={s.value} type="button" aria-pressed={s.value === setup.side} onClick={() => onChange({ ...setup, side: s.value })}>
                {s.value !== 'random' && <span className={`sh-chip-dot is-${s.value}`} />} {s.label}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="sh-btn sh-btn-primary sh-btn-lg sh-btn-block" onClick={onStart} disabled={!supported()}>
          თამაში
        </button>
        {!supported() && <p className="pn-muted">ამ ბრაუზერში ძრავი ვერ ეშვება.</p>}
      </div>
    </Panel>
  )
}

/** MoveList is the game's moves in numbered pairs. */
function MoveList({ moves }: { moves: Played[] }) {
  const rows: [Played, Played | undefined][] = []
  for (let i = 0; i < moves.length; i += 2) rows.push([moves[i], moves[i + 1]])
  return (
    <ol className="bt-moves" aria-label="სვლები">
      {rows.length === 0 && <li className="bt-empty">სვლა ჯერ არ გაკეთებულა.</li>}
      {rows.map(([w, b], i) => (
        <li key={i}>
          <span className="bt-num">{i + 1}.</span>
          <span className={i * 2 === moves.length - 1 ? 'is-last' : ''}>{w.san}</span>
          <span className={i * 2 + 1 === moves.length - 1 ? 'is-last' : ''}>{b?.san ?? ''}</span>
        </li>
      ))}
    </ol>
  )
}
