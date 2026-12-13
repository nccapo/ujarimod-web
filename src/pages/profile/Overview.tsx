import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorCode } from '../../lib/gateway'
import { categories } from '../../lib/labels'
import { pieceUrl, usePieceSet } from '../../lib/pieces'
import { form, fromRecord, headToHead, lastChange, opponents, placeText, poolName, POOLS, ratingOf, shortDate, streak, tourLine, type PoolId, type Tally } from '../../lib/profile'
import { unsupported, type GameRow } from '../../lib/reads'
import { useSession } from '../../lib/session'
import { Avatar } from '../../shell/Avatar'
import { IconBolt, IconMark, IconMedal, IconPodium } from '../../shell/icons'
import { usePoolHistories } from './history'
import { GameTable, poolLink, PoolIcon, RatingCard, SectionHead } from './parts'
import { useProfile } from './Profile'


/** Overview is the profile's first tab: ratings and game history on the left, badges on the right. */
export function Overview() {
  const p = useProfile()
  const { card, handle, games, gamesReady, title, reader } = p
  const total = Number(card.record?.games ?? 0)
  const hist = usePoolHistories(reader, card, [...POOLS], 'all', 'DAY')
  return (
    <div className="pf-layout">
      <div className="pf-col-main">
        <section className="pf-ratings">
          {POOLS.map((pool) => (
            <RatingCard
              key={pool}
              pool={pool}
              rating={ratingOf(card, pool)}
              to={poolLink(handle, pool)}
              history={hist.points[pool]?.map((x) => x.display_rating)}
              delta={lastChange(games, pool)}
            />
          ))}
        </section>

        <section className="pf-section">
          <SectionHead title="პარტიების ისტორია" count={total} to={`/player/${handle}/games`} />
          {!gamesReady ? (
            <p className="pf-empty">იტვირთება…</p>
          ) : games.length === 0 ? (
            <p className="pf-empty">ჯერ პარტია არ არის.</p>
          ) : (
            <>
              <GameTable games={games.slice(0, 5)} handle={handle} title={title} />
              {total > 5 && (
                <Link to={`/player/${handle}/games`} className="pf-foot">
                  მეტის ნახვა <span aria-hidden>›</span>
                </Link>
              )}
            </>
          )}
        </section>
      </div>

      <aside className="pf-col-side">
        <Badges />
        {p.own && <ThemePreview />}
        {!p.own && p.signedIn && card.player.player_id && <HeadToHead theirId={card.player.player_id} theirHandle={handle} />}
        <RecentOpponents games={games} />
        <Tournaments />
      </aside>
    </div>
  )
}

/** Badges are the right column's top card: Ranking, verified title, streak, membership. */
function Badges() {
  const { card, title, own, games, handle } = useProfile()
  const { me } = useSession()
  const run = streak(games)
  const recent = form(games, 10)
  const rank = card.ranking
  // The highest peak across the pools (Rating keeps it per pool).
  const peak = (card.ratings ?? [])
    .filter((r) => Number(r.peak_display_rating ?? 0) > 0 && (POOLS as readonly string[]).includes(r.pool))
    .map((r) => ({ pool: r.pool as PoolId, rating: Number(r.peak_display_rating), at: r.peak_at }))
    .sort((a, b) => b.rating - a.rating)[0]
  return (
    <section className="pf-badges">
      <Link to={`/player/${handle}/awards`} className="pf-badge">
        <IconPodium size={40} />
        <span className="pf-badge-about">
          <span className="pf-badge-name">{rank ? `#${rank.rank} Ranking-ში` : 'Ujarimod Ranking'}</span>
          <span className="pf-badge-extra">{rank ? `${rank.points ?? 0} ქულა` : 'ქულები ჯერ არ არის'}</span>
        </span>
      </Link>
      {peak && (
        <Link to={poolLink(handle, peak.pool)} className="pf-badge">
          <PoolIcon pool={peak.pool} size={40} />
          <span className="pf-badge-about">
            <span className="pf-badge-name">საუკეთესო: {peak.rating}</span>
            <span className="pf-badge-extra">{poolName[peak.pool]}{peak.at ? ` · ${shortDate(peak.at)}` : ''}</span>
          </span>
        </Link>
      )}
      {title && (
        <div className="pf-badge">
          <span className="pf-title is-badge">{title}</span>
          <span className="pf-badge-about">
            <span className="pf-badge-name">FIDE ტიტული</span>
            <span className="pf-badge-extra">დადასტურებულია Ujarimod-ზე</span>
          </span>
        </div>
      )}
      {run && run.outcome === 'WIN' && run.length >= 2 && (
        <div className="pf-badge">
          <IconBolt size={32} />
          <span className="pf-badge-about">
            <span className="pf-badge-name">{run.length} მოგება ზედიზედ</span>
            <span className="pf-badge-extra">მიმდინარე სერია</span>
          </span>
        </div>
      )}
      {recent.length > 0 && (
        <div className="pf-badge">
          <span className="pf-form" aria-label="ბოლო შედეგები">
            {recent.map((r, i) => <i key={i} className={`is-${r}`} title={r === 'W' ? 'მოგება' : r === 'D' ? 'ფრე' : 'წაგება'} />)}
          </span>
          <span className="pf-badge-about">
            <span className="pf-badge-name">ფორმა</span>
            <span className="pf-badge-extra">ბოლო {recent.length} პარტია, ახალი მარცხნივ</span>
          </span>
        </div>
      )}
      {own && me?.created_at && (
        <div className="pf-badge">
          <IconMark size={40} />
          <span className="pf-badge-about">
            <span className="pf-badge-name">Ujarimod-ის წევრი</span>
            <span className="pf-badge-extra">{shortDate(me.created_at)}-დან</span>
          </span>
        </div>
      )}
    </section>
  )
}

