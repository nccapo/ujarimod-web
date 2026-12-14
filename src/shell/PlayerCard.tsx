import { Link } from 'react-router-dom'
import { DELETED_LABEL } from '../lib/deleted'
import { poolName, POOLS, ratingOf, type PoolId } from '../lib/profile'
import type { Card } from '../lib/reads'
import { score, useHeadToHead } from '../lib/useHeadToHead'
import { useReader } from '../lib/useReader'
import { useSession } from '../lib/session'
import { PoolIcon } from '../pages/profile/parts'
import { Avatar } from './Avatar'
import { IconFlag } from './icons'

/**
 * PlayerCard is the popover of an opponent's player bar: who they are,
 * their ratings, the viewer's score against them, the profile and a report
 * button. Fair Play takes a report only about a finished game, so the
 * button stays off (with blockedNote) until onReport is given.
 */
export function PlayerCard({ playerId, handle, card, onReport, blockedNote, onClose }: {
  playerId: string
  handle: string
  /** The player's card, when the page has read it (ratings). */
  card?: Card | null
  onReport?: () => void
  blockedNote?: string
  onClose: () => void
}) {
  const { me } = useSession()
  const reader = useReader()
  const h = useHeadToHead(reader, playerId, handle)
  const [mine, theirs] = h ? score(h.t) : [0, 0]
  const fmt = (n: number) => n.toLocaleString('ka-GE')

  return (
    <div className="pc">
      <div className="pc-head">
        <Avatar handle={handle} size={52} className="pc-avatar" />
        <div className="pc-who">
          {card?.player?.deleted ? (
            <span className="pc-name deleted-player">{DELETED_LABEL}</span>
          ) : (
            <>
              <span className="pc-name">{handle}</span>
              <Link to={`/player/${handle}`} className="pc-link" onClick={onClose}>პროფილის ნახვა <span aria-hidden>›</span></Link>
            </>
          )}
        </div>
      </div>

      <div className="pc-ratings">
        {POOLS.map((pool) => <PoolRating key={pool} pool={pool} card={card} />)}
      </div>

      <div className="pc-h2h">
        <div className="pc-h2h-label">ჩვენს შორის</div>
        {!h ? (
          <div className="pc-h2h-score is-loading" aria-label="იტვირთება">—</div>
        ) : h.t.games === 0 ? (
          <p className="pc-h2h-none">ჯერ ერთმანეთთან არ გითამაშიათ.</p>
        ) : (
          <>
            <div className="pc-h2h-score" aria-label={`${me?.handle ?? 'შენ'} ${fmt(mine)}, ${handle} ${fmt(theirs)}`}>
              <span className={mine > theirs ? 'is-ahead' : ''}>{fmt(mine)}</span>
              <i aria-hidden>–</i>
              <span className={theirs > mine ? 'is-ahead' : ''}>{fmt(theirs)}</span>
            </div>
            <div className="pc-h2h-sides" aria-hidden>
              <span>შენ</span>
              <span>{handle}</span>
            </div>
            <p className="pc-h2h-wdl">
              <span className="is-win">{h.t.wins} მოგება</span> · <span className="is-draw">{h.t.draws} ფრე</span> · <span className="is-loss">{h.t.losses} წაგება</span>
            </p>
            {!h.exact && <p className="pc-h2h-note">შენი ბოლო 100 პარტიიდან</p>}
          </>
        )}
      </div>

      <button type="button" className="sh-btn sh-btn-line sh-btn-block pc-report" disabled={!onReport} onClick={onReport}>
        <IconFlag size={18} /> საჩივარი
      </button>
      {!onReport && blockedNote && <p className="pc-blocked">{blockedNote}</p>}
    </div>
  )
}

function PoolRating({ pool, card }: { pool: PoolId; card?: Card | null }) {
  const r = ratingOf(card, pool)
  const unrated = !r || r.status === 'RATING_STATUS_UNRATED' || !r.display_rating
  const provisional = r?.status === 'RATING_STATUS_PROVISIONAL'
  return (
    <div className="pc-rating" title={poolName[pool]}>
      <PoolIcon pool={pool} size={16} />
      <span className="pc-rating-pool">{poolName[pool]}</span>
      <b>{card === undefined ? '…' : unrated ? '—' : `${r.display_rating}${provisional ? '?' : ''}`}</b>
    </div>
  )
}
