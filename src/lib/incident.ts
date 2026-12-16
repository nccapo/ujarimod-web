// Platform incidents (launch-scope OPEN-G01 proposal on the approved rule
// Q24): a Friendly game hit by an incident is aborted; a tournament game is
// paused with its position and clocks frozen and continues with the same
// times. Shapes as the Gateway relays them (proto ujr.game.v1).

import { staffReason } from './tournamentReason'

export const PausedText =
  'თამაში შეჩერებულია პლატფორმის ხარვეზის გამო — პოზიცია და საათი შენახულია, თამაში იმავე დროით გაგრძელდება.'

export type ControlledGame = {
  game_id: string
  tournament_id?: string
  white_player_id?: string
  black_player_id?: string
  status_before?: string
  status_after?: string
  ply?: number
  clocks?: { white_remaining_ms?: string; black_remaining_ms?: string }
}

export type IncidentGame = {
  game_id: string
  origin_type?: string
  status_before?: string
  action?: string
  tournament_id?: string
}

/** paused says a snapshot is a paused tournament game. */
export function paused(s: { status?: string } | null | undefined): boolean {
  return s?.status === 'GAME_STATUS_PAUSED'
}

export const gameStatusLabels: Record<string, string> = {
  GAME_STATUS_CREATED: 'შექმნილი',
  GAME_STATUS_ACTIVE: 'მიმდინარე',
  GAME_STATUS_PAUSED: 'შეჩერებული',
  GAME_STATUS_FINISHED: 'დასრულებული',
  GAME_STATUS_ABORTED: 'გაუქმებული',
}

export const incidentActionLabels: Record<string, string> = {
  INCIDENT_ACTION_ABORTED: 'გაუქმდა',
  INCIDENT_ACTION_LISTED: 'ტურნირის პარტია (არ შეცვლილა)',
  INCIDENT_ACTION_WOULD_ABORT: 'გაუქმდება',
}

/** summary counts games by the status they reached. */
export function summary(games: { status_after?: string; action?: string }[] | undefined): Record<string, number> {
  const out: Record<string, number> = {}
  for (const g of games ?? []) {
    const k = g.status_after ?? g.action ?? '?'
    out[k] = (out[k] ?? 0) + 1
  }
  return out
}

/**
 * holdText says a tournament is held, with its reason in Georgian (see
 * tournamentReason). The raw status_reason is shown apart, as detail.
 */
export function holdText(t: { status?: string; status_reason?: string } | undefined): string {
  if (t?.status !== 'TOURNAMENT_STATUS_ON_HOLD') return ''
  const r = staffReason(t)
  return r?.label ? `ტურნირი შეჩერებულია: ${r.label}` : 'ტურნირი შეჩერებულია.'
}
