// Tournament shapes as the Gateway relays them (proto ujr.tournament.v1,
// protojson names, 64-bit numbers as strings) and small pure helpers for
// the tournament pages.

import type { Color } from './chess'

export type Tournament = {
  tournament_id: string
  version: string
  name: string
  status: string
  time_control?: { initial_ms?: string; increment_ms?: string }
  rounds: number
  round_pause_ms?: string
  starts_at?: string
  registration_closes_at?: string
  current_round?: number
  accepted_entries?: number
  status_reason?: string
  category?: string
  series_id?: string
  completed_at?: string
  /** Set for a Challenger: the Organizer's account id. */
  organizer_id?: string
  /** Seats; 0 or absent means no cap. */
  max_entries?: number
  min_entries?: number
  /** "ujr-swiss-v1" or "ujr-dutch-v1" (FIDE Dutch, rating seeding), fixed at creation. */
  pairing_engine?: string
}
/** seed_rating: the pool rating used for seeding under ujr-dutch-v1 (0/absent under v1). */
export type Entry = { player_id: string; status: string; pairing_number?: number; version?: string; seed_rating?: number }
export type Round = { number: number; status: string; starts_at?: string; closed_at?: string }
export type Pairing = {
  pairing_id: string
  round: number
  board: number
  white_player_id: string
  black_player_id?: string
  game_id?: string
  result: string
  /** The result before the first correction (unset while never corrected). */
  original_result?: string
  /** An admin corrected the result (standings only; the game record and ratings are untouched). */
  corrected?: boolean
  correction_reason?: string
}
export type Standing = {
  rank: number
  rank_to?: number
  player_id: string
  points_half?: number
  buchholz_cut1_half?: number
  buchholz_half?: number
  wins?: number
  games_played?: number
  withdrawn?: boolean
  disqualified?: boolean
}
export type Standings = { after_round?: number; final?: boolean; rows?: Standing[] }
export type Assignment = { tournament_id: string; round: number; pairing_id: string; game_id?: string; opponent_id?: string; color: string }

/** The list page's tabs and the statuses each one asks tournament.list for. */
export const tabs = [
  { key: 'open', label: 'რეგისტრაცია ღიაა', statuses: ['REGISTRATION_OPEN'] },
  { key: 'upcoming', label: 'მალე დაიწყება', statuses: ['REGISTRATION_CLOSED'] },
  { key: 'running', label: 'მიმდინარე', statuses: ['RUNNING', 'ON_HOLD'] },
  { key: 'finished', label: 'დასრულებული', statuses: ['COMPLETED', 'CANCELLED'] },
] as const

export const statusLabels: Record<string, string> = {
  TOURNAMENT_STATUS_REGISTRATION_OPEN: 'რეგისტრაცია ღიაა',
  TOURNAMENT_STATUS_REGISTRATION_CLOSED: 'რეგისტრაცია დახურულია',
  TOURNAMENT_STATUS_RUNNING: 'მიმდინარეობს',
  TOURNAMENT_STATUS_ON_HOLD: 'შეჩერებულია',
  TOURNAMENT_STATUS_COMPLETED: 'დასრულდა',
  TOURNAMENT_STATUS_CANCELLED: 'გაუქმდა',
}

export const roundLabels: Record<string, string> = {
  ROUND_STATUS_PLANNED: 'დაგეგმილი',
  ROUND_STATUS_RUNNING: 'მიმდინარე',
  ROUND_STATUS_CLOSED: 'დასრულებული',
}

/** points formats half points (1 point = 2) the way a crosstable shows them. */
export function points(half = 0): string {
  const whole = Math.floor(half / 2)
  if (half % 2 === 0) return String(whole)
  return whole === 0 ? '½' : `${whole}½`
}

/** place is a shared place as "3–4", or a single one as "3". */
export function place(s: Pick<Standing, 'rank' | 'rank_to'>): string {
  return s.rank_to && s.rank_to !== s.rank ? `${s.rank}–${s.rank_to}` : String(s.rank)
}

/** score is a pairing's result as a board score; pending is empty. */
export function score(result: string): string {
  switch (result) {
    case 'PAIRING_RESULT_WHITE_WIN':
      return '1–0'
    case 'PAIRING_RESULT_BLACK_WIN':
      return '0–1'
    case 'PAIRING_RESULT_DRAW':
      return '½–½'
    case 'PAIRING_RESULT_BYE':
      return 'თავისუფალი'
    case 'PAIRING_RESULT_NO_GAME':
      return 'არ შედგა'
  }
  return ''
}

/** seat turns an assignment's colour ("WHITE", "BLACK", "BYE") into the board's. */
export function seat(a: Assignment): { color: Color | ''; opponent: string } {
  const color = a.color === 'WHITE' ? 'COLOR_WHITE' : a.color === 'BLACK' ? 'COLOR_BLACK' : ''
  return { color, opponent: a.opponent_id ?? '' }
}

/** playable keeps the assignments that already have a game to open. */
export function playable(list: Assignment[] | undefined): Assignment[] {
  return (list ?? []).filter((a) => a.game_id && a.color !== 'BYE')
}

