// The admin tournament list's Challenger filter (bible: admin-design-brief.md
// §5, "Organizers' Challengers under a separate filter"). tournament.list
// takes only statuses and a limit of at most 50, newest start first, with no
// category or Organizer filter and no cursor (ujr.tournament.v1 ListQuery),
// so the filter runs in the browser over the rows of one tab: when a tab
// returns the full 50, older tournaments of the chosen kind may be missing.

import type { Tournament } from './tournament'

/** ListLimit is Tournament's bound on tournament.list (MaxListLimit). */
export const ListLimit = 50

export const kinds = [
  { key: 'all', label: 'ყველა' },
  { key: 'main', label: 'მთავარი ტურნირები' },
  { key: 'challenger', label: 'Challenger' },
] as const

export type Kind = (typeof kinds)[number]['key']

/** kindOf reads the ?kind= value; anything unknown is "all". */
export const kindOf = (v: string | null): Kind => kinds.find((k) => k.key === v)?.key ?? 'all'

/**
 * isChallenger: an Organizer's Challenger. The category says it; organizer_id
 * is set only on a Challenger, so either is enough.
 */
export function isChallenger(t: Pick<Tournament, 'category' | 'organizer_id'>): boolean {
  return t.category === 'TOURNAMENT_CATEGORY_CHALLENGER' || !!t.organizer_id
}

/** filterByKind keeps the tournaments of one kind, in the list's order. */
export function filterByKind<T extends Pick<Tournament, 'category' | 'organizer_id'>>(list: T[], kind: Kind): T[] {
  if (kind === 'all') return list
  return list.filter((t) => isChallenger(t) === (kind === 'challenger'))
}

/**
 * mayBeIncomplete says the tab hit the server's limit, so older tournaments
 * (of any kind) may not have been returned.
 */
export const mayBeIncomplete = (received: number, limit = ListLimit) => received >= limit
