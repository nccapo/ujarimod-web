import { describe, expect, it } from 'vitest'
import { ApiError } from './identity'
import { blockMsg, isBlocked, unblockMsg } from './blocks'
import { fideURLOK, titleFormData, verificationError } from './verification'

describe('fideURLOK', () => {
  it('accepts only FIDE profile links', () => {
    expect(fideURLOK('https://ratings.fide.com/profile/13603620')).toBe(true)
    expect(fideURLOK(' https://ratings.fide.com/profile/13603620/ ')).toBe(true)
    expect(fideURLOK('http://ratings.fide.com/profile/1')).toBe(false)
    expect(fideURLOK('https://evil.example/profile/1')).toBe(false)
  })
})

describe('titleFormData', () => {
  const f = { first_name: ' Nona ', last_name: 'G', email: 'n@example.com', fide_url: 'https://ratings.fide.com/profile/1', title: 'WGM' }
  it('trims fields and adds the selfie only when given', () => {
    const d = titleFormData(f, new File(['x'], 's.jpg', { type: 'image/jpeg' }))
    expect(d.get('first_name')).toBe('Nona')
    expect(d.get('selfie')).toBeInstanceOf(File)
    expect(titleFormData(f, null).has('selfie')).toBe(false)
  })
})

describe('verificationError', () => {
  it('maps Identity codes', () => {
    expect(verificationError(new ApiError(409, 'reapply_later'))).toContain('ერთი თვის')
    expect(verificationError(new ApiError(404, 'not_organizer'))).toBe('ეს ანგარიში ორგანიზატორი არ არის.')
    expect(verificationError(new ApiError(400, 'weird'))).toBe('შეცდომა: weird')
    expect(verificationError(new Error('net'))).toBe('კავშირი ვერ დამყარდა.')
  })
})

describe('blocks', () => {
  it('builds messages and finds a block', () => {
    expect(blockMsg('p1', 'nino')).toEqual({ type: 'matchmaking.block', player_id: 'p1', handle: 'nino' })
    expect(unblockMsg('p1')).toEqual({ type: 'matchmaking.unblock', player_id: 'p1' })
    expect(isBlocked([{ player_id: 'p1', handle: 'nino' }], 'p1')).toBe(true)
    expect(isBlocked([], 'p1')).toBe(false)
  })
})
