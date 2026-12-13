import { IconSilhouette } from './icons'

// Players have no uploaded picture yet: an avatar is the handle's first
// letter on a colour picked from the handle, so a player always looks the
// same everywhere. No handle (unknown opponent) shows a silhouette.

const palette = [
  ['#7FA650', '#4E7837'],
  ['#5A9BD5', '#2F6AA3'],
  ['#E08A3C', '#A9561B'],
  ['#B57EDC', '#7A4AA6'],
  ['#E05D5D', '#A53434'],
  ['#3FB7A6', '#21796D'],
  ['#D9B44A', '#9C7A1B'],
  ['#8C9AAD', '#556273'],
]

export function hue(handle: string): string[] {
  let h = 0
  for (const ch of handle) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return palette[h % palette.length]
}

export function Avatar({ handle, size = 32, className = '' }: { handle?: string; size?: number; className?: string }) {
  if (!handle) return <IconSilhouette size={size} className={`sh-avatar ${className}`} />
  const [a, b] = hue(handle)
  return (
    <span
      className={`sh-avatar ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.5), background: `linear-gradient(160deg, ${a}, ${b})` }}
      aria-hidden
    >
      {handle.slice(0, 1).toUpperCase()}
    </span>
  )
}
