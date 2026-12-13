import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorCode } from '../../lib/gateway'
import { categories } from '../../lib/labels'
import { pieceUrl, usePieceSet } from '../../lib/pieces'
import { form, headToHead, opponents, POOLS, ratingOf, shortDate, streak, type Tally } from '../../lib/profile'
import type { GameRow } from '../../lib/reads'
import { useSession } from '../../lib/session'
import { Avatar } from '../../shell/Avatar'
import { IconBolt, IconMark, IconMedal, IconPodium } from '../../shell/icons'
import { GameTable, poolLink, RatingCard, SectionHead } from './parts'
import { useProfile } from './Profile'

export type Award = {
  tournament_id: string
  tournament_name?: string
  category?: string
  place?: number
  place_to?: number
  points?: number
  status?: string
  earned_at?: string
}

/** Overview is the profile's first tab: ratings and game history on the left, badges on the right. */
export function Overview() {
  const p = useProfile()
  const { card, handle, games, gamesReady, title } = p
  const total = Number(card.record?.games ?? 0)
  return (
    <div className="pf-layout">
      <div className="pf-col-main">
        <section className="pf-ratings">
          {POOLS.map((pool) => (
            <RatingCard key={pool} pool={pool} rating={ratingOf(card, pool)} to={poolLink(handle, pool)} />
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
        {p.signedIn && card.player.player_id && <Tournaments playerId={card.player.player_id} handle={handle} />}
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
  return (
    <section className="pf-badges">
      <Link to={`/player/${handle}/awards`} className="pf-badge">
        <IconPodium size={40} />
        <span className="pf-badge-about">
          <span className="pf-badge-name">{rank ? `#${rank.rank} Ranking-ში` : 'Ujarimod Ranking'}</span>
          <span className="pf-badge-extra">{rank ? `${rank.points ?? 0} ქულა` : 'ქულები ჯერ არ არის'}</span>
        </span>
      </Link>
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

/** HeadToHead is "Your games" against this player, from the viewer's latest 100 games. */
function HeadToHead({ theirId, theirHandle }: { theirId: string; theirHandle: string }) {
  const { me, gateway } = useSession()
  const [t, setT] = useState<Tally | null>(null)
  useEffect(() => {
    if (!me || !gateway) return
    let live = true
    void gateway
      .request({ type: 'player.games', player_id: me.account_id, limit: 50 })
      .then(async (r) => {
        if (errorCode(r)) return live && setT(null)
        let page = r.payload as { games?: GameRow[]; next_cursor?: string }
        let all = page.games ?? []
        if (page.next_cursor) {
          const r2 = await gateway.request({ type: 'player.games', player_id: me.account_id, limit: 50, cursor: page.next_cursor }).catch(() => null)
          if (r2 && !errorCode(r2)) {
            page = r2.payload as typeof page
            all = [...all, ...(page.games ?? [])]
          }
        }
        if (live) setT(headToHead(all, theirId, theirHandle))
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [me, gateway, theirId, theirHandle])
  if (!me || !t || t.games === 0) return null
  return (
    <section className="pf-section">
      <SectionHead title="თქვენი პარტიები" />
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
      <p className="pf-side-note">{t.games} პარტია · შენი ბოლო 100 პარტიიდან</p>
    </section>
  )
}

/** Tournaments are the Ranking awards (Rating's ranking.player), the club-list look. */
function Tournaments({ playerId, handle }: { playerId: string; handle: string }) {
  const { gateway } = useSession()
  const [awards, setAwards] = useState<Award[] | null>(null)
  useEffect(() => {
    if (!gateway) return
    let live = true
    void gateway
      .request({ type: 'ranking.player', player_id: playerId, include_history: true })
      .then((r) => live && setAwards(errorCode(r) ? [] : ((r.payload as { awards?: Award[] }).awards ?? [])))
      .catch(() => live && setAwards([]))
    return () => {
      live = false
    }
  }, [gateway, playerId])
  if (!awards || awards.length === 0) return null
  const unique = [...new Map(awards.map((a) => [a.tournament_id, a])).values()]
  return (
    <section className="pf-section">
      <SectionHead title="ტურნირები" count={unique.length} to={`/player/${handle}/awards`} />
      <div className="pf-list">
        {unique.slice(0, 3).map((a) => (
          <div className="pf-list-item" key={a.tournament_id}>
            <Link to={`/tournament/${a.tournament_id}`} className="pf-list-icon"><IconMedal size={36} /></Link>
            <div className="pf-list-info">
              <Link to={`/tournament/${a.tournament_id}`} className="pf-list-name">{a.tournament_name || 'ტურნირი'}</Link>
              <span className="pf-list-extra">
                {categories[a.category ?? ''] ?? ''}{a.place ? ` · ${a.place}${a.place_to && a.place_to !== a.place ? `–${a.place_to}` : ''} ადგილი` : ''} · {a.points ?? 0} ქულა
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