/** ThemePreview shows the player's own board colours and piece set (a setting of this browser). */
function ThemePreview() {
  const { set } = usePieceSet()
  return (
    <section className="pf-theme" aria-label="შენი თემა">
      <div className="pf-theme-board" />
      <div className="pf-theme-pieces">
        {['bQ', 'bB', 'bP', 'wK', 'wN', 'wR'].map((c) => <img key={c} src={pieceUrl(set, c)} alt="" />)}
      </div>
      <p className="pf-theme-title">შენი თემა</p>
    </section>
  )
}

function RecentOpponents({ games }: { games: GameRow[] }) {
  const list = useMemo(() => opponents(games, 5), [games])
  if (list.length === 0) return null
  return (
    <section className="pf-section">
      <SectionHead title="ბოლო მეტოქეები" extra={<span className="pf-pill">{list.length}</span>} />
      <div className="pf-friends">
        {list.map((o) => (
          <Link key={o.handle} to={`/player/${o.handle}`} title={`${o.handle} · ${o.games} პარტია`} className="pf-friend">
            <Avatar handle={o.handle} size={48} />
          </Link>
        ))}
      </div>
    </section>
  )
}

type H2H = { t: Tally; exact: boolean; byPool: { pool: PoolId; t: Tally }[]; last?: string }

/**
 * HeadToHead is "Your games" against this player: Projections' exact record
 * between the two (player.head-to-head). A Gateway without that query gets
 * the count from the viewer's latest 100 games instead, and says so.
 */
