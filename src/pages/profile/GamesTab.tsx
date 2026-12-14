import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { terminations } from '../../lib/labels'
import { matches, moveCount, poolFromSlug, poolName, poolOfGame, POOLS, poolShort, poolSlug, shortDate, type PoolId } from '../../lib/profile'
import type { Card, GameRow, GamesFilter, Reader } from '../../lib/reads'
import { IconBoard, IconMenu } from '../../shell/icons'
import { BoardThumb, Delta, GameTable, Players, PoolIcon, ReviewCell, Score } from './parts'
import { recordNames } from '../../lib/deleted'
import { useProfile } from './Profile'

type Result = '' | 'win' | 'draw' | 'loss'
type Color = '' | 'white' | 'black'
type Kind = '' | 'rated' | 'casual' | 'tournament'
const resultLabels: Record<Result, string> = { '': 'ყველა შედეგი', win: 'მოგებები', draw: 'ფრეები', loss: 'წაგებები' }
const colorLabels: Record<Color, string> = { '': 'ორივე ფერი', white: 'თეთრებით', black: 'შავებით' }
const kindLabels: Record<Kind, string> = { '': 'ყველა ტიპი', rated: 'სარეიტინგო', casual: 'ამხანაგური', tournament: 'სატურნირო' }

const PAGE = 50

/** Filters live in the URL (?pool=blitz&result=win&color=white&type=rated&opponent=<id>&vs=<handle>), so they can be linked. */
function readFilters(q: URLSearchParams) {
  const pick = <T extends string>(v: string | null, allowed: Record<T, string>) => ((v && v in allowed ? v : '') as T)
  return {
    pool: poolFromSlug(q.get('pool') ?? undefined),
    result: pick<Result>(q.get('result'), resultLabels),
    color: pick<Color>(q.get('color'), colorLabels),
    kind: pick<Kind>(q.get('type'), kindLabels),
    opponent: q.get('opponent') ?? '',
    vs: q.get('vs') ?? '',
  }
}

function toFilter(f: ReturnType<typeof readFilters>): GamesFilter {
  const out: GamesFilter = {}
  if (f.pool) out.rating_pool = poolShort(f.pool)
  if (f.result) out.outcome = f.result.toUpperCase() as GamesFilter['outcome']
  if (f.color) out.color = f.color.toUpperCase() as GamesFilter['color']
  if (f.kind === 'rated') out.rated = true
  if (f.kind === 'casual') out.rated = false
  if (f.kind === 'tournament') out.origin_type = 'TOURNAMENT'
  if (f.opponent) out.opponent_id = f.opponent
  return out
}

type Pager = { games: GameRow[]; ready: boolean; done: boolean; loadingMore: boolean; total?: number; more: () => void }

/**
 * useFilteredGames pages player.games with a filter. Projections filters and
 * counts (total); a Gateway older than 2026-12-13 ignores the filter, so the
 * rows are filtered here as well and the count falls back to the loaded ones.
 */
function useFilteredGames(reader: Reader, card: Card, filter: GamesFilter, enabled: boolean): Pager {
  const key = JSON.stringify(filter)
  const [state, setState] = useState<Omit<Pager, 'more'>>({ games: [], ready: false, done: false, loadingMore: false })
  const cursor = useRef('')
  const busy = useRef(false)
  const live = useRef(0)

  useEffect(() => {
    if (!enabled) return
    const run = ++live.current
    cursor.current = ''
    busy.current = true
    setState({ games: [], ready: false, done: false, loadingMore: false })
    reader
      .games(card, undefined, PAGE, filter)
      .then((p) => {
        if (run !== live.current) return
        cursor.current = p.next_cursor ?? ''
        setState({ games: p.games.filter((g) => matches(g, filter)), ready: true, done: !cursor.current, loadingMore: false, total: p.total ?? (p.games.length === 0 ? 0 : undefined) })
      })
      .catch(() => run === live.current && setState({ games: [], ready: true, done: true, loadingMore: false, total: 0 }))
      .finally(() => {
        busy.current = false
      })
    // The filter is compared by value (key).
  }, [reader, card, key, enabled])

  const more = useCallback(() => {
    if (busy.current || !cursor.current) return
    const run = live.current
    busy.current = true
    setState((s) => ({ ...s, loadingMore: true }))
    reader
      .games(card, cursor.current, PAGE, filter)
      .then((p) => {
        if (run !== live.current) return
        cursor.current = p.next_cursor ?? ''
        setState((s) => {
          const seen = new Set(s.games.map((g) => g.game_id))
          const add = p.games.filter((g) => !seen.has(g.game_id) && matches(g, filter))
          return { ...s, games: [...s.games, ...add], done: !cursor.current, loadingMore: false, total: p.total ?? s.total }
        })
      })
      .catch(() => run === live.current && setState((s) => ({ ...s, loadingMore: false })))
      .finally(() => {
        busy.current = false
      })
  }, [reader, card, key])

  return { ...state, more }
}

/**
 * GamesTab is the full game archive: pool tabs, result, colour and type
 * filters, the board view (final position per game) or the compact list,
 * and paging. Without a filter it shows the profile's own game list.
 */
