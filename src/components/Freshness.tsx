import { ago, behind, lagMs, STALE_AFTER_MS, type Freshness, type Source } from '../lib/freshness'

/**
 * FreshnessNote warns when a read model's sources were last updated more
 * than 60 s ago (OPEN-V02 proposal), and more firmly when an owner already
 * knows a newer fact (ownerTime) the view does not show yet.
 */
export function FreshnessNote({ freshness, sources, owner }: { freshness?: Freshness; sources: Source[]; owner?: { source: Source; at?: string } }) {
  const now = Date.now()
  if (owner && behind(freshness, owner.source, owner.at, now)) {
    return <p className="notice stale" role="status">მონაცემები ჩამორჩება — ბოლო შედეგები ჯერ არ ჩანს. სცადე ცოტა ხანში.</p>
  }
  const lag = lagMs(freshness, sources, now)
  if (lag <= STALE_AFTER_MS) return null
  return <p className="muted small stale" role="status">ბოლო განახლება: {ago(lag)} — ახალი შედეგები შეიძლება ჯერ არ ჩანდეს.</p>
}
