import { useId, type ReactElement, type ReactNode, type SVGProps } from 'react'

// Ujarimod's own illustrated icon set for the player shell: drawn here as
// SVG (no third-party artwork). Colour icons use per-instance gradient ids
// (useId), so many copies can share a page. Size is set by the caller
// (CSS width/height or the size prop); every icon draws on a 48×48 grid.

type P = SVGProps<SVGSVGElement> & { size?: number }

function Svg({ size = 24, children, ...rest }: P & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden focusable="false" {...rest}>
      {children}
    </svg>
  )
}

const useIds = (n: number) => {
  const base = useId().replace(/:/g, '')
  return Array.from({ length: n }, (_, i) => `${base}g${i}`)
}

/** Brand mark: a knight's head on a green shield-like tile. */
export function IconMark(p: P) {
  const [a, b] = useIds(2)
  return (
    <Svg {...p}>
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9BD05F" />
          <stop offset="1" stopColor="#5D9948" />
        </linearGradient>
        <linearGradient id={b} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#E3EED8" />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="42" height="42" rx="11" fill={`url(#${a})`} />
      <rect x="3" y="3" width="42" height="21" rx="11" fill="#fff" opacity=".12" />
      <path
        fill={`url(#${b})`}
        d="M15.5 38.5h19.5c.2-5.6-1.6-10-4.4-13.6 1.6.2 3 1 4 2.2l2.6-2.2c-.4-5.4-3.9-10-9.2-11.9l-1.5-3.5-2.2 3c-5.2 1.1-8.8 5.2-9.7 10.5l3.4 1.8 3.7-2.3c.6 3.7-1.6 7-4.6 10.3-1.2 1.4-1.7 3.4-1.6 5.7Z"
      />
      <circle cx="26.3" cy="18.2" r="1.6" fill="#3D6B2E" />
    </Svg>
  )
}

/** Play: a cream pawn with a green swoosh. */
export function IconPlay(p: P) {
  const [a, b] = useIds(2)
  return (
    <Svg {...p}>
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFF9EC" />
          <stop offset="1" stopColor="#D8C6A2" />
        </linearGradient>
        <linearGradient id={b} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#9BD05F" />
          <stop offset="1" stopColor="#5D9948" />
        </linearGradient>
      </defs>
      <path d="M5 30c5-12 18-19 33-17" stroke={`url(#${b})`} strokeWidth="5" strokeLinecap="round" fill="none" />
      <circle cx="24" cy="14.5" r="6.5" fill={`url(#${a})`} stroke="#7A6247" strokeWidth="1.4" />
      <path d="M17.5 23.5h13l-1.6 3.2c2.6 3.2 3.6 6.6 3.6 10.3h-17c0-3.7 1-7.1 3.6-10.3Z" fill={`url(#${a})`} stroke="#7A6247" strokeWidth="1.4" strokeLinejoin="round" />
      <rect x="12" y="37" width="24" height="6" rx="2.5" fill={`url(#${a})`} stroke="#7A6247" strokeWidth="1.4" />
      <path d="M20.5 11.5a4 4 0 0 1 3.5-2" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </Svg>
  )
}

/** Online play: a yellow lightning bolt. */
export function IconBolt(p: P) {
  const [a] = useIds(1)
  return (
    <Svg {...p}>
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE066" />
          <stop offset="1" stopColor="#F59F00" />
        </linearGradient>
      </defs>
      <path d="M28.5 3 9 27.5h12.5L17 45l22-26.5H26L28.5 3Z" fill={`url(#${a})`} stroke="#C77700" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M26 8.5 14.5 23" stroke="#FFF6C9" strokeWidth="2" strokeLinecap="round" />
    </Svg>
  )
}