export function GamesTab() {
  const p = useProfile()
  const { handle, title, card, reader } = p
  const [params, setParams] = useSearchParams()
  const f = readFilters(params)
  const filter = useMemo(() => toFilter(f), [f.pool, f.result, f.color, f.kind, f.opponent])
  const filtered = Object.keys(filter).length > 0
  const pager = useFilteredGames(reader, card, filter, filtered)
  const [view, setView] = useState<'boards' | 'list'>('boards')

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    if (k === 'opponent' && !v) next.delete('vs')
    setParams(next, { replace: true })
  }

  const games = filtered ? pager.games : p.games
  const ready = filtered ? pager.ready : p.gamesReady
  const done = filtered ? pager.done : p.allLoaded
  const loadingMore = filtered ? pager.loadingMore : p.loadingMore
  const more = filtered ? pager.more : () => void p.more()
  const total = filtered ? pager.total : Number(card.record?.games ?? 0)

  return (
    <section className="pf-section pf-archive">
      <div className="pf-archive-head">
        <div className="pf-subtabs" role="tablist">
          <button type="button" role="tab" aria-selected={!f.pool} className={`pf-subtab${!f.pool ? ' is-active' : ''}`} onClick={() => set('pool', '')}>ყველა</button>
          {POOLS.map((x) => (
            <button key={x} type="button" role="tab" aria-selected={f.pool === x} className={`pf-subtab${f.pool === x ? ' is-active' : ''}`} onClick={() => set('pool', poolSlug(x))}>
              {poolName[x]}
            </button>
          ))}
        </div>
      </div>
      <div className="pf-archive-sub">
        <div className="pf-archive-filters">
          <Dropdown label="შედეგი" value={f.result} labels={resultLabels} onChange={(v) => set('result', v)} />
          <Dropdown label="ფერი" value={f.color} labels={colorLabels} onChange={(v) => set('color', v)} />
          <Dropdown label="ტიპი" value={f.kind} labels={kindLabels} onChange={(v) => set('type', v)} />
          {f.opponent && (
            <button type="button" className="pf-chip" onClick={() => set('opponent', '')} title="ფილტრის მოხსნა">
              vs {f.vs || 'მეტოქე'} <span aria-hidden>×</span>
            </button>
          )}
          <span className="pf-archive-count">
            {total !== undefined ? `${total.toLocaleString('ka-GE')} პარტია` : `${games.length} ჩატვირთულ პარტიაში`}
          </span>
        </div>
        <div className="pf-archive-actions">
          <span className="pf-divider" />
          <button type="button" className={`pf-icon-btn${view === 'boards' ? ' is-on' : ''}`} aria-pressed={view === 'boards'} title="დაფებით" onClick={() => setView('boards')}>
            <IconBoard size={20} />
          </button>
          <button type="button" className={`pf-icon-btn${view === 'list' ? ' is-on' : ''}`} aria-pressed={view === 'list'} title="სიით" onClick={() => setView('list')}>
            <IconMenu size={20} />
          </button>
        </div>
      </div>

      {!ready ? (
        <p className="pf-empty">იტვირთება…</p>
      ) : games.length === 0 ? (
        <p className="pf-empty">{filtered ? 'ამ ფილტრით პარტია არ მოიძებნა.' : 'ჯერ პარტია არ არის.'}</p>
      ) : view === 'list' ? (
        <GameTable games={games} handle={handle} title={title} />
      ) : (
        <div className="pf-gb">
          {games.map((g) => <BoardRow key={g.game_id} g={g} handle={handle} title={title} />)}
        </div>
      )}

      {ready && !done && (
        <button type="button" className="pf-foot" disabled={loadingMore} onClick={more}>
          {loadingMore ? 'იტვირთება…' : 'მეტის ჩატვირთვა'} <span aria-hidden>›</span>
        </button>
      )}
    </section>
  )
}

function Dropdown<T extends string>({ label, value, labels, onChange }: { label: string; value: T; labels: Record<T, string>; onChange: (v: T) => void }) {
  return (
    <label className={`pf-dropdown${value ? ' is-set' : ''}`}>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {(Object.keys(labels) as T[]).map((r) => <option key={r} value={r}>{labels[r]}</option>)}
      </select>
    </label>
  )
}

function BoardRow({ g, handle, title }: { g: GameRow; handle: string; title: string }) {
  const pool: PoolId | undefined = poolOfGame(g)
  const tournament = g.origin_type === 'ORIGIN_TYPE_TOURNAMENT' || !!g.tournament_id
  const delta = g.rating?.display_rating ? Number(g.rating.display_delta ?? 0) : undefined
  return (
    <div className="pf-gb-row">
      <Link to={`/game/${g.game_id}/moves`} state={recordNames(g, handle)} className="pf-gb-preview" aria-label="პარტიის სვლები">
        <BoardThumb gameId={g.game_id} fen={g.final_fen} flip={g.color === 'COLOR_BLACK'} />
      </Link>
      <div className="pf-gb-icon" title={pool ? poolName[pool] : undefined}><PoolIcon pool={pool} size={24} /></div>
      <Players g={g} handle={handle} title={title} />
      <Score g={g} />
      <div className="is-center"><ReviewCell g={g} handle={handle} /></div>
      <span className="pf-date is-end">{shortDate(g.finished_at)}</span>
      <div className="pf-gb-foot">
        {g.ply !== undefined && <span>{moveCount(g.ply)} სვლა</span>}
        {terminations[g.termination] && <span>{terminations[g.termination]}</span>}
        <span>{g.rated ? 'სარეიტინგო' : 'ამხანაგური'}</span>
        {delta !== undefined && (
          <span className="pf-gb-rating">
            რეიტინგი {g.rating?.display_rating} <Delta value={delta} />
          </span>
        )}
        {tournament && (g.tournament_id ? <Link to={`/tournament/${g.tournament_id}`}>ტურნირი</Link> : <span>ტურნირი</span>)}
      </div>
    </div>
  )
}