/**
 * actions says which buttons the tournament page offers; the server still
 * decides (REGISTRATION_CLOSED, NOT_REGISTERED, …).
 */
export function actions(t: Pick<Tournament, 'status'>, mine: Pick<Entry, 'status'> | undefined) {
  const accepted = mine?.status === 'ENTRY_STATUS_ACCEPTED'
  const over = t.status === 'TOURNAMENT_STATUS_COMPLETED' || t.status === 'TOURNAMENT_STATUS_CANCELLED'
  return {
    register: !accepted && t.status === 'TOURNAMENT_STATUS_REGISTRATION_OPEN' && mine?.status !== 'ENTRY_STATUS_DISQUALIFIED',
    withdraw: accepted && !over,
  }
}

const decided = ['PAIRING_RESULT_WHITE_WIN', 'PAIRING_RESULT_BLACK_WIN', 'PAIRING_RESULT_DRAW']
const correctableStatus = ['TOURNAMENT_STATUS_RUNNING', 'TOURNAMENT_STATUS_ON_HOLD', 'TOURNAMENT_STATUS_COMPLETED']

/** correctable says an admin may correct a pairing's result: a played result (not pending, bye or no game) in a running, held or completed tournament. */
export function correctable(t: Pick<Tournament, 'status'>, p: Pick<Pairing, 'result' | 'black_player_id'>): boolean {
  return correctableStatus.includes(t.status) && !!p.black_player_id && decided.includes(p.result)
}

/** reinstatable says an admin may undo a disqualification of this entry. */
export function reinstatable(t: Pick<Tournament, 'status'>, e: Pick<Entry, 'status'>): boolean {
  return correctableStatus.includes(t.status) && e.status === 'ENTRY_STATUS_DISQUALIFIED'
}

/** CorrectedResult is what tournament.correct-result takes. */
export type CorrectedResult = 'WHITE_WIN' | 'BLACK_WIN' | 'DRAW'

/** resultChoices are the results an admin can pick instead of the current one. */
export function resultChoices(current: string): CorrectedResult[] {
  return (['WHITE_WIN', 'BLACK_WIN', 'DRAW'] as const).filter((r) => `PAIRING_RESULT_${r}` !== current)
}

/** engineLabel names a tournament's pairing engine. */
export function engineLabel(engine?: string): string {
  return engine === 'ujr-dutch-v1' ? 'შვეიცარიული სისტემა (FIDE ჰოლანდიური)' : 'შვეიცარიული სისტემა'
}

/** Detail is tournament.get's reply. */
export type Detail = { tournament?: Tournament; rounds?: Round[]; entries?: Entry[]; my_entry?: Entry }
/** RoundPairings is tournament.pairings' reply: one round and its boards. */
export type RoundPairings = { round?: Round; pairings?: Pairing[] }

const failures: Record<string, string> = {
  ERROR_CODE_REGISTRATION_CLOSED: 'რეგისტრაცია უკვე დახურულია.',
  ERROR_CODE_NOT_REGISTERED: 'ამ ტურნირზე დარეგისტრირებული არ ხარ.',
  ERROR_CODE_INVALID_STATE: 'ტურნირის ახლანდელ მდგომარეობაში ეს ვერ მოხერხდება.',
  ERROR_CODE_PLAYER_RESTRICTED: 'Fair Play-ის გადაწყვეტილებით ტურნირებში მონაწილეობა შეზღუდული გაქვს.',
  ERROR_CODE_FORBIDDEN: 'ამის უფლება არ გაქვს.',
  ERROR_CODE_FULL: 'ყველა ადგილი დაკავებულია.',
  // Neutral on purpose: a player blocked by the Organizer is not told (Q31).
  ERROR_CODE_ENTRY_REFUSED: 'ამ ტურნირზე რეგისტრაცია შეუძლებელია.',
  FORBIDDEN: 'ამის უფლება არ გაქვს.',
  ERROR_CODE_INVALID_ARGUMENT: 'მონაცემები არასწორია (დრო, ტურები, კონტროლი, კატეგორია ან სერია).',
  ERROR_CODE_NOT_FOUND: 'ტურნირი ვერ მოიძებნა.',
  ERROR_CODE_DEPENDENCY_UNAVAILABLE: 'ტურნირები დროებით მიუწვდომელია, სცადე მოგვიანებით.',
  DEPENDENCY_UNAVAILABLE: 'ტურნირები დროებით მიუწვდომელია, სცადე მოგვიანებით.',
  ERROR_CODE_OVERLOADED: 'სერვერი გადატვირთულია, სცადე მოგვიანებით.',
  ERROR_CODE_VERSION_CONFLICT: 'ტურნირი ამასობაში შეიცვალა — ნაჩვენებია ახალი მდგომარეობა, სცადე თავიდან.',
  VERSION_CONFLICT: 'ტურნირი ამასობაში შეიცვალა — ნაჩვენებია ახალი მდგომარეობა, შეამოწმე და სცადე თავიდან.',
  INVALID_STATE: 'ტურნირის ან წყვილის ახლანდელ მდგომარეობაში ეს ვერ მოხერხდება.',
  NOT_REGISTERED: 'ეს მოთამაშე ტურნირის შემადგენლობაში არ არის.',
  NOT_FOUND: 'ტურნირი ან წყვილი ვერ მოიძებნა.',
  INVALID_ARGUMENT: 'მონაცემები არასწორია — მიზეზი სავალდებულოა (მაქს. 500 სიმბოლო).',
  OVERLOADED: 'სერვერი გადატვირთულია, სცადე მოგვიანებით.',
}

