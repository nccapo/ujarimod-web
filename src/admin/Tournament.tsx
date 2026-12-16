import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { poolLabel } from '../lib/chess'
import { DELETED_LABEL } from '../lib/deleted'
import { categories } from '../lib/labels'
import { isDeletedId, useHandles } from '../lib/players'
import { type Columns } from '../lib/sort'
import { useGateway } from '../lib/session'
import {
  byPairingNumber,
  correctable,
  engineLabel,
  entryStatusLabels,
  place,
  points,
  reinstatable,
  removable,
  roundLabels,
  score,
  shownRounds,
  type ControlType,
  type Entry,
  type Fix,
  type Pairing,
} from '../lib/tournament'
import { holdText } from '../lib/incident'
import { staffReason } from '../lib/tournamentReason'
import { useTournament } from '../lib/useTournament'
import { useCounts } from './AdminLayout'
import { tournamentActions } from './model'
import { SortTh, SortNote, useSort } from './Sort'
import { ControlDialog, FixDialog, RemoveLiveDialog, StatusBadge } from './TournamentActions'
import { dated, Empty, Notice, PageHead, Tabs, useOnline } from './ui'

// A tournament in the panel (bible: admin-design-brief.md §5, "ტურნირის
// ადმინისტრირება"): status and the hold banner, the facts, every round's
// pairings with corrections, the standings and the participants, with every
// admin action Tournament and Fair Play offer for it. The reads are the
// public page's (useTournament); the actions are TournamentActions'.

type Pending =
  | { kind: 'control'; type: ControlType }
  | { kind: 'fix'; fix: Fix }
  | { kind: 'remove'; playerId: string }

const entryTone: Record<string, string> = {
  ENTRY_STATUS_ACCEPTED: 'ua-badge--success',
  ENTRY_STATUS_CHECKED_IN: 'ua-badge--success',
  ENTRY_STATUS_WITHDRAWN: 'ua-badge--neutral',
  ENTRY_STATUS_DISQUALIFIED: 'ua-badge--danger',
}

type ECol = 'no' | 'player' | 'status' | 'rating'
// Participants arrive by pairing number. The standings keep the rules' order
// (place, then tie-breaks) and the pairings their board order: neither sorts.
const entryColumns = (name: (pid: string) => string): Columns<Entry, ECol> => ({
  no: { label: '№', kind: 'number', first: 'asc', get: (e) => e.pairing_number || null },
  player: { label: 'მოთამაშე', kind: 'text', get: (e) => name(e.player_id) },
  status: { label: 'სტატუსი', kind: 'text', get: (e) => entryStatusLabels[e.status] ?? e.status },
  rating: { label: 'რეიტინგი დაწყებისას', kind: 'number', get: (e) => e.seed_rating || null },
})

