// "Deleted player" (OPEN-I05, owner decision 2026-12-14): a closed account
// keeps its id as the key of games, ratings and standings, but its handle
// and display name are erased. Projections rows carry `deleted: true`,
// Matchmaking and Tournament block rows `closed: true`; Identity's admin
// rows `closed: true`. Every place that shows a player renders the same
// muted label instead of a handle, and never links to a profile.

export const DELETED_LABEL = 'წაშლილი მოთამაშე'

/** Who is any row that names a player. */
export type Who = { player_id?: string; account_id?: string; handle?: string; display_name?: string; deleted?: boolean; closed?: boolean } | null | undefined

/** isDeleted says the row is a closed account. */
export function isDeleted(p: Who): boolean {
  return !!p && (p.deleted === true || p.closed === true)
}

/**
 * playerLabel is the text to show for a player: the deleted label, the
 * handle, or the fallback while the handle is unknown.
 */
export function playerLabel(p: Who, fallback = '—'): string {
  if (isDeleted(p)) return DELETED_LABEL
  return p?.handle || fallback
}

/** profilePath is the profile link of a player, or null (deleted, or no handle yet). */
export function profilePath(p: Who): string | null {
  if (isDeleted(p) || !p?.handle) return null
  return `/player/${encodeURIComponent(p.handle)}`
}

/** UUID_RE matches an account id (handles never contain '-'). */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** RecordNames are the two names a move-list link carries (router state) for a signed-out page. */
export type RecordNames = { white?: string; black?: string }

/** recordNames builds them from a profile's game row: the profile owner's handle and the opponent. */
export function recordNames(g: { color?: string; opponent?: Who }, handle?: string): RecordNames {
  const them = g.opponent ? playerLabel(g.opponent, '') : ''
  const mine = handle ?? ''
  const white = g.color === 'COLOR_WHITE' ? mine : them
  const black = g.color === 'COLOR_WHITE' ? them : mine
  return { ...(white ? { white } : {}), ...(black ? { black } : {}) }
}