/** Tournaments: a gold medal on a green ribbon. */
export function IconMedal(p: P) {
  const [a, b] = useIds(2)
  return (
    <Svg {...p}>
      <defs>
        <radialGradient id={a} cx=".38" cy=".32" r=".75">
          <stop offset="0" stopColor="#FFF3A8" />
          <stop offset=".55" stopColor="#F7C531" />
          <stop offset="1" stopColor="#C98A0C" />
        </radialGradient>
        <linearGradient id={b} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7CC35A" />
          <stop offset="1" stopColor="#3F7F2E" />
        </linearGradient>
      </defs>
      <path d="M13 3h8l5 15h-8Z" fill={`url(#${b})`} />
      <path d="M35 3h-8l-5 15h8Z" fill="#2F6A22" />
      <circle cx="24" cy="30" r="13" fill={`url(#${a})`} stroke="#B07A08" strokeWidth="1.5" />
      <circle cx="24" cy="30" r="8.5" fill="none" stroke="#C98A0C" strokeWidth="1.5" opacity=".7" />
      <path d="M24 24.5l1.7 3.5 3.8.5-2.8 2.6.7 3.8-3.4-1.8-3.4 1.8.7-3.8-2.8-2.6 3.8-.5Z" fill="#FFF7C2" />
    </Svg>
  )
}

/** Ranking: three blue bars. */
export function IconBars(p: P) {
  const [a, b] = useIds(2)
  return (
    <Svg {...p}>
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6CC6FF" />
          <stop offset="1" stopColor="#2A7FD4" />
        </linearGradient>
        <linearGradient id={b} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4BA3F0" />
          <stop offset="1" stopColor="#1E5FA8" />
        </linearGradient>
      </defs>
      <rect x="6" y="26" width="10" height="17" rx="2.5" fill={`url(#${b})`} />
      <rect x="19" y="16" width="10" height="27" rx="2.5" fill={`url(#${a})`} />
      <rect x="32" y="5" width="10" height="38" rx="2.5" fill={`url(#${a})`} />
      <rect x="21" y="18" width="2.5" height="10" rx="1.2" fill="#fff" opacity=".45" />
      <rect x="34" y="7" width="2.5" height="12" rx="1.2" fill="#fff" opacity=".45" />
    </Svg>
  )
}

/** Leaderboard: a three-step podium. */
export function IconPodium(p: P) {
  const [a, b, c] = useIds(3)
  return (
    <Svg {...p}>
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE27A" />
          <stop offset="1" stopColor="#E0A214" />
        </linearGradient>
        <linearGradient id={b} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F1F4F8" />
          <stop offset="1" stopColor="#A9B4C2" />
        </linearGradient>
        <linearGradient id={c} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F2B07A" />
          <stop offset="1" stopColor="#B86A2E" />
        </linearGradient>
      </defs>
      <rect x="17" y="14" width="14" height="30" rx="2" fill={`url(#${a})`} />
      <rect x="3" y="23" width="14" height="21" rx="2" fill={`url(#${b})`} />
      <rect x="31" y="29" width="14" height="15" rx="2" fill={`url(#${c})`} />
      <text x="24" y="27" textAnchor="middle" fontSize="11" fontWeight="800" fill="#8A5A00" fontFamily="system-ui">1</text>
      <text x="10" y="35" textAnchor="middle" fontSize="9" fontWeight="800" fill="#566273" fontFamily="system-ui">2</text>
      <text x="38" y="40" textAnchor="middle" fontSize="9" fontWeight="800" fill="#6E3A12" fontFamily="system-ui">3</text>
      <path d="M24 3.5l1.6 3.2 3.5.5-2.5 2.4.6 3.5-3.2-1.7-3.2 1.7.6-3.5-2.5-2.4 3.5-.5Z" fill="#FFD43B" />
    </Svg>
  )
}

/** Players / community: two people. */
export function IconPeople(p: P) {
  return (
    <Svg {...p}>
      <circle cx="31" cy="15" r="7" fill="#F2C9A0" />
      <path d="M31 8c-4 0-7 2.6-7 6 2-1.6 5-2 8-2 2 0 4 .6 6 2 0-3.4-3-6-7-6Z" fill="#C7864B" />
      <path d="M19 43c0-8 5-13 12-13s12 5 12 13Z" fill="#F08C3A" />
      <circle cx="17" cy="19" r="7.5" fill="#8C5A3C" />
      <path d="M9.5 18c0-4.6 3.4-7.5 7.5-7.5s7.5 2.9 7.5 7.5c-2-2-5-2.6-7.5-2.6S11.5 16 9.5 18Z" fill="#2B1B12" />
      <path d="M4 45c0-8.6 5.6-14 13-14s13 5.4 13 14Z" fill="#3E86D6" />
      <path d="M13 31.6 17 36l4-4.4" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
    </Svg>
  )
}

