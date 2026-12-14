import { describe, expect, it } from 'vitest'
import { QUIET_ZONE, qrPath } from './qr'

const uri = 'otpauth://totp/Ujarimod:admin_demo?secret=JBSWY3DPEHPK3PXP&issuer=Ujarimod'

describe('qrPath', () => {
  it('encodes an otpauth URI as a valid QR matrix', () => {
    const { size, d } = qrPath(uri)
    // QR versions are 21 + 4n modules per side.
    expect((size - 21) % 4).toBe(0)
    expect(size).toBeGreaterThanOrEqual(25)
    expect(d.length).toBeGreaterThan(0)
  })

  it('draws the three finder patterns inside the quiet zone', () => {
    const { size, d } = qrPath(uri)
    // Every finder pattern starts with a 7-module dark run on its top row.
    expect(d).toContain(`M${QUIET_ZONE} ${QUIET_ZONE}h7`)
    expect(d).toContain(`M${size - 7 + QUIET_ZONE} ${QUIET_ZONE}h7`)
    expect(d).toContain(`M${QUIET_ZONE} ${size - 7 + QUIET_ZONE}h7`)
  })

  it('is deterministic', () => {
    expect(qrPath(uri)).toEqual(qrPath(uri))
  })
})
