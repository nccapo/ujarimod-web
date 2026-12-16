// Pure helpers for the admin panel (bible: admin-design-brief.md): the
// environment badge, the 48-hour verification deadline (sporting-rules.md §9,
// §11) and the Home counters. Times are shown in Asia/Tbilisi.

import { adminTournamentPath, tabs } from '../lib/tournament'

export type Tone = 'danger' | 'warning' | 'neutral'

export const TZ = 'Asia/Tbilisi'
export const ANSWER_WITHIN_MS = 48 * 3_600_000
export const WARN_UNDER_MS = 12 * 3_600_000

/** envName is the environment badge: dev locally, else the build's VITE_UJR_ENV, else production (the safe, loud default). */
export function envName(dev: boolean, configured: string | undefined): 'dev' | 'staging' | 'production' {
  if (configured === 'dev' || configured === 'staging' || configured === 'production') return configured
  return dev ? 'dev' : 'production'
}

/** remainingMs is the time left until a request's answer is due (negative once overdue). */
export function remainingMs(submittedAt: string, now: number): number {
  return Date.parse(submittedAt) + ANSWER_WITHIN_MS - now
}

export function tone(ms: number): Tone {
  return ms <= 0 ? 'danger' : ms < WARN_UNDER_MS ? 'warning' : 'neutral'
}

/** span prints a duration as "11 სთ 05 წთ" (minutes rounded down). */
export function span(ms: number): string {
  const minutes = Math.floor(Math.abs(ms) / 60_000)
  const h = Math.floor(minutes / 60)
  const m = String(minutes % 60).padStart(2, '0')
  return h > 0 ? `${h} სთ ${m} წთ` : `${minutes % 60} წთ`
}

export function deadlineLabel(ms: number): string {
  return ms <= 0 ? `ვადა გავიდა · ${span(ms)}` : `დარჩა ${span(ms)}`
}

export type VerificationSummary = { total: number; organizer: number; title: number; oldestRemaining: number | null }

export function summarizeVerifications(reqs: { kind: string; submitted_at: string }[], now: number): VerificationSummary {
  let oldest: number | null = null
  for (const r of reqs) {
    const left = remainingMs(r.submitted_at, now)
    if (!Number.isNaN(left) && (oldest === null || left < oldest)) oldest = left
  }
  return {
    total: reqs.length,
    organizer: reqs.filter((r) => r.kind === 'ORGANIZER').length,
    title: reqs.filter((r) => r.kind === 'TITLE').length,
    oldestRemaining: oldest,
  }
}

const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

/** sameTbilisiDay tells whether two instants fall on the same calendar day in Tbilisi. */
export function sameTbilisiDay(a: number, b: number): boolean {
  return day.format(a) === day.format(b)
}

type TournamentRow = { tournament_id: string; name: string; status: string; starts_at?: string }
export type TournamentSummary = { held: TournamentRow[]; running: number; today: TournamentRow[] }

export function summarizeTournaments(list: TournamentRow[], now: number): TournamentSummary {
  return {
    held: list.filter((t) => t.status === 'TOURNAMENT_STATUS_ON_HOLD'),
    running: list.filter((t) => t.status === 'TOURNAMENT_STATUS_RUNNING').length,
    today: list.filter((t) => t.starts_at && sameTbilisiDay(Date.parse(t.starts_at), now)),
  }
}

/** listTab is the tournament list tab that shows a status ("running" when none does). */
export function listTab(status: string): (typeof tabs)[number]['key'] {
  return tabs.find((t) => (t.statuses as readonly string[]).some((s) => `TOURNAMENT_STATUS_${s}` === status))?.key ?? 'running'
}

/**
 * counterTarget is where a Home tournament counter leads: the tournament's
 * own panel page when it counts exactly one, else the list on the tab that
 * holds them all (the running tab when they are spread over several).
 */
export function counterTarget(list: { tournament_id: string; status: string }[]): string {
  if (list.length === 1) return adminTournamentPath(list[0].tournament_id)
  const found = new Set(list.map((t) => listTab(t.status)))
  const tab = found.size === 1 ? [...found][0] : 'running'
  return tab === 'running' ? '/admin/tournaments' : `/admin/tournaments?tab=${tab}`
}

/** ago prints how long ago something happened ("6 სთ წინ"). */
export function ago(iso: string, now: number): string {
  return `${span(now - Date.parse(iso))} წინ`
}

// Browsers without Georgian locale data print English month names for
// 'ka-GE', so the month is spelled here and only the parts come from Intl.
const months = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ']
const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

const datedParts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** tbilisi prints an instant as "10 დეკ, 15:03" in Tbilisi time. */
export function tbilisi(ms: number): string {
  const p = Object.fromEntries(parts.formatToParts(ms).map((x) => [x.type, x.value]))
  return `${Number(p.day)} ${months[Number(p.month) - 1]}, ${p.hour}:${p.minute}`
}

/**
 * tbilisiDated prints an instant with its year, "10 დეკ 2026, 15:03" in
 * Tbilisi time: tournament dates, which are planned weeks ahead and stay
 * listed after the year ends.
 */
export function tbilisiDated(ms: number): string {
  const p = Object.fromEntries(datedParts.formatToParts(ms).map((x) => [x.type, x.value]))
  return `${Number(p.day)} ${months[Number(p.month) - 1]} ${p.year}, ${p.hour}:${p.minute}`
}

/** tournamentActions says which admin buttons a tournament offers; Tournament still decides. */
export function tournamentActions(status: string) {
  const held = status === 'TOURNAMENT_STATUS_ON_HOLD'
  return {
    hold: status === 'TOURNAMENT_STATUS_RUNNING',
    resume: held,
    cancel: held || status === 'TOURNAMENT_STATUS_REGISTRATION_OPEN' || status === 'TOURNAMENT_STATUS_REGISTRATION_CLOSED',
  }
}

/**
 * isParty says whether an admin is a party to a Fair Play case (accused or
 * reporter), so the page can explain before Fair Play answers RECUSED. A
 * sanctioned admin is also recused; the server checks that.
 */
export function isParty(adminId: string | undefined, c: { accused_id: string } | undefined, reports: { reporter_id: string }[] = []): boolean {
  if (!adminId || !c) return false
  return c.accused_id === adminId || reports.some((r) => r.reporter_id === adminId)
}