/** Game history: a wooden box of pieces. */
export function IconHistory(p: P) {
  const [a] = useIds(1)
  return (
    <Svg {...p}>
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F3C36F" />
          <stop offset="1" stopColor="#C68A2E" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="13" r="4" fill="#FAF3E3" stroke="#6B5537" strokeWidth="1.2" />
      <path d="M12.5 26c.5-4 1.5-6.5 3.5-8 2 1.5 3 4 3.5 8Z" fill="#FAF3E3" stroke="#6B5537" strokeWidth="1.2" />
      <circle cx="31" cy="11" r="4" fill="#3A3633" />
      <path d="M27.5 26c.5-5 1.5-8.5 3.5-10.5 2 2 3 5.5 3.5 10.5Z" fill="#3A3633" />
      <path d="M5 22h38l-3 21H8Z" fill={`url(#${a})`} stroke="#9A6620" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M5 22h38v5H5Z" fill="#FFE1A3" opacity=".55" />
      <g fill="#9A6620" opacity=".55">
        <rect x="11" y="30" width="5" height="5" />
        <rect x="21" y="30" width="5" height="5" />
        <rect x="31" y="30" width="5" height="5" />
        <rect x="16" y="35" width="5" height="5" />
        <rect x="26" y="35" width="5" height="5" />
      </g>
    </Svg>
  )
}

