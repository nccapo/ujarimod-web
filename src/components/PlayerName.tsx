import { Link } from 'react-router-dom'
import { isDeleted, playerLabel, profilePath, type Who } from '../lib/deleted'

/**
 * PlayerName shows a player: a profile link, or the muted "deleted player"
 * label (never a link) for a closed account, or the fallback while the
 * handle is unknown.
 */
export function PlayerName({ p, fallback = '—', className, prefix = '', onClick }: {
  p: Who
  fallback?: string
  className?: string
  /** e.g. "@" before a handle (not before the deleted label). */
  prefix?: string
  onClick?: () => void
}) {
  if (isDeleted(p)) return <span className={`deleted-player${className ? ` ${className}` : ''}`}>{playerLabel(p)}</span>
  const to = profilePath(p)
  if (!to) return <span className={className ? `muted ${className}` : 'muted'}>{fallback}</span>
  return <Link to={to} className={className} onClick={onClick}>{prefix}{p!.handle}</Link>
}
