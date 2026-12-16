import { describe, expect, it } from 'vitest'
import { badge, fresher, link, text } from './notifications'

describe('fresher', () => {
  const a = { inbox_sequence: '5', read_version: '3', unread_count: '2' }
  it('keeps the state that saw more changes', () => {
    expect(fresher(null, a)).toBe(a)
    expect(fresher(a, undefined)).toBe(a)
    const newItem = { inbox_sequence: '6', read_version: '3', unread_count: '3' }
    expect(fresher(a, newItem)).toBe(newItem)
    const read = { inbox_sequence: '5', read_version: '4', unread_count: '0' }
    expect(fresher(a, read)).toBe(read)
    expect(fresher(read, a)).toBe(read) // a late hint does not bring back the old count
    expect(fresher({ ...a, inbox_sequence: '10' }, { ...a, inbox_sequence: '9' })?.inbox_sequence).toBe('10') // numeric order
  })
  it('merges crossing states and leaves the count to a re-read', () => {
    const m = fresher({ inbox_sequence: '6', read_version: '3', unread_count: '3' }, { inbox_sequence: '5', read_version: '4', unread_count: '0' })
    expect(m).toEqual({ inbox_sequence: '6', read_version: '4', unread_count: undefined })
  })
})

describe('badge', () => {
  it('hides zero and caps at 9+', () => {
    expect(badge('0')).toBe('')
    expect(badge(undefined)).toBe('')
    expect(badge('3')).toBe('3')
    expect(badge(12)).toBe('9+')
  })
})

describe('text', () => {
  it('has a fallback for topics this client does not know', () => {
    expect(text({ topic: 'TOPIC_EMAIL_VERIFIED' })).toContain('ელფოსტა')
    expect(text({ topic: 'TOPIC_SOMETHING_NEW' })).toBe('ახალი შეტყობინება')
    expect(text({ topic: 'TOPIC_TOURNAMENT_OPENED' })).toContain('ახალი ტურნირის')
  })
})

describe('release 2 inbox items', () => {
  it('prefers the server-rendered body, then the title, then the topic text', () => {
    expect(text({ topic: 'TOPIC_TOURNAMENT_RESULT', body: 'შენ დაიკავე მე-3 ადგილი' })).toBe('შენ დაიკავე მე-3 ადგილი')
    expect(text({ topic: 'TOPIC_TOURNAMENT_RESULT', title: 'ტურნირი დასრულდა' })).toBe('ტურნირი დასრულდა')
    expect(text({ topic: 'TOPIC_FAIRPLAY_REPORT_REVIEWED' })).toContain('განხილულია')
    expect(text({ topic: 'TOPIC_SOMETHING_NEW' })).toBe('ახალი შეტყობინება')
  })
  it('follows only paths of this site', () => {
    expect(link({ link: '/tournament/abc' })).toBe('/tournament/abc')
    expect(link({ link: 'https://evil.example' })).toBe('')
    expect(link({ link: '//evil.example/x' })).toBe('')
    expect(link({ link: '/\\evil' })).toBe('')
    expect(link({})).toBe('')
  })
})