export function AdminTournament() {
  const { id = '' } = useParams()
  const gw = useGateway()
  const online = useOnline()
  const { refresh } = useCounts()
  const { detail, standings, pairings, setRound, error, reload } = useTournament(gw, id)
  const [pending, setPending] = useState<Pending | null>(null)
  const [note, setNote] = useState('')

  const t = detail?.tournament
  const handles = useHandles(gw, [
    t?.organizer_id ?? '',
    ...(detail?.entries ?? []).map((e) => e.player_id),
    ...(standings?.rows ?? []).map((s) => s.player_id),
    ...(pairings?.pairings ?? []).flatMap((p) => [p.white_player_id, p.black_player_id ?? '']),
  ])
  const who = (pid?: string) => {
    if (!pid) return <span className="ua-muted">—</span>
    if (isDeletedId(pid)) return <span className="deleted-player">{DELETED_LABEL}</span>
    const h = handles.get(pid)
    return <Link to={`/admin/users/${pid}`} className={h ? undefined : 'ua-mono ua-small'} title={h ? undefined : pid}>{h ?? `${pid.slice(0, 8)}…`}</Link>
  }

  const byNumber = useMemo(() => (detail ? byPairingNumber(detail.entries) : null), [detail])
  const es = useSort(byNumber, entryColumns((pid) => (isDeletedId(pid) ? DELETED_LABEL : handles.get(pid) ?? pid)), { key: 'no', dir: 'asc' })

  const crumbs = [<Link key="t" to="/admin/tournaments">ტურნირები</Link>, t?.name ?? 'ტურნირი']
  if (error && !t) return <><PageHead crumbs={crumbs} title="ტურნირი" /><Notice tone="danger" title={error} /></>
  if (!t || !detail) return <><PageHead crumbs={crumbs} title="ტურნირი" /><p className="ua-muted">იტვირთება…</p></>

  const can = tournamentActions(t.status)
  const reason = staffReason(t)
  const entries = es.rows ?? []
  const rounds = shownRounds(detail.rounds)
  const shown = pairings?.round?.number ?? t.current_round ?? 0
  const finished = (msg: string) => {
    setPending(null)
    setNote(msg)
    void reload()
    refresh()
  }
  // The dialog shows the pairing as last read, not as it was when opened.
  const fixOf = (f: Fix): Fix => (f.kind === 'result' ? { ...f, pairing: (pairings?.pairings ?? []).find((p) => p.pairing_id === f.pairing.pairing_id) ?? f.pairing } : f)

  return (
    <>
      <PageHead crumbs={crumbs} title={t.name}
        badges={<><StatusBadge status={t.status} />{t.organizer_id && <span className="ua-badge ua-badge--info ua-badge--hollow">Challenger</span>}</>}
        lead={<>{(t.category && categories[t.category]) || 'კატეგორიის გარეშე'}{t.series_id ? <> · სერია <span className="ua-mono">{t.series_id}</span></> : null} · <Link to={`/tournament/${t.tournament_id}`}>საჯარო გვერდი</Link></>}
        action={(can.hold || can.resume || can.cancel) && (
          <>
            {can.hold && <button type="button" className="ua-btn ua-btn--secondary" disabled={!online} onClick={() => setPending({ kind: 'control', type: 'tournament.hold' })}>შეჩერება</button>}
            {can.resume && <button type="button" className="ua-btn ua-btn--primary" disabled={!online} onClick={() => setPending({ kind: 'control', type: 'tournament.resume' })}>გაგრძელება</button>}
            {can.cancel && <button type="button" className="ua-btn ua-btn--danger" disabled={!online} onClick={() => setPending({ kind: 'control', type: 'tournament.cancel' })}>გაუქმება</button>}
          </>
        )} />

      {holdText(t) && (
        <Notice tone="warning" title={holdText(t)}>
          {reason?.gamesPaused
            ? 'მიმდინარე პარტიების საათები გაჩერებულია; გაგრძელებისას ისინი იმავე პოზიციით და დროით განახლდება.'
            : 'მიმდინარე პარტია არ არის; შეჩერებულია შემდეგი ტურის დაწყება.'}
          <RawReason raw={reason?.raw} />
        </Notice>
      )}
      {t.status === 'TOURNAMENT_STATUS_CANCELLED' && (
        <Notice tone="info" title={reason?.label ? `ტურნირი გაუქმდა: ${reason.label}` : 'ტურნირი გაუქმდა.'}>
          {reason?.raw ? <RawReason raw={reason.raw} /> : null}
        </Notice>
      )}
      {note && <Notice tone="success" title={note} action={<button type="button" className="ua-btn ua-btn--text ua-btn--sm" onClick={() => setNote('')}>დახურვა</button>} />}
      {error && <Notice tone="warning" title={`ბოლო წაკითხვა ვერ მოხერხდა: ${error}`}>ნაჩვენებია ბოლო ცნობილი მდგომარეობა.</Notice>}

      <div className="ua-facts">
        <div><span>კონტროლი</span><strong className="ua-num">{poolLabel(t.time_control?.initial_ms ?? 0, t.time_control?.increment_ms ?? 0)}</strong></div>
        <div><span>ტური</span><strong className="ua-num">{t.current_round ? `${t.current_round} / ${t.rounds}` : t.rounds}</strong><span>{engineLabel(t.pairing_engine)}{t.pairing_engine ? <> · <span className="ua-mono">{t.pairing_engine}</span></> : null}</span></div>
        <div><span>დაწყება</span><strong className="ua-num">{dated(t.starts_at)}</strong><span>რეგისტრაცია {dated(t.registration_closes_at)}-მდე</span></div>
        <div>
          <span>მონაწილე</span>
          <strong className="ua-num">{t.accepted_entries ?? 0}{t.max_entries ? ` / ${t.max_entries}` : ''}</strong>
          {(t.organizer_id || t.min_entries) ? <span>{t.organizer_id && <>ორგანიზატორი {who(t.organizer_id)}</>}{t.min_entries ? ` · მინ. ${t.min_entries}` : ''}</span> : null}
        </div>
        {t.completed_at && <div><span>დასრულდა</span><strong className="ua-num">{dated(t.completed_at)}</strong></div>}
      </div>

      <section className="ua-section" aria-labelledby="t-pairings">
        <div className="ua-section-head">
          <h2 id="t-pairings">წყვილები</h2>
          {pairings?.round && <span>ტური {pairings.round.number} · {roundLabels[pairings.round.status] ?? ''} · {dated(pairings.round.starts_at)}</span>}
        </div>
        {rounds.length === 0 ? <Empty title="წყვილები ჯერ არ გამოქვეყნებულა">პირველი ტური ტურნირის დაწყებისას დაწყვილდება.</Empty> : (
          <>
            <Tabs label="ტური" value={String(shown)} onChange={(k) => setRound(Number(k))}
              tabs={rounds.map((r) => ({ key: String(r.number), label: `ტური ${r.number}` }))} />
            {(pairings?.pairings ?? []).length === 0 ? <Empty title="ამ ტურის წყვილები ჯერ არ გამოქვეყნებულა" /> : (
              <div className="ua-scroll">
                <table className="ua-table" style={{ minWidth: 860 }}>
                  <thead>
                    <tr><th scope="col">დაფა</th><th scope="col">თეთრები</th><th scope="col">შედეგი</th><th scope="col">შავები</th><th scope="col">პარტია</th><th scope="col"><span className="ua-visually-hidden">ქმედებები</span></th></tr>
                  </thead>
                  <tbody>
                    {pairings!.pairings!.map((p) => (
                      <tr key={p.pairing_id}>
                        <td className="ua-num">{p.board}</td>
                        <td>{who(p.white_player_id)}</td>
                        <td><Result p={p} /></td>
                        <td>{p.black_player_id ? who(p.black_player_id) : <span className="ua-muted">—</span>}</td>
                        {/* UUIDv7 ids start with the time, alike within a round: show the random tail. */}
                        <td>{p.game_id ? <Link className="ua-mono ua-small" style={{ whiteSpace: 'nowrap' }} to={`/game/${p.game_id}`} title={p.game_id}>…{p.game_id.slice(-6)}</Link> : <span className="ua-muted">—</span>}</td>
                        <td>
                          <div className="ua-row-actions">
                            {correctable(t, p) && <button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" disabled={!online} onClick={() => setPending({ kind: 'fix', fix: { kind: 'result', pairing: p } })}>შედეგის შესწორება</button>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      <section className="ua-section" aria-labelledby="t-standings">
        <div className="ua-section-head">
          <h2 id="t-standings">{standings?.final ? 'საბოლოო ცხრილი' : 'ცხრილი'}</h2>
          {standings && !standings.final && <span>{standings.after_round ?? 0} ტურის შემდეგ</span>}
        </div>
        {!standings || (standings.rows ?? []).length === 0 ? <Empty title="ცხრილი ჯერ არ არის">პირველი ტურის დასრულების შემდეგ გამოჩნდება.</Empty> : (
          <div className="ua-scroll">
            <table className="ua-table" style={{ minWidth: 640 }}>
              <thead>
                <tr><th scope="col">ადგილი</th><th scope="col">მოთამაშე</th><th scope="col">ქულა</th><th scope="col" title="ბუხჰოლცი უსუსტესი მეტოქის გარეშე">Bh-1</th><th scope="col">Bh</th><th scope="col">მოგება / პარტია</th></tr>
              </thead>
              <tbody>
                {standings.rows!.map((s) => (
                  <tr key={s.player_id}>
                    <td className="ua-num">{place(s)}</td>
                    <td>
                      {who(s.player_id)}
                      {s.withdrawn && <span className="ua-badge ua-badge--neutral" style={{ marginLeft: 8 }}>დატოვა</span>}
                      {s.disqualified && <span className="ua-badge ua-badge--danger" style={{ marginLeft: 8 }}>დისკვალიფიცირებული</span>}
                    </td>
                    <td className="ua-num"><b>{points(s.points_half)}</b></td>
                    <td className="ua-num ua-muted">{points(s.buchholz_cut1_half)}</td>
                    <td className="ua-num ua-muted">{points(s.buchholz_half)}</td>
                    <td className="ua-num ua-muted">{s.wins ?? 0} / {s.games_played ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="ua-section" aria-labelledby="t-entries">
        <div className="ua-section-head">
          <h2 id="t-entries">მონაწილეები</h2>
          <span>{entries.length}</span>
        </div>
        {entries.length === 0 ? <Empty title="ჯერ არავინ დარეგისტრირებულა" /> : (
          <div className="ua-scroll">
            <table className="ua-table" style={{ minWidth: 720 }}>
              <thead>
                <tr><SortTh s={es} k="no" /><SortTh s={es} k="player" /><SortTh s={es} k="status" /><SortTh s={es} k="rating" /><th scope="col"><span className="ua-visually-hidden">ქმედებები</span></th></tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.player_id}>
                    <td className="ua-num">{e.pairing_number || '—'}</td>
                    <td>{who(e.player_id)}</td>
                    <td><EntryBadge e={e} /></td>
                    <td className="ua-num">{e.seed_rating || <span className="ua-muted">—</span>}</td>
                    <td>
                      <div className="ua-row-actions">
                        {reinstatable(t, e) && <button type="button" className="ua-btn ua-btn--secondary ua-btn--sm" disabled={!online} onClick={() => setPending({ kind: 'fix', fix: { kind: 'reinstate', playerId: e.player_id } })}>დისკვალიფიკაციის გაუქმება</button>}
                        {removable(t, e) && <button type="button" className="ua-btn ua-btn--text ua-btn--sm ua-danger-text" disabled={!online} onClick={() => setPending({ kind: 'remove', playerId: e.player_id })}>მოხსნა ტურნირის დროს</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <SortNote s={es} />
      </section>

      {pending?.kind === 'control' && <ControlDialog t={t} type={pending.type} reload={reload} onDone={finished} onClose={() => setPending(null)} />}
      {pending?.kind === 'fix' && <FixDialog t={t} fix={fixOf(pending.fix)} who={who} reload={reload} onDone={finished} onClose={() => setPending(null)} />}
      {pending?.kind === 'remove' && (
        <RemoveLiveDialog preset={{ tournamentId: t.tournament_id, playerId: pending.playerId, tournament: t.name, player: who(pending.playerId) }}
          onDone={finished} onClose={() => setPending(null)} />
      )}
    </>
  )
}

/** Result is a board's score, and for a corrected one the badge, the original result and the reason. */
/** RawReason shows the status_reason Tournament wrote, as secondary detail for staff. */
function RawReason({ raw }: { raw?: string }) {
  if (!raw) return null
  return <div className="ua-muted ua-small">სისტემის ჩანაწერი: <span className="ua-mono">{raw}</span></div>
}

function Result({ p }: { p: Pairing }) {
  const s = score(p.result)
  return (
    <div>
      <b className="ua-num">{s || (p.game_id ? 'მიმდინარეობს' : '…')}</b>
      {p.corrected && (
        <>
          {' '}<span className="ua-badge ua-badge--warning">შესწორებული</span>
          <div className="ua-muted ua-small">
            თავდაპირველად <span className="ua-num">{score(p.original_result ?? '') || '—'}</span>
            {p.correction_reason ? ` · ${p.correction_reason}` : ''}
          </div>
        </>
      )}
    </div>
  )
}

function EntryBadge({ e }: { e: Entry }) {
  return <span className={`ua-badge ${entryTone[e.status] ?? 'ua-badge--neutral ua-badge--hollow'}`}>{entryStatusLabels[e.status] ?? e.status}</span>
}

