import type { ReactElement } from 'react'
import {
  ArrowDownUp,
  Bell,
  BookOpen,
  ChartNoAxesColumnIncreasing,
  ChessKnight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  Contrast,
  Cpu,
  Download,
  Ellipsis,
  Flag,
  Grid2x2,
  History,
  KeyRound,
  ListOrdered,
  LogOut,
  Menu,
  Microscope,
  Podium,
  Rocket,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  Signal,
  Square,
  SquarePlus,
  Timer,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
  Zap,
  type LucideIcon,
  type LucideProps,
} from 'lucide-react'

// Chessing's icons come from Lucide (https://lucide.dev, ISC licence), one
// set drawn on one grid. Each is a 24×24 outline in currentColor, so the
// place that shows it sets its colour: muted in a tile, dark on the gold
// tile of the active item. Size is set by the caller (the size prop or CSS
// width/height). The rest of the app imports the Icon* names below, never
// lucide-react directly, so the set can be swapped in this one file.

type P = LucideProps & { size?: number }

export type IconComponent = (p: P) => ReactElement

/** STROKE is a touch lighter than Lucide's default 2, to sit with Inter. */
const STROKE = 1.75

function icon(Glyph: LucideIcon, name: string): IconComponent {
  const C = (p: P) => <Glyph strokeWidth={STROKE} aria-hidden focusable="false" {...p} />
  C.displayName = name
  return C
}

/** Brand mark: a knight, the "s" of the Chessing wordmark. */
export const IconMark = icon(ChessKnight, 'IconMark')
/** Play. */
export const IconPlay = icon(ChessKnight, 'IconPlay')
/** Online play and Blitz. */
export const IconBolt = icon(Zap, 'IconBolt')
/** Tournaments. */
export const IconMedal = icon(Trophy, 'IconMedal')
/** Ranking. */
export const IconBars = icon(ChartNoAxesColumnIncreasing, 'IconBars')
/** Leaderboard. */
export const IconPodium = icon(Podium, 'IconPodium')
/** Players / community. */
export const IconPeople = icon(Users, 'IconPeople')
/** Game history, moves and PGN. */
export const IconHistory = icon(ListOrdered, 'IconHistory')
/** Verification. */
export const IconShield = icon(ShieldCheck, 'IconShield')
/** Rules and pages. */
export const IconBook = icon(BookOpen, 'IconBook')
/** Fair Play. */
export const IconScales = icon(Scale, 'IconScales')
/** Organizer. */
export const IconClipboard = icon(ClipboardList, 'IconClipboard')
/** Admin. */
export const IconKey = icon(KeyRound, 'IconKey')
/** Bullet. */
export const IconBullet = icon(Rocket, 'IconBullet')
/** Rapid. */
export const IconStopwatch = icon(Timer, 'IconStopwatch')
/** Recently played. */
export const IconRecent = icon(History, 'IconRecent')
export const IconDots = icon(Ellipsis, 'IconDots')
export const IconSearch = icon(Search, 'IconSearch')
export const IconBell = icon(Bell, 'IconBell')
export const IconGear = icon(Settings, 'IconGear')
export const IconFriends = icon(UserPlus, 'IconFriends')
/** Connection status. */
export const IconSignal = icon(Signal, 'IconSignal')
export const IconChevron = icon(ChevronDown, 'IconChevron')
export const IconBack = icon(ChevronLeft, 'IconBack')
export const IconClose = icon(X, 'IconClose')
export const IconMenu = icon(Menu, 'IconMenu')
/** New game. */
export const IconPlus = icon(SquarePlus, 'IconPlus')
/** Games. */
export const IconBoard = icon(Grid2x2, 'IconBoard')
/** A loss, and resigning. */
export const IconFlag = icon(Flag, 'IconFlag')
/** A draw: a half-filled circle. */
export const IconHalf = icon(Contrast, 'IconHalf')
export const IconFlip = icon(ArrowDownUp, 'IconFlip')
/** Analysis of a finished game (browser Stockfish). */
export const IconAnalysis = icon(Microscope, 'IconAnalysis')
export const IconEngine = icon(Cpu, 'IconEngine')
export const IconStop = icon(Square, 'IconStop')
export const IconTrash = icon(Trash2, 'IconTrash')
export const IconDownload = icon(Download, 'IconDownload')
export const IconPrev = icon(ChevronLeft, 'IconPrev')
export const IconNext = icon(ChevronRight, 'IconNext')
export const IconFirst = icon(ChevronsLeft, 'IconFirst')
export const IconLast = icon(ChevronsRight, 'IconLast')
export const IconLogout = icon(LogOut, 'IconLogout')

/** The silhouette shown while the opponent is unknown: a person on a tile. */
export function IconSilhouette(p: { size?: number; className?: string }) {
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
