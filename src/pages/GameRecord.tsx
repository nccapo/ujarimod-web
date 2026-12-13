import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { lastMove } from '../lib/cg'
import { poolLabel } from '../lib/chess'
import { BoardView } from '../lib/Ground'
import { errorCode } from '../lib/gateway'
import { date, results, terminations } from '../lib/labels'
import { pgnFileName, pgnResult, toPGN, type GameRecord as Record } from '../lib/pgn'
import { useHandles } from '../lib/players'
import { positions, rows } from '../lib/replay'
import { useGateway, useSession } from '../lib/session'

/**
 * GameRecord is a finished game as a move list (launch-scope §3.2, OPEN-A01:
 * no analysis, no engine). Game serves the record only once the game is
 * FINISHED, to anyone signed in; a live game is refused, so this page can
 * never watch someone else's game in progress.
 */
export function GameRecord() {
  const { id = '' } = useParams()
  const gw = useGateway()
  const { me } = useSession()
  const [rec, setRec] = useState<Record | null>(null)
  const [error, setError] = useState('')
  const [ply, setPly] = useState(0)

  useEffect(() => {
    setRec(null)
    setError('')
    void gw
      .request({ type: 'game.record', game_id: id })
      .then((r) => {
        const c = errorCode(r)
        if (c === 'ERROR_CODE_NOT_FOUND') return setError('პარტია ვერ მოიძებნა ან ჯერ არ დასრულებულა. მიმდინარე პარტიის ყურება შეუძლებელია.')
        if (c) return setError(`პარტია ვერ ჩაიტვირთა: ${c}`)
        const record = (r.payload as { record?: Record }).record
        if (!record) return setError('პარტია ვერ ჩაიტვირთა.')
        setRec(record)
        setPly(record.moves?.length ?? 0)
      })
      .catch(() => setError('კავშირი შეწყდა — სცადე თავიდან.'))
  }, [gw, id])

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

  if (error) return <p className="error">{error}</p>
  if (!rec) return <p className="muted">იტვირთება…</p>

  const white = handles.get(rec.white_player_id) ?? 'თეთრი'
  const black = handles.get(rec.black_player_id) ?? 'შავი'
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
        <div className="player"><span>{mine === 'white' ? '♚' : '♔'} {mine === 'white' ? <Link to={`/player/${black}`}>{black}</Link> : <Link to={`/player/${white}`}>{white}</Link>}</span></div>
        <div className="board">
          <BoardView fen={fen} orientation={mine} lastMove={lastMove(prev, fen)} draw />
        </div>
        <div className="player"><span>{mine === 'white' ? '♔' : '♚'} {mine === 'white' ? <Link to={`/player/${white}`}>{white}</Link> : <Link to={`/player/${black}`}>{black}</Link>}</span></div>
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
        <button onClick={download}>PGN-ის ჩამოტვირთვა</button>
      </aside>
    </div>
  )
}
