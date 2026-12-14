import { describe, expect, it } from 'vitest'
import { applyBackdrop, backdrops, readBackdrop } from './backdrops'

describe('backdrop', () => {
  it('reads only a known stored background', () => {
    expect(readBackdrop('walnut')).toBe('walnut')
    expect(readBackdrop('kazbegi')).toBe('kazbegi')
    expect(readBackdrop('plain')).toBe('plain')
    expect(readBackdrop('https://example.com/cat.jpg')).toBe('marble')
    expect(readBackdrop(null)).toBe('marble')
  })
  it('sets data-backdrop, and clears it for the default', () => {
    const root = { dataset: {} as DOMStringMap }
    applyBackdrop(root, 'leather')
    expect(root.dataset.backdrop).toBe('leather')
    applyBackdrop(root, 'marble')
    expect(root.dataset.backdrop).toBeUndefined()
  })
  it('keeps keys unique', () => {
    expect(new Set(backdrops.map((b) => b.key)).size).toBe(backdrops.length)
  })
})
