import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { lastMove } from '../lib/cg'
import { poolLabel } from '../lib/chess'
import { BoardView } from '../lib/Ground'
import { date, results, terminations } from '../lib/labels'
import { pgnFileName, pgnResult, toPGN } from '../lib/pgn'
import { isDeletedId, useHandles } from '../lib/players'
import { DELETED_LABEL, type RecordNames } from '../lib/deleted'
import { useGameRecord } from '../lib/record'
import { positions, rows } from '../lib/replay'
import { useSession } from '../lib/session'

/**
 * GameRecord is a finished game as a move list and a PGN download. The
 * engine is on the analysis page (/game/:id/analysis), which works on a
 * copy; this page never loads it. Game serves the record only once the
 * game is FINISHED (signed in on the socket, signed out through the
 * Gateway's public record route); a live game is refused, so this page can
 * never watch someone else's game in progress. Signed out, the names come
 * from the link's state (the profile knows them), else "White"/"Black".
 */
export function GameRecord() {
  const { id = '' } = useParams()
  const { me, gateway: gw } = useSession()
  const passed = (useLocation().state ?? {}) as RecordNames
  const { rec, error } = useGameRecord(gw, id)
  const [ply, setPly] = useState(0)

  // A loaded game opens at its last move.
  useEffect(() => setPly(rec?.moves?.length ?? 0), [rec])

  const handles = useHandles(gw, rec ? [rec.white_player_id, rec.black_player_id] : [])
  const moves = useMemo(() => rec?.moves ?? [], [rec])
  const fens = useMemo(() => positions(moves), [moves])
  const last = moves.length
  const go = useCallback((p: number) => setPly(Math.max(0, Math.min(last, p))), [last])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowLeft') go(ply - 1)
      else if (e.key === 'ArrowRight') go(ply + 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(last)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [go, ply, last])

  if (error) return (
    <section className="card record-unavailable" role="alert">
      <h1>პარტია მიუწვდომელია</h1>
      <p>{error}</p>
      <Link className="button secondary" to="/players">მოთამაშის ძებნა</Link>
      <Link to="/ranking">Ranking-ის ცხრილი</Link>
    </section>
  )
  if (!rec) return <p className="muted">იტვირთება…</p>

  const nameOf = (pid: string, given: string | undefined, fallback: string) =>
    isDeletedId(pid) ? DELETED_LABEL : handles.get(pid) ?? given ?? fallback
  const white = nameOf(rec.white_player_id, passed.white, 'თეთრი')
  const black = nameOf(rec.black_player_id, passed.black, 'შავი')
  // A profile link only for a real handle: not a deleted player, not the colour fallback.
  const linkable = (pid: string, name: string) => name !== DELETED_LABEL && (handles.has(pid) || name === passed.white || name === passed.black)
  const who = (pid: string, name: string) =>
    name === DELETED_LABEL ? <span className="deleted-player">{name}</span> : linkable(pid, name) ? <Link to={`/player/${name}`}>{name}</Link> : <span>{name}</span>
  // The local replay may stop early; the end is always the server's FEN.
  const fen = ply >= last && rec.final_fen ? rec.final_fen : (fens[Math.min(ply, fens.length - 1)] ?? rec.final_fen)
  // The move that led here, for the highlight (none if the replay stopped early).
  const prev = ply > 0 && ply - 1 < fens.length ? fens[ply - 1] : null
  const mine = me?.account_id === rec.black_player_id ? 'black' : 'white'
  const names = { white, black, site: location.origin }

  const download = () => {
    const blob = new Blob([toPGN(rec, names)], { type: 'application/x-chess-pgn' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = pgnFileName(rec, names)
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="game record">
      <div className="board-col">
        <div className="player"><span>{mine === 'white' ? '♚' : '♔'} {mine === 'white' ? who(rec.black_player_id, black) : who(rec.white_player_id, white)}</span></div>
        <div className="board">
          <BoardView fen={fen} orientation={mine} lastMove={lastMove(prev, fen)} draw />
        </div>
        <div className="player"><span>{mine === 'white' ? '♔' : '♚'} {mine === 'white' ? who(rec.white_player_id, white) : who(rec.black_player_id, black)}</span></div>
        <div className="row nav-moves">
          <button className="secondary" onClick={() => go(0)} aria-label="დასაწყისი">⏮</button>
          <button className="secondary" onClick={() => go(ply - 1)} aria-label="წინა სვლა">◀</button>
          <button className="secondary" onClick={() => go(ply + 1)} aria-label="შემდეგი სვლა">▶</button>
          <button className="secondary" onClick={() => go(last)} aria-label="ბოლო">⏭</button>
        </div>
      </div>
      <aside className="card side">
        <h2>{pgnResult[rec.result ?? ''] ?? '*'} · {results[rec.result ?? ''] ?? 'პარტია დასრულდა'}</h2>
        <p>{terminations[rec.termination ?? ''] ?? ''}</p>
        <p className="muted small">
          {rec.time_control ? poolLabel(rec.time_control.initial_ms ?? 0, rec.time_control.increment_ms ?? 0) : ''}
          {rec.context?.origin_type === 'ORIGIN_TYPE_TOURNAMENT' ? ' · ტურნირი' : ' · Friendly'} · {date(rec.started_at ?? rec.finished_at, true)}
        </p>
        {rec.context?.tournament_id && <Link to={`/tournament/${rec.context.tournament_id}`}>ტურნირის გვერდი</Link>}
        <ol className="moves">
          {rows(moves).map((r) => (
            <li key={r.n}>
              <span className="n">{r.n}.</span>
              {(['white', 'black'] as const).map((side) => {
                const m = r[side]
                return m ? (
                  <button key={side} className={`move ${m.ply === ply ? 'on' : ''}`} onClick={() => go(m.ply)}>{m.san}</button>
                ) : (
                  <span key={side} className="move">…</span>
                )
              })}
            </li>
          ))}
        </ol>
        {moves.length === 0 && <p className="muted">სვლა არ გაკეთებულა.</p>}
        {me ? (
          <>
            <Link className="button" to={`/game/${id}/review`}>პარტიის მიმოხილვა</Link>
            <Link className="button" to={`/game/${id}/analysis`}>ანალიზი</Link>
          </>
        ) : (
          <Link className="button" to="/login">შედი მიმოხილვისა და ანალიზისთვის</Link>
        )}
        <button onClick={download}>PGN-ის ჩამოტვირთვა</button>
      </aside>
    </div>
  )
}
