import { describe, expect, it } from 'vitest'
import { TURN_TITLE, turnCue, type TitleDoc } from './turnTitle'

function fakeDoc(hidden = false) {
  const fns = new Set<() => void>()
  const doc: TitleDoc & { show(h: boolean): void; listeners: number } = {
    hidden,
    title: 'Chessing',
    addEventListener: (_t, fn) => void fns.add(fn),
    removeEventListener: (_t, fn) => void fns.delete(fn),
    show(h: boolean) {
      this.hidden = h
      fns.forEach((f) => f())
    },
    get listeners() {
      return fns.size
    },
  }
  return doc
}

describe('turnCue', () => {
  it('shows the cue only while it is my move and the tab is hidden', () => {
    const doc = fakeDoc(true)
    const cue = turnCue(doc)
    cue.set(false)
    expect(doc.title).toBe('Chessing')
    cue.set(true)
    expect(doc.title).toBe(TURN_TITLE)
    doc.show(false)
    expect(doc.title).toBe('Chessing')
  })

  it('turns on when the tab is hidden on my move, and off when my move is made', () => {
    const doc = fakeDoc(false)
    const cue = turnCue(doc)
    cue.set(true)
    expect(doc.title).toBe('Chessing')
    doc.show(true)
    expect(doc.title).toBe(TURN_TITLE)
    cue.set(true)
    expect(doc.title).toBe(TURN_TITLE)
    cue.set(false)
    expect(doc.title).toBe('Chessing')
  })

  it('puts the title back and lets go of the document when it stops', () => {
    const doc = fakeDoc(true)
    const cue = turnCue(doc)
    cue.set(true)
    cue.stop()
    expect(doc.title).toBe('Chessing')
    expect(doc.listeners).toBe(0)
    doc.show(true)
    expect(doc.title).toBe('Chessing')
  })
})
