import { useId } from 'react'

/**
 * Backdrop is the shell's fixed background: a giant chessboard tilted in
 * perspective with two glossy pieces standing on it, drawn in CSS and SVG
 * (no images to load). It sits behind everything and ignores the pointer.
 */
export function Backdrop() {
  const id = useId().replace(/:/g, '')
  return (
    <div className="sh-backdrop" aria-hidden>
      <div className="sh-backdrop-board" />
      <svg className="sh-backdrop-pieces" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id={`${id}gloss`} cx=".34" cy=".3" r=".8">
            <stop offset="0" stopColor="#6B788C" />
            <stop offset=".16" stopColor="#2A313D" />
            <stop offset=".6" stopColor="#0D1016" />
            <stop offset="1" stopColor="#05070A" />
          </radialGradient>
          <linearGradient id={`${id}rim`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset=".82" stopColor="#fff" stopOpacity="0" />
            <stop offset=".95" stopColor="#C9D6E8" stopOpacity=".55" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <radialGradient id={`${id}shine`} cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor="#fff" stopOpacity=".55" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <filter id={`${id}soft`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <filter id={`${id}far`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="9" />
          </filter>
        </defs>

        {/* A far king, out of focus, upper left of the pawn. */}
        <g filter={`url(#${id}far)`} opacity=".7" transform="translate(500 -40) scale(.72)">
          <Piece kind="king" fill={`url(#${id}gloss)`} rim={`url(#${id}rim)`} />
        </g>
        {/* The near pawn, slightly soft, on the right. */}
        <g filter={`url(#${id}soft)`} transform="translate(560 150) scale(1.05)">
          <Piece kind="pawn" fill={`url(#${id}gloss)`} rim={`url(#${id}rim)`} />
          <ellipse cx="190" cy="120" rx="46" ry="30" fill={`url(#${id}shine)`} opacity=".6" />
          <ellipse cx="160" cy="470" rx="26" ry="70" fill={`url(#${id}shine)`} opacity=".35" />
        </g>
      </svg>
      <div className="sh-backdrop-vignette" />
    </div>
  )
}

function Piece({ kind, fill, rim }: { kind: 'pawn' | 'king'; fill: string; rim: string }) {
  const d =
    kind === 'pawn'
      ? // head, collar, body and a wide stepped base
        'M240 30a92 92 0 0 1 62 160c40 18 62 44 62 58 0 10-14 18-40 22 10 80 40 170 100 240 30 6 60 30 60 60v40H-20v-40c0-30 30-54 60-60 60-70 90-160 100-240-26-4-40-12-40-22 0-14 22-40 62-58A92 92 0 0 1 240 30Z'
      : 'M235 -40h30v40h40v30h-40v40c70 10 120 50 120 90 0 40-40 80-60 110 30 10 50 25 50 40 0 12-14 20-36 24 6 90 34 190 86 250 30 6 60 30 60 60v40H-20v-40c0-30 30-54 60-60 52-60 80-160 86-250-22-4-36-12-36-24 0-15 20-30 50-40-20-30-60-70-60-110 0-40 50-80 120-90V30h-40V0h40Z'
  return (
    <g>
      <path d={d} fill={fill} />
      <path d={d} fill={rim} />
    </g>
  )
}
