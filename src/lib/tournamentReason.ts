// What a player is told about a held or cancelled tournament. Tournament
// sends status_reason as free English text meant for operators (proto
// ujr.tournament.v1 Tournament.status_reason has no structured code), so the
// player pages never show it: the reasons the service writes are recognised
// here and told in plain Georgian, and anything else (an admin's own hold or
// cancel text, a reason added later) gets a generic sentence.
//
// The texts the Tournament service writes (ujarimod-tournament, 2026-12-16):
//   ON_HOLD   "round N: no valid pairing"                     scheduler.go, dutch.go
//             "round N: pairing input rejected: …"            dutch.go
//             "start: player ratings unavailable after …"     dutch.go
//             "start: no rating pool for time control …"      dutch.go
//             "games paused: <Game's pause reason>"           resilience.go
//             <the admin's own reason, 1–500 characters>      resilience.go (hold.v1)
//   CANCELLED "fewer than N players[ when registration closed]" scheduler.go
//             "cancelled by the organizer"                    challengers.go (no reason given)
//             <the admin's or Organizer's own reason>         commands.go, challengers.go

export type ReasonKind =
  | 'no_pairing'
  | 'pairing_error'
  | 'start_ratings'
  | 'start_setup'
  | 'games_paused'
  | 'held'
  | 'too_few_players'
  | 'organizer_cancelled'
  | 'cancelled'

export type PlayerReason = {
  kind: ReasonKind
  /** The Georgian sentence shown to players. */
  text: string
  /** label is the short Georgian reason for staff and the Organizer's table (no advice to wait). */
  label: string
  /**
   * gamesPaused says the tournament's games stand still with their clocks
   * (a platform failure, or an admin's hold, which pauses them through Game).
   * A pairing or start hold only stops the next round: no game is running.
   */
  gamesPaused: boolean
}

const checking = 'ადმინისტრაცია ამოწმებს.'

const held = (raw: string): PlayerReason => {
  if (/^round \d+: no valid pairing\b/.test(raw))
    return { kind: 'no_pairing', text: `შემდეგი ტურის დაწყვილება ვერ მოხერხდა — ${checking}`, label: 'შემდეგი ტურის დაწყვილება ვერ მოხერხდა', gamesPaused: false }
  if (/^round \d+: pairing input rejected\b/.test(raw))
    return { kind: 'pairing_error', text: `შემდეგი ტურის დაწყვილებისას ტექნიკური შეცდომა მოხდა — ${checking}`, label: 'დაწყვილების ტექნიკური შეცდომა', gamesPaused: false }
  if (/^start: player ratings unavailable\b/.test(raw))
    return { kind: 'start_ratings', text: `ტურნირის დაწყება შეფერხდა: მოთამაშეების რეიტინგი დროებით მიუწვდომელია — ${checking}`, label: 'დაწყება შეფერხდა: რეიტინგები მიუწვდომელია', gamesPaused: false }
  if (/^start: /.test(raw))
    return { kind: 'start_setup', text: `ტურნირის დაწყება ტექნიკური მიზეზით შეფერხდა — ${checking}`, label: 'დაწყება ტექნიკური მიზეზით შეფერხდა', gamesPaused: false }
  if (/^games paused: /.test(raw))
    return { kind: 'games_paused', text: `ტურნირი შეჩერებულია პლატფორმის ხარვეზის გამო — ${checking}`, label: 'პარტიები შეჩერდა პლატფორმის ხარვეზის გამო', gamesPaused: true }
  return { kind: 'held', text: `ტურნირი დროებით შეჩერებულია — ${checking}`, label: 'ადმინისტრაციამ შეაჩერა', gamesPaused: true }
}

const cancelled = (raw: string): PlayerReason => {
  const few = /^fewer than (\d+) players\b/.exec(raw)
  if (few) return { kind: 'too_few_players', text: `ტურნირი გაუქმდა: საკმარისი მონაწილე არ დარეგისტრირდა (საჭირო იყო მინიმუმ ${few[1]}).`, label: `ცოტა მონაწილე (საჭირო იყო მინ. ${few[1]})`, gamesPaused: false }
  if (raw === 'cancelled by the organizer') return { kind: 'organizer_cancelled', text: 'ტურნირი ორგანიზატორმა გააუქმა.', label: 'ორგანიზატორმა გააუქმა', gamesPaused: false }
  // Free text: an admin's or the Organizer's own words, which staff read raw.
  return { kind: 'cancelled', text: 'ტურნირი გაუქმდა.', label: '', gamesPaused: false }
}

/** playerReason is a held or cancelled tournament's reason for players; null for any other status. */
export function playerReason(t: { status?: string; status_reason?: string } | undefined): PlayerReason | null {
  const raw = (t?.status_reason ?? '').trim()
  if (t?.status === 'TOURNAMENT_STATUS_ON_HOLD') return held(raw)
  if (t?.status === 'TOURNAMENT_STATUS_CANCELLED') return cancelled(raw)
  return null
}

/** holdNotice is the tournament page's banner for a held tournament: why, and what it means for the player's games. */
export function holdNotice(t: { status?: string; status_reason?: string } | undefined): string {
  const r = t?.status === 'TOURNAMENT_STATUS_ON_HOLD' ? playerReason(t) : null
  if (!r) return ''
  if (r.gamesPaused) return `${r.text} მიმდინარე პარტიები შეჩერებულია და გაგრძელდება იმავე პოზიციით და დროით.`
  // Held before round 1: a resume goes back to REGISTRATION_CLOSED, which
  // Notification does not announce, so no notice is promised here.
  if (r.kind === 'start_ratings' || r.kind === 'start_setup') return `${r.text} პირველი ტური ჯერ არ დაწყებულა.`
  // ON_HOLD → RUNNING is announced to accepted participants (TOURNAMENT_RESUMED).
  return `${r.text} ახლა პარტია არ მიმდინარეობს; მონაწილეები შეტყობინებას მიიღებენ, როცა ტურნირი გაგრძელდება.`
}

/** StaffReason is a held or cancelled tournament's reason on the admin pages: the Georgian label, and the text Tournament wrote. */
export type StaffReason = PlayerReason & { raw: string }

/**
 * staffReason gives the admin pages both readings of status_reason: the
 * same mapping players get (as a short label) and the raw operator text as
 * secondary detail, since staff may need the exact words (an admin's own
 * hold reason, the round number, the error). null for any other status.
 */
export function staffReason(t: { status?: string; status_reason?: string } | undefined): StaffReason | null {
  const r = playerReason(t)
  return r ? { ...r, raw: (t?.status_reason ?? '').trim() } : null
}
