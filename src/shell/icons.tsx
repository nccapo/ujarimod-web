import type { ReactElement, ReactNode, SVGProps } from 'react'

// Chessing's line icons for the player shell, drawn here as SVG (no
// third-party artwork). Every icon is a 24×24 outline in currentColor, so
// the place that shows it sets its colour: muted in a tile, dark on the
// gold tile of the active item. Size is set by the caller (the size prop
// or CSS width/height).

type P = SVGProps<SVGSVGElement> & { size?: number }

function Svg({ size = 24, children, strokeWidth = 1.7, ...rest }: P & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

/** Brand mark: a knight's head, the "s" of the Chessing wordmark. */
export function IconMark(p: P) {
  return (
    <Svg {...p}>
      <path d="M7 20h11c.3-3.4-.8-6-2.6-8.2 1 .1 1.8.6 2.4 1.3l1.6-1.3c-.2-3.2-2.3-6-5.5-7.1L13 2.6l-1.3 1.8C8.6 5 6.4 7.5 5.9 10.7l2 1 2.3-1.4c.4 2.2-1 4.2-2.8 6.2-.7.8-1 2-.4 3.5Z" />
      <circle cx="12.6" cy="8.2" r=".6" fill="currentColor" />
    </Svg>
  )
}

/** Play: a board. */
export function IconPlay(p: P) {
  return (
    <Svg {...p}>
      <rect x="4" y="4" width="16" height="16" rx="2.5" />
      <path d="M12 4v16M4 12h16" />
    </Svg>
  )
}

/** Online play and Blitz: a lightning bolt. */
export function IconBolt(p: P) {
  return (
    <Svg {...p}>
      <path d="M13.5 2.8 5.2 13.3h6.1l-1 7.9 8.3-10.5h-6.1Z" />
    </Svg>
  )
}

/** Tournaments: a trophy. */
export function IconMedal(p: P) {
  return (
    <Svg {...p}>
      <path d="M7 4h10v5a5 5 0 0 1-10 0ZM7 6H4.5a.5.5 0 0 0-.5.5V8a3 3 0 0 0 3 3M17 6h2.5a.5.5 0 0 1 .5.5V8a3 3 0 0 1-3 3M12 14v3M8.5 20h7M9.5 20l.5-3h4l.5 3" />
    </Svg>
  )
}

/** Ranking: three rising bars. */
export function IconBars(p: P) {
  return (
    <Svg {...p}>
      <path d="M5 20v-6M12 20V9M19 20V4M3.5 20.5h17" />
    </Svg>
  )
}

/** Leaderboard: a three-step podium. */
export function IconPodium(p: P) {
  return (
    <Svg {...p}>
      <path d="M9 20V9h6v11M3.5 20v-7H9M15 15h5.5v5M2.5 20.5h19M12 3.5l.8 1.6 1.7.2-1.2 1.2.3 1.7-1.6-.8-1.6.8.3-1.7-1.2-1.2 1.7-.2Z" />
    </Svg>
  )
}

/** Players / community: two people. */
export function IconPeople(p: P) {
  return (
    <Svg {...p}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.8 19.5c.6-3.3 3.1-5.5 6.2-5.5s5.6 2.2 6.2 5.5M15.5 4.8a3.5 3.5 0 0 1 0 6.4M17.5 14.4c2 .8 3.3 2.6 3.7 5.1" />
    </Svg>
  )
}

/** Game history: a list of moves. */
export function IconHistory(p: P) {
  return (
    <Svg {...p}>
      <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
    </Svg>
  )
}

/** Verification: a shield with a check. */
export function IconShield(p: P) {
  return (
    <Svg {...p}>
      <path d="M12 3 5 5.8v5.4c0 4.4 3 8 7 9.3 4-1.3 7-4.9 7-9.3V5.8Z" />
      <path d="m9 12 2.2 2.2L15.5 10" />
    </Svg>
  )
}

/** Rules and pages: an open book. */
export function IconBook(p: P) {
  return (
    <Svg {...p}>
      <rect x="4" y="5" width="16" height="14" rx="2.5" />
      <path d="M12 5v14" />
    </Svg>
  )
}

/** Fair Play: a balance. */
export function IconScales(p: P) {
  return (
    <Svg {...p}>
      <path d="M12 4v16M8 20h8M5 7h14M5 7l-2.5 6a2.5 2.5 0 0 0 5 0ZM19 7l-2.5 6a2.5 2.5 0 0 0 5 0Z" />
    </Svg>
  )
}

/** Organizer: a clipboard. */
export function IconClipboard(p: P) {
  return (
    <Svg {...p}>
      <rect x="5" y="4.5" width="14" height="16" rx="2.5" />
      <path d="M9 4.5V3.5h6v1M9 10h6M9 14h6M9 18h3" />
    </Svg>
  )
}

/** Admin: a key. */
export function IconKey(p: P) {
  return (
    <Svg {...p}>
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 8.5-8.5M16.5 6.5l2.5 2.5M14.5 8.5l2 2" />
    </Svg>
  )
}

/** Bullet: a fast arrow. */
export function IconBullet(p: P) {
  return (
    <Svg {...p}>
      <path d="M4 20 15 9M15 9h-5M15 9v5M13 4h7v7M3 13l3-3M11 21l3-3" />
    </Svg>
  )
}

/** Rapid: a stopwatch. */
export function IconStopwatch(p: P) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="13" r="7.5" />
      <path d="M12 9.5V13l2.5 1.6M10 2.8h4" />
    </Svg>
  )
}

