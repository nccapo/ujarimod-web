import { Chess } from 'chess.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { boardLook } from '../lib/board'
import { Link, useParams } from 'react-router-dom'
import { commandEnvelope, errorCode, type Msg } from '../lib/gateway'
import { formatClock, newer, type Color, type Snapshot } from '../lib/chess'
import { useGateway, useSession } from '../lib/session'
import { terminations } from '../lib/labels'
import { seat as tournamentSeat, type Assignment } from '../lib/tournament'
import { paused, PausedText } from '../lib/incident'
import { ReportForm } from './FairPlay'

type Seat = { color: Color | ''; opponent: string; tournament?: string }
type Summary = { outcome: string; termination: string; opponent?: { player_id?: string }; finished_at?: string }

const outcomes: Record<string, string> = { WIN: 'მოიგე! 🎉', DRAW: 'ფრე', LOSS: 'წააგე' }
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
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [received, setReceived] = useState(Date.now())
  const [now, setNow] = useState(Date.now())
  const [seat, setSeat] = useState<Seat>(() => seatOf(id))
  const [opponent, setOpponent] = useState('')
  const [preview, setPreview] = useState<string | null>(null) // optimistic FEN while a move is in flight
  const [error, setError] = useState('')
  const [myOffer, setMyOffer] = useState('')
  const [summary, setSummary] = useState<Summary | null>(null)
  const [reporting, setReporting] = useState(false)
  const snapRef = useRef<Snapshot | null>(null)

  const take = useCallback((s: Snapshot | undefined) => {
    const next = newer(snapRef.current, s)
    if (next !== snapRef.current) {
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
    void gw.request({ type: 'player.get', player_id: seat.opponent }).then((r) => {
      const p = (r.payload as { card?: { player?: { handle?: string } } }).card?.player
      if (p?.handle) setOpponent(p.handle)
    })
  }, [gw, seat.opponent])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(t)
  }, [])

  const finished = snap?.status === 'GAME_STATUS_FINISHED' || snap?.status === 'GAME_STATUS_ABORTED'

  // The result comes from the read model, which follows the game shortly.
  useEffect(() => {
    if (!finished || !me || summary) return
    let tries = 0
    const look = () =>
      gw.request({ type: 'player.games', player_id: me.account_id, limit: 5 }).then((r) => {
        const g = (r.payload as { games?: (Summary & { game_id: string })[] }).games?.find((x) => x.game_id === id)
        if (g) setSummary(g)
        else if (++tries < 10) setTimeout(look, 700)
      })
    void look()
  }, [finished, gw, id, me, summary])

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
    if (p?.offer_id) setMyOffer(p.offer_id)
    return true
  }

  const myColor = seat.color
  const myTurn = !!snap && snap.status === 'GAME_STATUS_ACTIVE' && snap.side_to_move === myColor

  const onDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    if (!snap || !targetSquare || !myTurn || preview) return false
    const chess = new Chess(snap.fen)
    let move
    try {
      move = chess.move({ from: sourceSquare, to: targetSquare, promotion: 'q' })
    } catch {
      return false
    }
    setPreview(chess.fen())
    void send('move', { uci: move.from + move.to + (move.promotion ?? '') }).finally(() => setPreview(null))
    return true
  }

  if (!snap) return <p className="muted">{error || 'პარტია იტვირთება…'}</p>

  // A paused game's clocks are frozen: nothing runs until it resumes.
  const elapsed = snap.status === 'GAME_STATUS_ACTIVE' ? now - received : 0
  const clock = (c: Color) => {
    const base = Number(c === 'COLOR_WHITE' ? snap.clocks?.white_remaining_ms : snap.clocks?.black_remaining_ms) || 0
    return base - (snap.side_to_move === c ? elapsed : 0)
  }
  const bottom: Color = myColor === 'COLOR_BLACK' ? 'COLOR_BLACK' : 'COLOR_WHITE'
  const top: Color = bottom === 'COLOR_WHITE' ? 'COLOR_BLACK' : 'COLOR_WHITE'
  const offer = snap.open_draw_offer_id ?? ''
  const theirOffer = !!offer && offer !== myOffer
  const name = (c: Color) => (c === myColor ? me?.handle : opponent || 'მეტოქე')

  const Clock = ({ c }: { c: Color }) => (
    <div className={`player ${snap.side_to_move === c && !finished ? 'active' : ''}`}>
      <span>{c === 'COLOR_WHITE' ? '♔' : '♚'} {name(c)}</span>
      <span className={`clock ${clock(c) < 10_000 ? 'low' : ''}`}>{formatClock(clock(c))}</span>
    </div>
  )

  return (
    <div className="game">
      {paused(snap) && <div className="banner paused-banner" role="status">{PausedText}</div>}
      <div className="board-col">
        <Clock c={top} />
        <div className="board">
          <Chessboard
            options={{
              ...boardLook,
              id: `game-${id}`,
              position: preview ?? snap.fen,
              boardOrientation: bottom === 'COLOR_BLACK' ? 'black' : 'white',
              allowDragging: myTurn && !preview,
              onPieceDrop: onDrop,
            }}
          />
        </div>
        <Clock c={bottom} />
      </div>
      <aside className="card side">
        {finished ? (
          <>
            {snap.status === 'GAME_STATUS_ABORTED' ? (
              <h2>პარტია გაუქმდა</h2>
            ) : (
              <h2>{summary ? (outcomes[summary.outcome] ?? 'პარტია დასრულდა') : 'პარტია დასრულდა'}</h2>
            )}
            {summary && <p>{terminations[summary.termination] ?? ''}</p>}
            {snap.status === 'GAME_STATUS_FINISHED' && <Link to={`/game/${id}/moves`}>სვლები და PGN</Link>}
            {snap.status === 'GAME_STATUS_FINISHED' && (seat.opponent || summary?.opponent?.player_id) && (
              reporting ? (
                <ReportForm gameId={id} accusedId={seat.opponent || summary!.opponent!.player_id!} onClose={() => setReporting(false)} />
              ) : (
                <button className="link" onClick={() => setReporting(true)}>საჩივარი მეტოქეზე</button>
              )
            )}
            {seat.tournament ? (
              <Link className="button" to={`/tournament/${seat.tournament}`}>ტურნირში დაბრუნება</Link>
            ) : (
              <Link className="button" to="/play">ახალი პარტია</Link>
            )}
          </>
        ) : snap.status === 'GAME_STATUS_ACTIVE' ? (
          <>
            <p>{myTurn ? 'შენი სვლაა' : 'მეტოქე ფიქრობს…'}</p>
            {theirOffer ? (
              <div className="row">
                <span>მეტოქე ფრეს გთავაზობს</span>
                <button onClick={() => void send('accept-draw', { offer_id: offer })}>თანხმობა</button>
                <button className="secondary" onClick={() => void send('decline-draw', { offer_id: offer })}>უარი</button>
              </div>
            ) : (
              <button className="secondary" disabled={!!offer} onClick={() => void send('offer-draw')}>
                {offer ? 'ფრე შეთავაზებულია' : 'ფრეს შეთავაზება'}
              </button>
            )}
            <button className="danger" onClick={() => confirm('ნამდვილად ნებდები?') && void send('resign')}>დანებება</button>
          </>
        ) : paused(snap) ? (
          <p>პარტია შეჩერებულია. ყველა მოქმედება გაგრძელებამდე მიუწვდომელია.</p>
        ) : (
          <p>პარტია იწყება…</p>
        )}
        {error && <p className="error">{error}</p>}
        <p className="muted small">სვლა #{Math.floor((snap.ply ?? 0) / 2) + 1}</p>
      </aside>
    </div>
  )
}
