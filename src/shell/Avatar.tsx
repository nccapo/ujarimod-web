import { IconSilhouette } from './icons'

// Players have no uploaded picture yet: an avatar is the handle's first
// letter on a rounded tile whose warm colour is picked from the handle, so
// a player always looks the same everywhere. The signed-in player's own
// avatar is gold. No handle (unknown opponent) shows a silhouette.

const palette = [
  ['#4A3B28', '#E9C98F'],
  ['#3B4630', '#C9DDA8'],
  ['#4B3330', '#EDB9A9'],
  ['#2F3F45', '#B5D3DD'],
  ['#45374A', '#D9C2E2'],
  ['#4A4127', '#E8D79A'],
  ['#3A3631', '#D8CFC0'],
  ['#4A3424', '#E6B98F'],
]

export function hue(handle: string): string[] {
  let h = 0
  for (const ch of handle) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return palette[h % palette.length]
}

export function Avatar({ handle, size = 32, className = '', me = false, src }: { handle?: string; size?: number; className?: string; me?: boolean; src?: string }) {
  // A bot has a picture of its own.
  if (src) return <img src={src} alt="" width={size} height={size} className={`sh-avatar is-img ${className}`} style={{ width: size, height: size }} />
  if (!handle) return <IconSilhouette size={size} className={`sh-avatar ${className}`} />
  const [bg, ink] = me ? ['var(--sh-gold, #E2B35E)', 'var(--sh-on-gold, #16130E)'] : hue(handle)
  return (
    <span
      className={`sh-avatar ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.44), background: bg, color: ink }}
      aria-hidden
    >
      {handle.slice(0, 1).toUpperCase()}
    </span>
  )
}