/** Verification: a blue shield with a check. */
export function IconShield(p: P) {
  const [a] = useIds(1)
  return (
    <Svg {...p}>
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6CC6FF" />
          <stop offset="1" stopColor="#2462B8" />
        </linearGradient>
      </defs>
      <path d="M24 3 40 9v13c0 11-7 18.5-16 23-9-4.5-16-12-16-23V9Z" fill={`url(#${a})`} />
      <path d="M24 3v42c-9-4.5-16-12-16-23V9Z" fill="#fff" opacity=".12" />
      <path d="m16 24 6 6 11-12" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}

/** Rules and pages: an open book. */
export function IconBook(p: P) {
  return (
    <Svg {...p}>
      <path d="M24 12c-5-4-12-5-19-4v30c7-1 14 0 19 4Z" fill="#E8EEF6" />
      <path d="M24 12c5-4 12-5 19-4v30c-7-1-14 0-19 4Z" fill="#C9D6E6" />
      <path d="M24 12v30" stroke="#8A9BB0" strokeWidth="1.5" />
      <path d="M9 15c4-.4 8 .2 11 2M9 21c4-.4 8 .2 11 2M9 27c4-.4 8 .2 11 2" stroke="#9FB0C4" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M33 4v14l3-2.4 3 2.4V4Z" fill="#E5534B" />
    </Svg>
  )
}

/** Fair Play: a balance. */
export function IconScales(p: P) {
  const [a] = useIds(1)
  return (
    <Svg {...p}>
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE27A" />
          <stop offset="1" stopColor="#D79A10" />
        </linearGradient>
      </defs>
      <path d="M24 6v34M10 12h28" stroke={`url(#${a})`} strokeWidth="3.5" strokeLinecap="round" />
      <path d="M15 42h18" stroke="#D79A10" strokeWidth="4" strokeLinecap="round" />
      <path d="M10 12 4 26h12Z M38 12l-6 14h12Z" fill="none" stroke="#C9A24A" strokeWidth="1.4" />
      <path d="M3.5 26h13a6.5 6.5 0 0 1-13 0Z M31.5 26h13a6.5 6.5 0 0 1-13 0Z" fill={`url(#${a})`} />
      <circle cx="24" cy="6" r="3" fill="#FFE27A" />
    </Svg>
  )
}

/** Organizer: a clipboard. */
export function IconClipboard(p: P) {
  return (
    <Svg {...p}>
      <rect x="8" y="7" width="32" height="38" rx="4" fill="#C68A2E" />
      <rect x="12" y="11" width="24" height="30" rx="2" fill="#FBF7EE" />
      <rect x="17" y="4" width="14" height="8" rx="2.5" fill="#8C96A3" />
      <path d="m16 21 3 3 5-6M16 31l3 3 5-6" stroke="#5D9948" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M27 22h6M27 32h6" stroke="#9AA4B1" strokeWidth="2.4" strokeLinecap="round" />
    </Svg>
  )
}

/** Admin: a key. */
export function IconKey(p: P) {
  const [a] = useIds(1)
  return (
    <Svg {...p}>
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFE27A" />
          <stop offset="1" stopColor="#C98A0C" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="18" r="11" fill={`url(#${a})`} />
      <circle cx="13" cy="15" r="3.5" fill="#5B4206" opacity=".75" />
      <path d="m23 25 18 18M33 35l4-4M37 39l4-4" stroke="#C98A0C" strokeWidth="5" strokeLinecap="round" />
    </Svg>
  )
}

/** Bullet: an orange rocket-shaped bullet. */
export function IconBullet(p: P) {
  const [a] = useIds(1)
  return (
    <Svg {...p}>
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFC078" />
          <stop offset="1" stopColor="#E8590C" />
        </linearGradient>
      </defs>
      <path d="M42 6c-11 0-20 5-26 14l12 12c9-6 14-15 14-26Z" fill={`url(#${a})`} />
      <circle cx="31" cy="17" r="4" fill="#FFF4E6" stroke="#C2410C" strokeWidth="1.5" />
      <path d="M16 20 7 21l-3 6 9 1ZM28 32l-1 9-6 3-1-9Z" fill="#F08C00" />
      <path d="M13 31c-4 1-6 4-7 11 7-1 10-3 11-7Z" fill="#FFD43B" />
    </Svg>
  )
}

/** Rapid: a green stopwatch. */
export function IconStopwatch(p: P) {
  const [a] = useIds(1)
  return (
    <Svg {...p}>
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9BD05F" />
          <stop offset="1" stopColor="#4E8A3A" />
        </linearGradient>
      </defs>
      <rect x="19" y="2" width="10" height="6" rx="2" fill="#4E8A3A" />
      <circle cx="24" cy="27" r="17" fill={`url(#${a})`} />
      <circle cx="24" cy="27" r="12.5" fill="#F4FBEA" />
      <path d="M24 27V18" stroke="#3D6B2E" strokeWidth="3" strokeLinecap="round" />
      <path d="m36 12 3-3" stroke="#4E8A3A" strokeWidth="4" strokeLinecap="round" />
      <circle cx="24" cy="27" r="2.2" fill="#3D6B2E" />
    </Svg>
  )
}

/** Recent: a green circular arrow. */
export function IconRecent(p: P) {
  return (
    <Svg {...p}>
      <path d="M8.5 24A15.5 15.5 0 1 0 13 13" stroke="#81B64C" strokeWidth="4.5" fill="none" strokeLinecap="round" />
      <path d="M5 8.5v9.5h9.5" stroke="#81B64C" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M24 15v10l6 4" stroke="#81B64C" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}

// Monochrome line icons: they take currentColor.

export function IconDots(p: P) {
  return (
    <Svg {...p}>
      <circle cx="10" cy="24" r="4" fill="currentColor" />
      <circle cx="24" cy="24" r="4" fill="currentColor" />
      <circle cx="38" cy="24" r="4" fill="currentColor" />
    </Svg>
  )
}

export function IconSearch(p: P) {
  return (
    <Svg {...p}>
      <circle cx="21" cy="21" r="13" stroke="currentColor" strokeWidth="4.5" fill="none" />
      <path d="m31 31 10 10" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    </Svg>
  )
}

export function IconBell(p: P) {
  return (
    <Svg {...p}>
      <path d="M24 5c-7.5 0-12.5 5.6-12.5 13v8.5L7 33.5V36h34v-2.5l-4.5-7V18C36.5 10.6 31.5 5 24 5Z" fill="currentColor" />
      <path d="M18.5 39a5.5 5.5 0 0 0 11 0Z" fill="currentColor" />
    </Svg>
  )
}

export function IconGear(p: P) {
  return (
    <Svg {...p}>
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M20.5 3h7l1.2 5.4c1.4.5 2.7 1.2 3.9 2.2l5.2-1.8 3.5 6-4.1 3.7c.3 1.5.3 3 0 4.4l4.1 3.7-3.5 6-5.2-1.8c-1.2 1-2.5 1.7-3.9 2.2L27.5 38h-7l-1.2-5.4c-1.4-.5-2.7-1.2-3.9-2.2l-5.2 1.8-3.5-6 4.1-3.7c-.3-1.5-.3-3 0-4.4L6.7 14.4l3.5-6 5.2 1.8c1.2-1 2.5-1.7 3.9-2.2ZM24 27.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z"
        transform="translate(0 3.5)"
      />
    </Svg>
  )
}

export function IconFriends(p: P) {
  return (
    <Svg {...p}>
      <circle cx="19" cy="15" r="8" fill="currentColor" />
      <path d="M4 41c0-9 6.5-15 15-15s15 6 15 15Z" fill="currentColor" />
      <circle cx="33" cy="13" r="6" fill="currentColor" opacity=".7" />
      <path d="M36 39h9c0-7-4.5-12-11-12.5 2.8 3 4.6 7.3 4.6 12.5Z" fill="currentColor" opacity=".7" />
    </Svg>
  )
}

export function IconSignal(p: P) {
  return (
    <Svg {...p}>
      <rect x="6" y="30" width="7" height="12" rx="2" fill="currentColor" />
      <rect x="20.5" y="20" width="7" height="22" rx="2" fill="currentColor" />
      <rect x="35" y="8" width="7" height="34" rx="2" fill="currentColor" />
    </Svg>
  )
}

export function IconChevron(p: P) {
  return (
    <Svg {...p}>
      <path d="m12 18 12 12 12-12" stroke="currentColor" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}

export function IconBack(p: P) {
  return (
    <Svg {...p}>
      <path d="M30 10 16 24l14 14" stroke="currentColor" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}

export function IconClose(p: P) {
  return (
    <Svg {...p}>
      <path d="m12 12 24 24M36 12 12 36" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    </Svg>
  )
}

export function IconMenu(p: P) {
  return (
    <Svg {...p}>
      <path d="M7 12h34M7 24h34M7 36h34" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    </Svg>
  )
}

export function IconPlus(p: P) {
  return (
    <Svg {...p}>
      <rect x="5" y="5" width="38" height="38" rx="6" fill="currentColor" />
      <path d="M24 14v20M14 24h20" stroke="var(--plus-ink, #1d232c)" strokeWidth="5" strokeLinecap="round" />
    </Svg>
  )
}

export function IconBoard(p: P) {
  return (
    <Svg {...p}>
      <rect x="5" y="5" width="38" height="38" rx="5" fill="none" stroke="currentColor" strokeWidth="3.5" />
      <path fill="currentColor" d="M5 5h9.5v9.5H5zM24 5h9.5v9.5H24zM14.5 14.5H24V24h-9.5zM33.5 14.5H43V24h-9.5zM5 24h9.5v9.5H5zM24 24h9.5v9.5H24zM14.5 33.5H24V43h-9.5zM33.5 33.5H43V43h-9.5z" />
    </Svg>
  )
}

export function IconFlag(p: P) {
  return (
    <Svg {...p}>
      <path d="M10 44V5" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M12 6h26l-6 8.5 6 8.5H12Z" fill="currentColor" />
    </Svg>
  )
}

export function IconHalf(p: P) {
  return (
    <Svg {...p}>
      <text x="24" y="39" textAnchor="middle" fontSize="42" fontWeight="800" fill="currentColor" fontFamily="system-ui">½</text>
    </Svg>
  )
}

export function IconFlip(p: P) {
  return (
    <Svg {...p}>
      <path d="M14 6v32M14 38l-7-7M14 38l7-7M34 42V10M34 10l-7 7M34 10l7 7" stroke="currentColor" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}

export function IconLogout(p: P) {
  return (
    <Svg {...p}>
      <path d="M20 8H10v32h10" stroke="currentColor" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M22 24h20M34 15l9 9-9 9" stroke="currentColor" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}

/** The silhouette shown while the opponent is unknown. */
export function IconSilhouette(p: P) {
  return (
    <Svg {...p}>
      <rect width="48" height="48" fill="#3C3A37" />
      <circle cx="24" cy="19" r="9" fill="#1F1E1C" />
      <path d="M7 48c1-11 8-17 17-17s16 6 17 17Z" fill="#1F1E1C" />
    </Svg>
  )
}

export type IconComponent = (p: P) => ReactElement
