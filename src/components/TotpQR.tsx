import { useMemo } from 'react'
import { QUIET_ZONE, qrPath } from '../lib/qr'

// The otpauth URI as a QR code for an authenticator app. Always dark on
// white, whatever the theme: scanners need the contrast.
export function TotpQR({ uri, size = 192 }: { uri: string; size?: number }) {
  const { size: modules, d } = useMemo(() => qrPath(uri), [uri])
  const box = modules + 2 * QUIET_ZONE
  return (
    <svg
      className="totp-qr"
      role="img"
      aria-label="QR კოდი ავთენტიფიკატორი აპლიკაციისთვის"
      width={size}
      height={size}
      viewBox={`0 0 ${box} ${box}`}
      shapeRendering="crispEdges"
    >
      <rect width={box} height={box} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  )
}
