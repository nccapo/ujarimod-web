import { Chess } from 'chess.js'
import { DELETED_LABEL } from '../lib/deleted'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Api } from '@lichess-org/chessground/api'
import type { Config } from '@lichess-org/chessground/config'
import type { Key } from '@lichess-org/chessground/types'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Ground } from '../lib/Ground'
import { castleTarget, cgColor, checkOf, destsOf, isPromotion, lastMove, turnOf, type PromotionRole } from '../lib/cg'
import { PromotionPicker } from '../lib/PromotionPicker'
import { glyphs, material } from '../lib/material'
import { IconAnalysis, IconBolt, IconFlag, IconFlip, IconHalf, IconHistory, IconMedal, IconPlay, IconPodium, IconReview } from '../shell/icons'
import { Panel, Stage } from '../shell/Stage'
import { commandEnvelope, errorCode, type Msg } from '../lib/gateway'
import { newer, type Color, type Snapshot } from '../lib/chess'
import { useGateway, useSession } from '../lib/session'
import { MoveList } from '../components/MoveList'
import { hasGap } from '../lib/moveLog'
import { useLiveMoves } from '../lib/useLiveMoves'
import { offerNotes, offerOwner, rememberedOffer, rememberOffer, useOfferNote } from '../lib/drawOffer'
import { useTurnTitle } from '../lib/turnTitle'
import { LOW_TIME_MS, playSound, sanSound, snapshotSound } from '../lib/sound'
import { terminations } from '../lib/labels'
import { seat as tournamentSeat, type Assignment } from '../lib/tournament'
import { paused, PausedText } from '../lib/incident'
import type { Card, GameRow } from '../lib/reads'
import { PlayerCard } from '../shell/PlayerCard'
import { ReportDialog } from './FairPlay'
import type { QuickStart } from './Lobby'
import { expectRating, ratingSettled } from '../lib/useMyCard'
import { againOf, RESULT_WAIT_MS, retryDelay, ratingLine, resultDetails, settled, type BackState, type GameState, type RatingLine, type StoredPool } from '../lib/postgame'
import { poolKey } from '../lib/pools'
import { poolOfGame, ratingOf } from '../lib/profile'
import type { GameRecord } from '../lib/pgn'

type Seat = { color: Color | ''; opponent: string; tournament?: string; pool?: StoredPool }
type Summary = Pick<GameRow, 'outcome' | 'termination' | 'opponent' | 'finished_at' | 'rated' | 'rating' | 'time_control' | 'tournament_id'>

const outcomes: Record<string, string> = { WIN: 'შენ მოიგე!', DRAW: 'ფრე', LOSS: 'შენ წააგე' }
const failures: Record<string, string> = {
  ERROR_CODE_ILLEGAL_MOVE: 'წესების საწინააღმდეგო სვლა.',
  ERROR_CODE_NOT_YOUR_TURN: 'შენი სვლა არ არის.',
  ERROR_CODE_VERSION_CONFLICT: 'პოზიცია განახლდა — სცადე თავიდან.',
  ERROR_CODE_GAME_FINISHED: 'პარტია დასრულებულია.',
  ERROR_CODE_GAME_NOT_ACTIVE: 'პარტია ჯერ არ დაწყებულა.',
  ERROR_CODE_FORBIDDEN: 'ამ პარტიაში სვლა არ შეგიძლია.',
  ERROR_CODE_DRAW_OFFER_LIMIT: 'ფრე ერთ პარტიაში მაქსიმუმ ორჯერ შეიძლება შესთავაზო.',
  ERROR_CODE_GAME_PAUSED: 'პარტია შეჩერებულია — გაგრძელებამდე სვლა არ შეიძლება.',
}

function seatOf(gameId: string): Seat {
  try {
    return JSON.parse(sessionStorage.getItem(`game:${gameId}`) ?? '') as Seat
  } catch {
    return { color: '', opponent: '' }
  }
}