function HeadToHead({ theirId, theirHandle }: { theirId: string; theirHandle: string }) {
  const { me, gateway } = useSession()
  const { reader } = useProfile()
  const [h, setH] = useState<H2H | null>(null)
  useEffect(() => {
    if (!me || !gateway) return
    let live = true
    const approximate = async (): Promise<H2H> => {
      const first = await gateway.request({ type: 'player.games', player_id: me.account_id, limit: 50 })
      if (errorCode(first)) return { t: { games: 0, wins: 0, draws: 0, losses: 0 }, exact: false, byPool: [] }
      let page = first.payload as { games?: GameRow[]; next_cursor?: string }
      let all = page.games ?? []
      if (page.next_cursor) {
        const r2 = await gateway.request({ type: 'player.games', player_id: me.account_id, limit: 50, cursor: page.next_cursor }).catch(() => null)
        if (r2 && !errorCode(r2)) {
          page = r2.payload as typeof page
          all = [...all, ...(page.games ?? [])]
        }
      }
      return { t: headToHead(all, theirId, theirHandle), exact: false, byPool: [] }
    }
    const exact = async (): Promise<H2H> => {
      const r = await reader.headToHead!(me.account_id, theirId)
      const byPool = (r.by_pool ?? [])
        .filter((x) => (POOLS as readonly string[]).includes(x.pool ?? ''))
        .map((x) => ({ pool: x.pool as PoolId, t: fromRecord(x) }))
      return { t: fromRecord(r.record), exact: true, byPool, last: r.last_game_at }
    }
    void (reader.headToHead ? exact().catch((e) => (unsupported(e) ? approximate() : Promise.reject(e))) : approximate())
      .then((v) => live && setH(v))
      .catch(() => live && setH(null))
    return () => {
      live = false
    }
  }, [me, gateway, reader, theirId, theirHandle])
  if (!me || !h || h.t.games === 0) return null
  const { t } = h
  return (
    <section className="pf-section">
      <SectionHead title="თქვენი პარტიები" count={t.games} />
      <div className="pf-h2h">
        <Link to={`/player/${me.handle}`} className="pf-h2h-side">
          <Avatar handle={me.handle} size={64} />
          <span className="pf-h2h-name">{me.handle}</span>
          <b>{t.wins + t.draws / 2}</b>
        </Link>
        <span className="pf-h2h-vs">vs</span>
        <div className="pf-h2h-side">
          <Avatar handle={theirHandle} size={64} />
          <span className="pf-h2h-name">{theirHandle}</span>
          <b>{t.losses + t.draws / 2}</b>
        </div>
      </div>
      <p className="pf-h2h-wdl">
        <span className="is-win">{t.wins} მოგება</span> · <span className="is-draw">{t.draws} ფრე</span> · <span className="is-loss">{t.losses} წაგება</span>
      </p>
      {h.byPool.length > 1 && (
        <div className="pf-h2h-pools">
          {h.byPool.map((x) => (
            <span key={x.pool} title={`${x.t.wins}–${x.t.draws}–${x.t.losses}`}>
              <PoolIcon pool={x.pool} size={16} /> {x.t.wins + x.t.draws / 2}–{x.t.losses + x.t.draws / 2}
            </span>
          ))}
        </div>
      )}
      <p className="pf-side-note">
        {h.exact ? (h.last ? `ბოლო პარტია ${shortDate(h.last)}` : '') : 'შენი ბოლო 100 პარტიიდან'}
      </p>
      <Link to={`/player/${theirHandle}/games?opponent=${encodeURIComponent(me.account_id)}&vs=${encodeURIComponent(me.handle)}`} className="pf-foot">
        პარტიების ნახვა <span aria-hidden>›</span>
      </Link>
    </section>
  )
}

type TourItem = { id: string; name: string; extra: string }

/**
 * Tournaments is the right column's list of the player's latest tournaments
 * (Tournament's player history, also signed out): the club-list look. A
 * Gateway without that query gets the Ranking awards instead (signed in).
 */
function Tournaments() {
  const { card, handle, reader, signedIn } = useProfile()
  const [items, setItems] = useState<TourItem[] | null>(null)
  useEffect(() => {
    let live = true
    const fromAwards = async (): Promise<TourItem[]> => {
      if (!signedIn) return []
      const r = await reader.playerRanking(card, true)
      const unique = [...new Map((r.awards ?? []).map((a) => [a.tournament_id, a])).values()]
      return unique.map((a) => ({
        id: a.tournament_id,
        name: a.tournament_name || 'ტურნირი',
        extra: `${categories[a.category ?? ''] ?? ''}${a.place ? ` · ${placeText(a.place, a.place_to)} ადგილი` : ''} · ${a.points ?? 0} ქულა`,
      }))
    }
    void reader
      .tournaments(card, undefined, 3)
      .then((p) => p.tournaments.map((t) => ({ id: t.tournament_id, name: t.name || 'ტურნირი', extra: tourLine(t, false) })))
      .catch((e) => (unsupported(e) ? fromAwards() : []))
      .then((v) => live && setItems(v))
      .catch(() => live && setItems([]))
    return () => {
      live = false
    }
  }, [reader, card, signedIn])
  if (!items || items.length === 0) return null
  return (
    <section className="pf-section">
      <SectionHead title="ტურნირები" to={`/player/${handle}/awards`} />
      <div className="pf-list">
        {items.slice(0, 3).map((a) => (
          <div className="pf-list-item" key={a.id}>
            <Link to={`/tournament/${a.id}`} className="pf-list-icon"><IconMedal size={36} /></Link>
            <div className="pf-list-info">
              <Link to={`/tournament/${a.id}`} className="pf-list-name">{a.name}</Link>
              <span className="pf-list-extra">{a.extra}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
