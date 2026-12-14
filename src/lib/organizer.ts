// Challengers and Organizers over the Gateway (sporting-rules.md §9;
// launch-scope.md OPEN-T02/T06 proposals): message builders, Tbilisi time
// and the client-side pre-checks. The server decides; these only explain.

import type { Tournament } from './tournament'

/** Asia/Tbilisi is UTC+4 all year (no daylight saving). */
const tbilisiOffsetMs = 4 * 3600_000

export const challengerRules = { seats: 20, minimum: 10, minRounds: 3, maxRounds: 9, minLeadHours: 3, maxLeadDays: 60, cancelHours: 2 }

/** tbilisiToISO turns a datetime-local value read as Tbilisi time into a UTC ISO string. */
export function tbilisiToISO(local: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local)
  if (!m) return ''
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - tbilisiOffsetMs
  return new Date(utc).toISOString()
}

/** isoToTbilisi is the datetime-local value (YYYY-MM-DDTHH:mm) of an instant in Tbilisi. */
export function isoToTbilisi(iso: string | Date): string {
  const t = new Date(typeof iso === 'string' ? iso : iso.getTime()).getTime() + tbilisiOffsetMs
  return new Date(t).toISOString().slice(0, 16)
}

/** formatTbilisi shows an instant as Tbilisi date and time. */
export function formatTbilisi(iso?: string): string {
  if (!iso) return '—'
  return isoToTbilisi(iso).replace('T', ' ')
}

/** tbilisiWeek is the Monday (YYYY-MM-DD) of the Monday-to-Sunday Tbilisi week of an instant. */
export function tbilisiWeek(iso: string | Date): string {
  const local = new Date(new Date(typeof iso === 'string' ? iso : iso.getTime()).getTime() + tbilisiOffsetMs)
  const day = (local.getUTCDay() + 6) % 7 // Monday = 0
  local.setUTCDate(local.getUTCDate() - day)
  return local.toISOString().slice(0, 10)
}

/** startProblems lists why a start (Tbilisi datetime-local) would be refused; empty when fine. */
export function startProblems(local: string, usedWeeks: string[], now = new Date()): string[] {
  const iso = tbilisiToISO(local)
  if (!iso) return ['მიუთითე დაწყების დრო.']
  const out: string[] = []
  const at = new Date(iso).getTime()
  if (at < now.getTime() + challengerRules.minLeadHours * 3600_000) out.push('დაწყება მინიმუმ 3 საათით გვიან უნდა იყოს.')
  if (at > now.getTime() + challengerRules.maxLeadDays * 86_400_000) out.push('დაწყება 60 დღეზე შორს ვერ იქნება.')
  if (local.slice(5, 10) === '02-29') out.push('29 თებერვალს ტურნირები არ ტარდება.')
  if (usedWeeks.includes(tbilisiWeek(iso))) out.push('ამ კვირაში (ორშაბათი–კვირა) Challenger უკვე გაქვს — გაუქმებულიც ითვლება.')
  return out
}

/** canCancel: only before registration closes and at least 2 hours before the start. */
export function canCancel(t: Pick<Tournament, 'status' | 'starts_at'>, now = new Date()): boolean {
  if (t.status !== 'TOURNAMENT_STATUS_REGISTRATION_OPEN' || !t.starts_at) return false
  return new Date(t.starts_at).getTime() - now.getTime() >= challengerRules.cancelHours * 3600_000
}

export function createChallengerMsg(f: { name: string; initial_ms: number; increment_ms: number; rounds: number; startLocal: string }) {
  return {
    type: 'tournament.create-challenger',
    name: f.name.trim(),
    pool: { initial_ms: f.initial_ms, increment_ms: f.increment_ms },
    rounds: f.rounds,
    starts_at: tbilisiToISO(f.startLocal),
  }
}

export const cancelChallengerMsg = (t: Pick<Tournament, 'tournament_id' | 'version'>, reason: string) => ({
  type: 'tournament.cancel-challenger',
  tournament_id: t.tournament_id,
  expected_version: t.version,
  reason: reason.trim(),
})

export const blockEntrantMsg = (playerId: string, handle: string) => ({ type: 'tournament.block-entrant', player_id: playerId, handle })
export const unblockEntrantMsg = (playerId: string) => ({ type: 'tournament.unblock-entrant', player_id: playerId })

export type Block = { player_id: string; handle: string; blocked_at?: string; closed?: boolean; organizer_id?: string }
export type MyChallengers = { tournaments?: Tournament[]; used_weeks?: string[] }

const failures: Record<string, string> = {
  ERROR_CODE_WEEKLY_LIMIT: 'ამ კვირაში (ორშაბათი–კვირა) Challenger უკვე გაქვს — გაუქმებულიც ითვლება.',
  ERROR_CODE_TOO_LATE: 'გაუქმება შესაძლებელია მხოლოდ დაწყებამდე 2 საათით ადრე.',
  ERROR_CODE_INVALID_ARGUMENT: 'მონაცემები არასწორია (სახელი, დრო, ტურები ან კონტროლი).',
  ERROR_CODE_VERSION_CONFLICT: 'ტურნირი შეიცვალა — განაახლე გვერდი.',
  ERROR_CODE_INVALID_STATE: 'ტურნირის ახლანდელ მდგომარეობაში ეს ვერ მოხერხდება.',
  ERROR_CODE_NOT_FOUND: 'ვერ მოიძებნა.',
  ERROR_CODE_FORBIDDEN: 'ამის უფლება არ გაქვს.',
  FORBIDDEN: 'ორგანიზატორის სტატუსი საჭიროა (ან განაახლე სესია).',
  ERROR_CODE_OVERLOADED: 'სერვერი გადატვირთულია, სცადე მოგვიანებით.',
  OVERLOADED: 'სერვერი გადატვირთულია, სცადე მოგვიანებით.',
  DEPENDENCY_UNAVAILABLE: 'ტურნირები დროებით მიუწვდომელია.',
}
export const organizerFailure = (c: string) => failures[c] ?? `შეცდომა: ${c}`