export function Game() {
  const { id = '' } = useParams()
  const gw = useGateway()
  const { me } = useSession()
  const nav = useNavigate()
  const location = useLocation()
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [received, setReceived] = useState(Date.now())
  const [now, setNow] = useState(Date.now())
  const [seat, setSeat] = useState<Seat>(() => seatOf(id))
  // The opponent's card: undefined while it loads, null if it could not be read.
  const [opponentCard, setOpponentCard] = useState<Card | null | undefined>(undefined)
  const [preview, setPreview] = useState<string | null>(null) // optimistic FEN while a move is in flight
  const [error, setError] = useState('')
  // My own draw offer's id: from the offer-draw reply, or after a reload from
  // the snapshot (its offering side) or what this tab remembered.
  const [myOffer, setMyOffer] = useState(() => rememberedOffer(id))
  const [summary, setSummary] = useState<Summary | null>(null)
  const [record, setRecord] = useState<GameRecord | null>(null)
  const [recordPending, setRecordPending] = useState(true)
  const [reporting, setReporting] = useState(false)
  const [resigning, setResigning] = useState(false)
  const [flipped, setFlipped] = useState(false)
  // Closed for good once the player went on to analysis, review or the moves (see keepClosed).
  const [closedResult, setClosedResult] = useState(() => !!(location.state as GameState | null)?.resultClosed)
  const [moved, setMoved] = useState<Key[]>([])
  const [promoting, setPromoting] = useState<{ from: string; to: string } | null>(null)
  // Still re-reading player.games for the result or a rated game's rating change.
  const [waiting, setWaiting] = useState(true)
  const [provisional, setProvisional] = useState(false)
  const snapRef = useRef<Snapshot | null>(null)
  const apiRef = useRef<Api | null>(null)
  // The position my own last move led to: its sound played when I made it.
  const playedRef = useRef<string | null>(null)

  const take = useCallback((s: Snapshot | undefined) => {
    const next = newer(snapRef.current, s)
    if (next && next !== snapRef.current) {
      const cue = snapshotSound(snapRef.current, next, playedRef.current)
      if (cue) playSound(cue)
      // A new position ends a promotion choice; a draw offer does not.
      if (next?.fen !== snapRef.current?.fen) setPromoting(null)
      setMoved(lastMove(snapRef.current?.fen, next?.fen))
      snapRef.current = next
      setSnap(next)
      setReceived(Date.now())
    }
  }, [])

  // Subscribe now and after every reconnect; the snapshot is the truth.
  useEffect(() => {
    const subscribe = () =>
      gw.request({ type: 'game.subscribe', game_id: id }).then((r) => {
        const c = errorCode(r)
        if (c) setError(`პარტია ვერ ჩაიტვირთა: ${c}`)
        else take(r.payload as Snapshot)
      }).catch(() => undefined)
    void subscribe()
    const offReady = gw.on('ready', () => void subscribe())
    const offUpd = gw.on('game.updated', (m: Msg) => {
      if (m.game_id === id) take(m.payload as Snapshot)
    })
    const offResync = gw.on('game.resync-required', (m: Msg) => {
      if (m.game_id === id) void gw.request({ type: 'game.sync', game_id: id }).then((r) => take(r.payload as Snapshot))
    })
    return () => {
      offReady()
      offUpd()
      offResync()
      void gw.request({ type: 'game.unsubscribe', game_id: id }).catch(() => undefined)
    }
  }, [gw, id, take])

  // The running game's moves, found from its snapshots (game.record answers only once it is over).
  const moveLog = useLiveMoves(id, snap)
  // What became of my own draw offer, once it is gone.
  const offerNote = useOfferNote(myOffer, snap)

  // A board opened without the lobby (reload, link) learns its seat here:
  // from the Friendly match, or from the player's tournament assignments.
  useEffect(() => {
    if (seat.color) return
    void gw.request({ type: 'matchmaking.state' }).then((r) => {
      const m = (r.payload as { match?: { game_id?: string; color: Color; opponent_player_id: string } }).match
      if (m?.game_id === id) setSeat({ color: m.color, opponent: m.opponent_player_id })
    })
    void gw.request({ type: 'tournament.assignments' }).then((r) => {
      const a = (r.payload as { assignments?: Assignment[] } | undefined)?.assignments?.find((x) => x.game_id === id)
      if (a) setSeat({ ...tournamentSeat(a), tournament: a.tournament_id })
    }).catch(() => undefined)
  }, [gw, id, seat.color])

  useEffect(() => {
    if (!seat.opponent) return
    void gw.request({ type: 'player.get', player_id: seat.opponent }).then(
      (r) => setOpponentCard(errorCode(r) ? null : ((r.payload as { card?: Card } | undefined)?.card ?? null)),
      () => setOpponentCard(null),
    )
  }, [gw, seat.opponent])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(t)
  }, [])

  // Resigning takes a second click within a few seconds (no browser dialog).
  useEffect(() => {
    if (!resigning) return
    const t = setTimeout(() => setResigning(false), 4000)
    return () => clearTimeout(t)
  }, [resigning])

  const finished = snap?.status === 'GAME_STATUS_FINISHED' || snap?.status === 'GAME_STATUS_ABORTED'
  const opponent = opponentCard?.player?.handle ?? ''
  const opponentId = seat.opponent || summary?.opponent?.player_id || ''

  // The result comes from the read model, which follows the game shortly;
  // a rated game's rating change can follow a few seconds later, so the row
  // is re-read until it has one, for at most RESULT_WAIT_MS. An aborted
  // game is never listed. The rating's status (provisional or not) is on
  // the player's card.
  const over = snap?.status === 'GAME_STATUS_FINISHED'
  const meId = me?.account_id
  useEffect(() => {
    if (!over) return
    setRecord(null)
    setRecordPending(true)
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const until = Date.now() + RESULT_WAIT_MS
    let attempts = 0
    const read = async () => {
      const reply = await gw.request({ type: 'game.record', game_id: id }).catch(() => null)
      if (!live) return
      const found = reply && !errorCode(reply) ? (reply.payload as { record?: GameRecord } | undefined)?.record : undefined
      if (found?.result && found.result !== 'GAME_RESULT_UNSPECIFIED') {
        setRecord(found)
        setRecordPending(false)
        return
      }
      const delay = retryDelay(attempts++)
      if (Date.now() + delay <= until) timer = setTimeout(() => void read(), delay)
      else setRecordPending(false)
    }
    void read()
    return () => { live = false; clearTimeout(timer) }
  }, [over, gw, id])
  // A game this page saw end (not one opened finished) may change my rating:
  // the sidebar's card follows up even if I leave the board at once. Only a
  // Friendly game known to be unrated is skipped.
  const sawActive = useRef(false)
  const mayBeRated = seat.pool?.rated !== false
  useEffect(() => {
    if (snap?.status === 'GAME_STATUS_ACTIVE') sawActive.current = true
  }, [snap?.status])
  useEffect(() => {
    if (over && sawActive.current && mayBeRated) expectRating()
  }, [over, mayBeRated])
  useEffect(() => {
    if (!over || !meId) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let n = 0
    const until = Date.now() + RESULT_WAIT_MS
    setWaiting(true)
    const look = async () => {
      const r = await gw.request({ type: 'player.games', player_id: meId, limit: 5 }).catch(() => null)
      if (!live) return
      const g = r && !errorCode(r) ? (r.payload as { games?: (Summary & { game_id: string })[] }).games?.find((x) => x.game_id === id) : undefined
      if (g) setSummary(g)
      if (settled(g)) {
        setWaiting(false)
        const pool = g?.rating?.display_rating ? poolOfGame(g) : undefined
        if (pool) ratingSettled()
        if (pool)
          void gw.request({ type: 'player.get', player_id: meId }).then((c) => {
            const card = errorCode(c) ? undefined : (c.payload as { card?: Card } | undefined)?.card
            if (live) setProvisional(ratingOf(card, pool)?.status === 'RATING_STATUS_PROVISIONAL')
          }).catch(() => undefined)
        return
      }
      const delay = retryDelay(n++)
      if (Date.now() + delay > until) return setWaiting(false)
      timer = setTimeout(() => void look(), delay)
    }
    void look()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [over, gw, id, meId])

  const send = async (action: string, extra: Record<string, unknown> = {}) => {
    const s = snapRef.current
    if (!s) return false
    setError('')
    const envelope = commandEnvelope()
    let r = await gw.request({ type: 'game.command', game_id: id, action, expected_version: s.game_version, expected_ply: s.ply ?? 0, ...envelope, ...extra }).catch(() => null)
    // No reply: ask for the stored outcome before anything else (gateway README).
    if (!r || r.transport === 'UNKNOWN') r = await gw.request({ type: 'command.status', service: 'game', command_id: envelope.command_id }).catch(() => null)
    if (!r) {
      setError('კავშირი შეწყდა — ვამოწმებთ პოზიციას.')
      return false
    }
    const c = errorCode(r)
    const p = r.payload as { snapshot?: Snapshot; offer_id?: string } | undefined
    take(p?.snapshot)
    if (c) {
      setError(failures[c] ?? `შეცდომა: ${c}`)
      return false
    }
    if (p?.offer_id) {
      setMyOffer(p.offer_id)
      rememberOffer(id, p.offer_id)
    }
    return true
  }

  const myColor = seat.color
  // Whose the open draw offer is. After a reload my own pending offer is
  // taken up again, so its note still follows it (see useOfferNote).
  const owner = offerOwner(snap, myColor, myOffer)
  const openOffer = snap?.open_draw_offer_id ?? ''
  useEffect(() => {
    if (owner === 'mine' && openOffer && openOffer !== myOffer) setMyOffer(openOffer)
  }, [owner, openOffer, myOffer])
  const closeReport = useCallback(() => setReporting(false), [])
  const myTurn = !!snap && snap.status === 'GAME_STATUS_ACTIVE' && snap.side_to_move === myColor
  // A hidden tab says in its title that the game waits for my move.
  useTurnTitle(myTurn)

  // tryMove pre-checks a move with chess.js (only to stop an obviously
  // illegal one) and sends it; the server's snapshot stays the truth.
  const tryMove = (from: string, to: string, promotion: PromotionRole = 'q') => {
    if (!snap || !myTurn || preview) return false
    const chess = new Chess(snap.fen)
    let move
    try {
      move = chess.move({ from, to, promotion })
    } catch {
      return false
    }
    setPreview(chess.fen())
    playedRef.current = chess.fen()
    playSound(sanSound(move.san))
    void send('move', { uci: move.from + move.to + (move.promotion ?? '') }).finally(() => setPreview(null))
    return true
  }

  // An undone move puts the whole board back: chessground passed the turn
  // when the piece moved, so the position alone would leave it thinking it
  // is the opponent's turn (a next move would become a premove). Called
  // only from events, after this render's config exists.
  const resetBoard = () => apiRef.current?.set(config)

  // The board moved the piece already; a move tryMove refuses goes back
  // to the position shown. A king dropped on its rook castles. A pawn on
  // the last rank waits for the picker, except a premove: no one is there
  // to choose when it plays, so it becomes a queen.
  const onBoardMove = (from: string, to: string, premove: boolean) => {
    const shown = preview ?? snap?.fen
    if (!shown) return
    const target = castleTarget(shown, from, to)
    if (!premove && isPromotion(shown, from, target)) return void setPromoting({ from, to: target })
    if (!tryMove(from, target)) resetBoard()
  }
  const promote = (role: PromotionRole) => {
    const p = promoting
    setPromoting(null)
    if (p && !tryMove(p.from, p.to, role)) resetBoard()
  }
  const cancelPromotion = () => {
    setPromoting(null)
    resetBoard()
  }
  // chessground keeps the callback it was given; the ref always holds this render's.
  const moveRef = useRef(onBoardMove)
  moveRef.current = onBoardMove

  const shown = preview ?? snap?.fen
  const mine = cgColor(myColor === 'COLOR_BLACK' ? 'COLOR_BLACK' : 'COLOR_WHITE')
  const orientation = flipped ? (mine === 'white' ? 'black' : 'white') : mine
  // Moves and premoves only for a seated player in a running, unpaused game.
  const canPlay = !!snap && !!myColor && snap.status === 'GAME_STATUS_ACTIVE' && !paused(snap)
  // Keyed by the position, not the snapshot: a draw offer must not reset
  // the board (it would undo a pawn waiting for the promotion picker).
  const fen = snap?.fen
  const dests = useMemo(() => (myTurn && !preview && fen ? destsOf(fen) : new Map()), [myTurn, preview, fen])
  // While a move is in flight the board shows it, so the turn passes and a premove can be set.
  const last = useMemo(() => (preview && fen ? lastMove(fen, preview) : moved), [preview, fen, moved])

  const config = useMemo<Config>(
    () => ({
      fen: shown,
      orientation,
      turnColor: shown ? turnOf(shown) : 'white',
      check: shown ? checkOf(shown) : false,
      lastMove: last.length ? last : undefined,
      coordinates: true,
      ranksPosition: 'left',
      animation: { enabled: true, duration: 200 },
      movable: {
        free: false,
        color: canPlay ? mine : undefined,
        dests,
        showDests: true,
        events: { after: (from: Key, to: Key, meta) => moveRef.current(from, to, meta.premove) },
      },
      premovable: { enabled: canPlay, showDests: true },
      draggable: { enabled: true, showGhost: true, autoDistance: false, distance: 5 },
      selectable: { enabled: true },
      drawable: { enabled: true, visible: true },
    }),
    [shown, orientation, last, canPlay, mine, dests],
  )

  // A premove plays as soon as the server says it is our turn. The board
  // (a child) has applied the new position and moves by then.
  useEffect(() => {
    if (myTurn && !preview) apiRef.current?.playPremove()
  }, [snap?.game_version, myTurn, preview])
  useEffect(() => {
    if (!canPlay) {
      apiRef.current?.cancelPremove()
      setPromoting(null)
    }
  }, [canPlay])

  // The low-time warning plays once per game, when my clock passes 10 s
  // during my move (not when a page opens on a clock already that low).
  const lowTimeRef = useRef('')
  useEffect(() => {
    if (!snap || !myColor || lowTimeRef.current === id) return
    if (snap.status !== 'GAME_STATUS_ACTIVE' || paused(snap) || snap.side_to_move !== myColor) return
    const base = Number(myColor === 'COLOR_WHITE' ? snap.clocks?.white_remaining_ms : snap.clocks?.black_remaining_ms) || 0
    const left = base - (now - received)
    if (base > LOW_TIME_MS && left > 0 && left <= LOW_TIME_MS) {
      lowTimeRef.current = id
      playSound('lowTime')
    }
  }, [now, snap, received, myColor, id])

  if (!snap) return <p className="muted sh-loading">{error || 'პარტია იტვირთება…'}</p>

  // A paused game's clocks are frozen: nothing runs until it resumes.
  const elapsed = snap.status === 'GAME_STATUS_ACTIVE' ? now - received : 0
  const clock = (c: Color) => {
    const base = Number(c === 'COLOR_WHITE' ? snap.clocks?.white_remaining_ms : snap.clocks?.black_remaining_ms) || 0
    return base - (snap.side_to_move === c ? elapsed : 0)
  }
  const bottom: Color = orientation === 'black' ? 'COLOR_BLACK' : 'COLOR_WHITE'
  const top: Color = bottom === 'COLOR_WHITE' ? 'COLOR_BLACK' : 'COLOR_WHITE'
  const offer = snap.open_draw_offer_id ?? ''
  const theirOffer = owner === 'theirs'
  const running = snap.status === 'GAME_STATUS_ACTIVE'
  const mat = material(snap.fen)
  const taken = (c: Color) => {
    const m = c === 'COLOR_WHITE' ? mat.white : mat.black
    return m.captured.length ? (
      <span className="st-captured" aria-label={`აყვანილი: ${m.captured.length}`}>
        <span className={c === 'COLOR_WHITE' ? 'is-black-pieces' : 'is-white-pieces'}>{glyphs(m.captured)}</span>
        {m.lead > 0 && <b>+{m.lead}</b>}
      </span>
    ) : c === 'COLOR_WHITE' ? 'თეთრები' : 'შავები'
  }
  // Fair Play takes a report only about a finished game (not an aborted one).
  const canReport = snap.status === 'GAME_STATUS_FINISHED' && !!opponentId
  const blockedNote = snap.status === 'GAME_STATUS_ABORTED' ? 'გაუქმებულ პარტიაზე საჩივარი არ შეიტანება.' : 'საჩივარს პარტიის დასრულების შემდეგ შეიტან.'
  const opponentCardOf = (close: () => void) => (
    <PlayerCard
      playerId={opponentId}
      handle={opponent}
      card={opponentCard}
      blockedNote={blockedNote}
      onClose={close}
      onReport={canReport ? () => (close(), setReporting(true)) : undefined}
    />
  )
  const barOf = (c: Color) => ({
    handle: c === myColor ? me?.handle : opponent || undefined,
    card: myColor && c !== myColor && opponentId ? opponentCardOf : undefined,
    me: c === myColor,
    label: c === myColor ? me?.handle : opponentCard?.player?.deleted ? DELETED_LABEL : 'მეტოქე',
    note: taken(c),
    thinking: running && !finished && snap.side_to_move === c && c !== myColor,
    clock: { ms: clock(c), side: c === 'COLOR_WHITE' ? ('white' as const) : ('black' as const), running: running && snap.side_to_move === c },
  })
  const details = resultDetails(record, myColor, summary, meId)
  const result = snap.status === 'GAME_STATUS_ABORTED' ? 'პარტია გაუქმდა' : outcomes[details.outcome] ?? (recordPending || waiting ? 'შედეგს ვამოწმებთ…' : 'შედეგი ვერ ჩაიტვირთა')
  const tone = snap.status === 'GAME_STATUS_ABORTED' ? 'neutral' : details.outcome === 'WIN' ? 'win' : details.outcome === 'LOSS' ? 'loss' : 'neutral'
  const reason = terminations[details.termination] ?? ''
  const rating = ratingLine(summary, { aborted: snap.status === 'GAME_STATUS_ABORTED', waiting, provisional, ratedHint: seat.pool ? !!seat.pool.rated : undefined })
  // "Play again" queues once more for the same pool, rated or casual as
  // this game (the lobby starts the search from its router state); no
  // rematch (launch scope: later). A tournament game goes back to its page.
  const tournamentId = seat.tournament || summary?.tournament_id
  const replay = tournamentId ? undefined : againOf(summary, seat.pool)
  const again = tournamentId ? (
    <Link className="sh-btn sh-btn-primary sh-btn-lg sh-btn-block" to={`/tournament/${tournamentId}`}>ტურნირში დაბრუნება</Link>
  ) : replay ? (
    <Link
      className="sh-btn sh-btn-primary sh-btn-lg sh-btn-block"
      to="/play/online"
      state={{ pool: poolKey(replay.pool), rated: replay.rated, start: true } satisfies QuickStart}
    >
      კიდევ ერთი · {replay.label}{replay.rated ? '' : ' · ამხანაგური'}
    </Link>
  ) : (
    <Link className="sh-btn sh-btn-primary sh-btn-lg sh-btn-block" to="/play/online">ახალი პარტია</Link>
  )
  const toLobby = replay && <Link className="gm-link" to="/play/online">სხვა კონტროლის არჩევა</Link>

  // Analysis, review and the moves are pages of their own. This history
  // entry remembers that the result was seen, so Back (or their ←) does not
  // pop the card open again.
  const fromGame = { fromGame: id } satisfies BackState
  const keepClosed = () => {
    setClosedResult(true)
    nav(location.pathname, { replace: true, state: { resultClosed: true } satisfies GameState })
  }

  return (
    <>
      {paused(snap) && <div className="sh-banner is-warning" role="status">{PausedText}</div>}
      {reporting && canReport && <ReportDialog gameId={id} accusedId={opponentId} handle={opponent || undefined} onClose={closeReport} />}
      <Stage
        top={barOf(top)}
        bottom={barOf(bottom)}
        board={
          <>
            <Ground config={config} apiRef={apiRef} />
            {promoting && canPlay && myTurn && (
              <PromotionPicker square={promoting.to} color={mine} orientation={orientation} onPick={promote} onCancel={cancelPromotion} />
            )}
          </>
        }
        overlay={
          finished && !closedResult ? (
            <div className="st-overlay" role="dialog" aria-label={result}>
              <div className={`st-result is-${tone}`}>
                {tone === 'win' && <Sparks />}
                <button type="button" className="st-result-close" aria-label="დახურვა" onClick={() => setClosedResult(true)}>×</button>
                <div className="st-result-badge">{tone === 'win' ? <IconMedal size={32} /> : tone === 'loss' ? <IconFlag size={32} /> : details.outcome === 'DRAW' ? <IconHalf size={32} /> : <IconHistory size={32} />}</div>
                <h2>{result}</h2>
                <p className="st-result-why">{[details.score, reason].filter(Boolean).join(' · ') || '\u00a0'}</p>
                {rating.kind !== 'none' && <p className="st-result-rating"><RatingNote line={rating} /></p>}
                <div className="st-result-body">
                  {again}
                  {snap.status === 'GAME_STATUS_FINISHED' && (
                    <>
                      <Link className="sh-btn sh-btn-glass sh-btn-block" to={`/game/${id}/review`} state={fromGame} onClick={keepClosed}><IconReview size={20} /> პარტიის მიმოხილვა</Link>
                      <Link className="sh-btn sh-btn-glass sh-btn-block" to={`/game/${id}/analysis`} state={fromGame} onClick={keepClosed}><IconAnalysis size={20} /> ანალიზი</Link>
                    </>
                  )}
                  {toLobby}
                </div>
              </div>
            </div>
          ) : undefined
        }
        panel={
          <Panel
            title={finished ? 'პარტია დასრულდა' : 'პარტია'}
            chips={
              <>
                {running && <span className="sh-chip"><span className="sh-chip-live" />ცოცხალი</span>}
                {seat.tournament && <span className="sh-chip"><IconMedal />ტურნირი</span>}
                {myColor && (
                  <span className="sh-chip">
                    <span className={`sh-chip-dot is-${myColor === 'COLOR_WHITE' ? 'white' : 'black'}`} />
                    {myColor === 'COLOR_WHITE' ? 'თეთრები' : 'შავები'}
                  </span>
                )}
              </>
            }
          >
            <div className="gm">
              {finished ? (
                <>
                  <div className={`gm-status is-${tone}`}>
                    <span className="sh-tile">{tone === 'win' ? <IconMedal size={20} /> : tone === 'loss' ? <IconFlag size={20} /> : details.outcome === 'DRAW' ? <IconHalf size={20} /> : <IconHistory size={20} />}</span>
                    <span className="gm-status-text">
                      <b>{result}</b>
                      {(details.score || reason) && <small>{[details.score, reason].filter(Boolean).join(' · ')}</small>}
                      {rating.kind !== 'none' && <RatingNote line={rating} />}
                    </span>
                  </div>
                  {again}
                  {toLobby}
                  {snap.status === 'GAME_STATUS_FINISHED' && (
                    <>
                      <Link className="sh-btn sh-btn-glass sh-btn-lg sh-btn-block" to={`/game/${id}/review`} state={fromGame} onClick={keepClosed}><IconReview size={22} /> პარტიის მიმოხილვა</Link>
                      <div className="gm-row">
                        <Link className="sh-btn sh-btn-glass" to={`/game/${id}/analysis`} state={fromGame} onClick={keepClosed}><IconAnalysis size={20} /> ანალიზი</Link>
                        <Link className="sh-btn sh-btn-glass" to={`/game/${id}/moves`} onClick={keepClosed}><IconHistory size={20} /> სვლები და PGN</Link>
                      </div>
                    </>
                  )}
                  <Link className="sh-btn sh-btn-glass sh-btn-block" to="/leaderboard"><IconPodium size={22} /> რეიტინგების ცხრილი</Link>
                  {canReport && <button type="button" className="gm-link" onClick={() => setReporting(true)}>საჩივარი მეტოქეზე</button>}
                </>
              ) : running ? (
                <>
                  <div className={`gm-status ${myTurn ? 'is-turn' : ''}`} role="status" aria-live="polite">
                    <span className="sh-tile"><IconPlay size={20} /></span>
                    <span className="gm-status-text">
                      <b>{myTurn ? 'შენი სვლაა' : 'მეტოქე ფიქრობს…'}</b>
                      <small>სვლა #{Math.floor((snap.ply ?? 0) / 2) + 1}</small>
                    </span>
                  </div>
                  {theirOffer && (
                    <div className="gm-offer" role="alert">
                      <span><IconHalf size={22} /> მეტოქე ფრეს გთავაზობს</span>
                      <div className="gm-row">
                        <button type="button" className="sh-btn sh-btn-primary" onClick={() => void send('accept-draw', { offer_id: offer })}>თანხმობა</button>
                        <button type="button" className="sh-btn sh-btn-glass" onClick={() => void send('decline-draw', { offer_id: offer })}>უარი</button>
                      </div>
                    </div>
                  )}
                  {offerNote && !offer && <p className="pn-note" role="status">{offerNotes[offerNote]}</p>}
                  <div className="gm-row">
                    {!theirOffer && (
                      <button type="button" className="sh-btn sh-btn-glass sh-btn-lg" disabled={!!offer} onClick={() => void send('offer-draw')}>
                        <IconHalf size={22} /> {owner === 'mine' ? 'ფრე შეთავაზებულია' : 'ფრე'}
                      </button>
                    )}
                    {resigning ? (
                      <button type="button" className="sh-btn sh-btn-danger sh-btn-lg" onClick={() => (setResigning(false), void send('resign'))}>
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
              ) : paused(snap) ? (
                <p className="pn-note">პარტია შეჩერებულია. ყველა მოქმედება გაგრძელებამდე მიუწვდომელია.</p>
              ) : (
                <div className="gm-status" role="status">
                  <span className="sh-tile"><IconBolt size={20} /></span>
                  <span className="gm-status-text"><b>პარტია იწყება…</b></span>
                </div>
              )}
              {error && <p className="pn-error" role="alert">{error}</p>}
              {!finished && moveLog && (
                <MoveList moves={moveLog.moves} ply={moveLog.ply} note={hasGap(moveLog) ? 'ადრინდელი სვლები პარტიის შემდეგ გამოჩნდება' : undefined} />
              )}
              <div className="gm-tools">
                <button type="button" className="gm-tool" onClick={() => setFlipped((f) => !f)} title="დაფის შემობრუნება" aria-label="დაფის შემობრუნება">
                  <IconFlip size={20} />
                </button>
                {seat.tournament && <Link to={`/tournament/${seat.tournament}`} className="gm-link">ტურნირის გვერდი</Link>}
              </div>
            </div>
          </Panel>
        }
      />
    </>
  )
}

/**
 * RatingNote is the rating line of a finished rated game: "+165 → 1503"
 * (the change in the win or loss colour, ? and წინასწარი for a provisional
 * rating), or a muted note while the change is on its way or late.
 */
function RatingNote({ line }: { line: RatingLine }) {
  if (line.kind === 'none') return null
  if (line.kind === 'pending') return <span className="gm-rating is-muted" role="status">რეიტინგი ითვლება…</span>
  if (line.kind === 'late') return <span className="gm-rating is-muted">რეიტინგი ჯერ არ განახლებულა — მალე პროფილში გამოჩნდება.</span>
  return (
    <span className="gm-rating" title={line.provisional ? 'წინასწარი რეიტინგი' : undefined}>
      <span className={`gm-rating-delta is-${line.tone}`}>{line.deltaText}</span> → {line.afterText}
      {line.provisional && <span className="gm-rating-note"> · წინასწარი</span>}
    </span>
  )
}

/** Sparks are the gold flecks that burst behind a won game's result card. */
export function Sparks() {
  const sparks = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2
        return {
          '--x': `${Math.cos(a) * (70 + Math.random() * 60)}px`,
          '--y': `${Math.sin(a) * (50 + Math.random() * 50)}px`,
          '--r': `${Math.random() * 360}deg`,
          animationDelay: `${Math.random() * 120}ms`,
        } as CSSProperties
      }),
    [],
  )
  return <>{sparks.map((style, i) => <i key={i} className="st-spark" style={style} aria-hidden />)}</>
}