/** Recent: a circular arrow. */
export function IconRecent(p: P) {
  return (
    <Svg {...p}>
      <path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4M12 8v4l2.8 1.8" />
    </Svg>
  )
}

export function IconDots(p: P) {
  return (
    <Svg {...p} strokeWidth={2.6}>
      <path d="M6 12h.01M12 12h.01M18 12h.01" />
    </Svg>
  )
}

export function IconSearch(p: P) {
  return (
    <Svg {...p}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </Svg>
  )
}

export function IconBell(p: P) {
  return (
    <Svg {...p}>
      <path d="M6 10a6 6 0 0 1 12 0c0 4.5 2 6 2 6H4s2-1.5 2-6ZM10 19.5a2.2 2.2 0 0 0 4 0" />
    </Svg>
  )
}

export function IconGear(p: P) {
  return (
    <Svg {...p}>
      <path d="M4 8h10M18 8h2M4 16h2M10 16h10" />
      <circle cx="16" cy="8" r="2" />
      <circle cx="8" cy="16" r="2" />
    </Svg>
  )
}

export function IconFriends(p: P) {
  return (
    <Svg {...p}>
      <circle cx="10" cy="8.5" r="3.8" />
      <path d="M3 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6M19 8v6M16 11h6" />
    </Svg>
  )
}

export function IconSignal(p: P) {
  return (
    <Svg {...p}>
      <path d="M5 19v-3M10 19v-7M15 19V9M20 19V5" />
    </Svg>
  )
}

export function IconChevron(p: P) {
  return (
    <Svg {...p}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  )
}

export function IconBack(p: P) {
  return (
    <Svg {...p}>
      <path d="m15 6-6 6 6 6" />
    </Svg>
  )
}

export function IconClose(p: P) {
  return (
    <Svg {...p}>
      <path d="m6 6 12 12M18 6 6 18" />
    </Svg>
  )
}

export function IconMenu(p: P) {
  return (
    <Svg {...p}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </Svg>
  )
}

export function IconPlus(p: P) {
  return (
    <Svg {...p}>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </Svg>
  )
}

export function IconBoard(p: P) {
  return (
    <Svg {...p}>
      <rect x="4" y="4" width="16" height="16" rx="2.5" />
      <path d="M4 12h16M12 4v16" />
      <path d="M4 4h8v8H4zM12 12h8v8h-8z" fill="currentColor" opacity=".35" stroke="none" />
    </Svg>
  )
}

export function IconFlag(p: P) {
  return (
    <Svg {...p}>
      <path d="M5 21V4h12l-2.5 4L17 12H5" />
    </Svg>
  )
}

/** A draw: a half-filled circle. */
export function IconHalf(p: P) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4v16" />
      <path d="M12 4a8 8 0 0 0 0 16Z" fill="currentColor" stroke="none" opacity=".35" />
    </Svg>
  )
}

export function IconFlip(p: P) {
  return (
    <Svg {...p}>
      <path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" />
    </Svg>
  )
}

export function IconLogout(p: P) {
  return (
    <Svg {...p}>
      <path d="M10 4H5v16h5M11 12h9M16 8l4 4-4 4" />
    </Svg>
  )
}

/** The silhouette shown while the opponent is unknown: a person on a tile. */
export function IconSilhouette(p: P) {
  return (
    <svg viewBox="0 0 24 24" width={p.size ?? 24} height={p.size ?? 24} aria-hidden focusable="false" className={p.className}>
      <rect width="24" height="24" fill="var(--sh-tile, #2A251E)" />
      <g fill="none" stroke="var(--sh-text-3, #A89F90)" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="12" cy="9.5" r="3.3" />
        <path d="M6 19c.7-3.1 3.1-4.8 6-4.8s5.3 1.7 6 4.8" />
      </g>
    </svg>
  )
}

export type IconComponent = (p: P) => ReactElement
