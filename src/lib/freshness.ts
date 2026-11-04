// OPEN-V02 (proposal): every Projections reply carries, per source, the time
// of the newest event it applied; the UI warns when that lags more than
// 60 s. A quiet platform also has an old watermark (no new events), so the
// warning says only what is known: the last update is that old and newer
// results may not show yet.

export type Freshness = {
  identity_through?: string
  game_through?: string
  rating_through?: string
  ranking_through?: string
}

export type Source = keyof Freshness

export const STALE_AFTER_MS = 60_000

/**
 * lagMs is how long ago the oldest of the given sources was updated, or 0
 * when none has a watermark yet (an empty projection is not stale).
 */
export function lagMs(f: Freshness | undefined, sources: Source[], now = Date.now()): number {
  let oldest = Infinity
  for (const s of sources) {
    const t = f?.[s] ? Date.parse(f[s]!) : NaN
    if (!Number.isNaN(t)) oldest = Math.min(oldest, t)
  }
  return oldest === Infinity ? 0 : Math.max(0, now - oldest)
}

/**
 * behind reports a known gap: an owner already holds a fact newer than the
 * source's watermark (for example Game's finished_at of a game not yet in
 * the player's list), and that gap is over the budget.
 */
export function behind(f: Freshness | undefined, source: Source, ownerTime: string | undefined, now = Date.now()): boolean {
  if (!ownerTime) return false
  const owner = Date.parse(ownerTime)
  const through = f?.[source] ? Date.parse(f[source]!) : 0
  return owner > through && now - owner > STALE_AFTER_MS
}

/** ago is a short Georgian "N minutes ago". */
export function ago(ms: number): string {
  const m = Math.round(ms / 60_000)
  if (m < 60) return `${Math.max(1, m)} წუთის წინ`
  const h = Math.round(m / 60)
  if (h < 48) return `${h} საათის წინ`
  return `${Math.round(h / 24)} დღის წინ`
}
