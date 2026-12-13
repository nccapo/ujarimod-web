import { describe, expect, it } from 'vitest'
import { applyChoice, readChoice } from './theme'

describe('theme choice', () => {
  it('reads only a known stored choice', () => {
    expect(readChoice('dark')).toBe('dark')
    expect(readChoice('light')).toBe('light')
    expect(readChoice('blue')).toBe('system')
    expect(readChoice(null)).toBe('system')
  })
  it('sets data-theme for a chosen theme and clears it for the system setting', () => {
    const root = { dataset: {} as DOMStringMap }
    applyChoice(root, 'dark')
    expect(root.dataset.theme).toBe('dark')
    applyChoice(root, 'system')
    expect(root.dataset.theme).toBeUndefined()
  })
})
