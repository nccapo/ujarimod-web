// Small helpers shared by the game and profile pages.

export type Color = 'COLOR_WHITE' | 'COLOR_BLACK'

export type Snapshot = {
  game_id: string
  game_version: string
  status: string
  fen: string
  ply?: number
  side_to_move: Color
  clocks?: { white_remaining_ms?: string; black_remaining_ms?: string }
  open_draw_offer_id?: string
  // Who made the open draw offer (absent from older servers and when none is open).
  open_draw_offer_side?: Color | 'COLOR_UNSPECIFIED'
}

export const pools = [
  { initial_ms: 60_000, increment_ms: 0, category: 'Bullet' },
  { initial_ms: 60_000, increment_ms: 1_000, category: 'Bullet' },
  { initial_ms: 120_000, increment_ms: 1_000, category: 'Bullet' },
  { initial_ms: 180_000, increment_ms: 0, category: 'Blitz' },
  { initial_ms: 180_000, increment_ms: 2_000, category: 'Blitz' },
  { initial_ms: 300_000, increment_ms: 0, category: 'Blitz' },
  { initial_ms: 300_000, increment_ms: 3_000, category: 'Blitz' },
  { initial_ms: 600_000, increment_ms: 0, category: 'Rapid' },
  { initial_ms: 900_000, increment_ms: 10_000, category: 'Rapid' },
  { initial_ms: 1_800_000, increment_ms: 0, category: 'Rapid' },
] as const

export const poolLabel = (initialMs: number | string, incrementMs: number | string) =>
  `${Number(initialMs) / 60_000}+${Number(incrementMs) / 1000}`

export function formatClock(ms: number): string {
  const t = Math.max(0, ms)
  const m = Math.floor(t / 60_000)
  const s = Math.floor((t % 60_000) / 1000)
  if (t < 10_000) return `${m}:${String(s).padStart(2, '0')}.${Math.floor((t % 1000) / 100)}`
  return `${m}:${String(s).padStart(2, '0')}`
}

/** newer applies the Gateway's version rule: keep the highest game_version. */
export function newer(a: Snapshot | null, b: Snapshot | undefined): Snapshot | null {
  if (!b?.game_version) return a
  if (!a || BigInt(b.game_version) > BigInt(a.game_version)) return b
  return a
}