/** failure is the Georgian message of a Tournament error code. */
export const failure = (c: string) => failures[c] ?? `შეცდომა: ${c}`

/** live says a tournament can still change on its own, so its page re-reads it. */
export function live(status: string): boolean {
  return ['', 'TOURNAMENT_STATUS_REGISTRATION_OPEN', 'TOURNAMENT_STATUS_REGISTRATION_CLOSED', 'TOURNAMENT_STATUS_RUNNING', 'TOURNAMENT_STATUS_ON_HOLD'].includes(status)
}

/** byPairingNumber orders entries by pairing number; entries without one go last, in their order. */
export function byPairingNumber<E extends Pick<Entry, 'pairing_number'>>(entries: E[] | undefined): E[] {
  return [...(entries ?? [])].sort((a, b) => (a.pairing_number || 1e9) - (b.pairing_number || 1e9))
}

// ---- admin commands (shared by the public page's link target and the panel) ----

/** MaxReason is Tournament's bound on an admin reason (hold, cancel, reinstate, correct-result). */
export const MaxReason = 500

/** reasonOK checks an admin reason the way Tournament does: required, at most 500 characters. */
export function reasonOK(reason: string): boolean {
  const n = [...reason.trim()].length
  return n > 0 && n <= MaxReason
}

export type ControlType = 'tournament.hold' | 'tournament.resume' | 'tournament.cancel'

/** needsReason: tournament.resume takes no reason (proto ResumeRequest has none). */
export const needsReason = (type: ControlType) => type !== 'tournament.resume'

/** controlMessage is the hold, resume or cancel command for the version the admin saw. */
export function controlMessage(t: Pick<Tournament, 'tournament_id' | 'version'>, type: ControlType, reason: string) {
  return { type, tournament_id: t.tournament_id, expected_version: t.version, ...(needsReason(type) ? { reason: reason.trim() } : {}) }
}

/** Fix is an admin correction: undo a disqualification, or correct a played pairing's result. */
export type Fix = { kind: 'reinstate'; playerId: string } | { kind: 'result'; pairing: Pairing }

/** fixMessage is tournament.reinstate or tournament.correct-result for the version the admin saw. */
export function fixMessage(t: Pick<Tournament, 'tournament_id'>, version: string, fix: Fix, reason: string, result: CorrectedResult | '') {
  const base = { tournament_id: t.tournament_id, expected_version: version, reason: reason.trim() }
  return fix.kind === 'reinstate'
    ? { type: 'tournament.reinstate', ...base, player_id: fix.playerId }
    : { type: 'tournament.correct-result', ...base, pairing_id: fix.pairing.pairing_id, result }
}

/**
 * removable says the panel offers Fair Play's live removal for this entry:
 * an accepted player of a running or held tournament. Fair Play asks
 * Tournament before it decides, so the server still has the last word.
 */
export function removable(t: Pick<Tournament, 'status'>, e: Pick<Entry, 'status'>): boolean {
  return (t.status === 'TOURNAMENT_STATUS_RUNNING' || t.status === 'TOURNAMENT_STATUS_ON_HOLD') && e.status === 'ENTRY_STATUS_ACCEPTED'
}

/** removeLiveMessage is Fair Play's live removal (fairplay.remove-live; rationale ≤ 2000). */
export function removeLiveMessage(tournamentId: string, playerId: string, rationale: string) {
  return { type: 'fairplay.remove-live', tournament_id: tournamentId.trim(), player_id: playerId.trim(), rationale: rationale.trim() }
}

/** adminTournamentPath is the panel page of a tournament. */
export const adminTournamentPath = (id: string) => `/admin/tournaments/${encodeURIComponent(id)}`

/** entryStatusLabels name an entry's status in the admin's participant list. */
export const entryStatusLabels: Record<string, string> = {
  ENTRY_STATUS_REQUESTED: 'მოთხოვნილი',
  ENTRY_STATUS_ACCEPTED: 'მონაწილე',
  ENTRY_STATUS_WAITLISTED: 'მოლოდინში',
  ENTRY_STATUS_REJECTED: 'უარყოფილი',
  ENTRY_STATUS_CHECKED_IN: 'დადასტურებული',
  ENTRY_STATUS_WITHDRAWN: 'დატოვა',
  ENTRY_STATUS_DISQUALIFIED: 'დისკვალიფიცირებული',
}

/** shownRounds are the rounds whose pairings can be opened (a planned round has none yet). */
export function shownRounds(rounds: Round[] | undefined): Round[] {
  return (rounds ?? []).filter((r) => r.status !== 'ROUND_STATUS_PLANNED')
}
