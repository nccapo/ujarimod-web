import qrcode from 'qrcode-generator'

// A QR code for an otpauth:// URI, rendered here in the browser: the TOTP
// secret it holds never goes to another server.

export interface QRPath {
  // Modules per side, without the quiet zone.
  size: number
  // One SVG path of every dark module, in module units, offset by the quiet
  // zone.
  d: string
}

export const QUIET_ZONE = 4

export function qrPath(text: string): QRPath {
  const qr = qrcode(0, 'M')
  qr.addData(text, 'Byte')
  qr.make()
  const size = qr.getModuleCount()
  const parts: string[] = []
  for (let row = 0; row < size; row++) {
    let col = 0
    while (col < size) {
      if (!qr.isDark(row, col)) {
        col++
        continue
      }
      // A run of dark modules on one row becomes one rectangle.
      let end = col
      while (end < size && qr.isDark(row, end)) end++
      parts.push(`M${col + QUIET_ZONE} ${row + QUIET_ZONE}h${end - col}v1h${col - end}z`)
      col = end
    }
  }
  return { size, d: parts.join('') }
}
