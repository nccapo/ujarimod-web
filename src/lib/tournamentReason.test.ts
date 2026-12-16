import { describe, expect, it } from 'vitest'
import { holdNotice, playerReason, staffReason } from './tournamentReason'

const onHold = (status_reason?: string) => ({ status: 'TOURNAMENT_STATUS_ON_HOLD', status_reason })
const cancelled = (status_reason?: string) => ({ status: 'TOURNAMENT_STATUS_CANCELLED', status_reason })
const latin = /[A-Za-z]/

describe('playerReason', () => {
  it('tells a no-valid-pairing hold in Georgian, with no game paused', () => {
    const r = playerReason(onHold('round 4: no valid pairing'))!
    expect(r.kind).toBe('no_pairing')
    expect(r.text).toBe('შემდეგი ტურის დაწყვილება ვერ მოხერხდა — ადმინისტრაცია ამოწმებს.')
    expect(r.gamesPaused).toBe(false)
  })

  it('recognises every hold reason Tournament writes', () => {
    expect(playerReason(onHold('round 2: pairing input rejected: invalid input: x'))!.kind).toBe('pairing_error')
    expect(playerReason(onHold('start: player ratings unavailable after 7 attempts: timeout'))!.kind).toBe('start_ratings')
    expect(playerReason(onHold('start: no rating pool for time control TC'))!.kind).toBe('start_setup')
    const paused = playerReason(onHold('games paused: a game could not start'))!
    expect(paused.kind).toBe('games_paused')
    expect(paused.gamesPaused).toBe(true)
  })

  it('never shows an admin hold text or an unknown reason', () => {
    for (const raw of ['server migration', 'სერვერის ხარვეზი', '', undefined]) {
      const r = playerReason(onHold(raw))!
      expect(r.kind).toBe('held')
      expect(r.text).toBe('ტურნირი დროებით შეჩერებულია — ადმინისტრაცია ამოწმებს.')
      expect(r.gamesPaused).toBe(true)
    }
  })

  it('tells cancellations without the raw text', () => {
    expect(playerReason(cancelled('fewer than 4 players when registration closed'))!.text).toContain('მინიმუმ 4')
    expect(playerReason(cancelled('fewer than 2 players'))!.kind).toBe('too_few_players')
    expect(playerReason(cancelled('cancelled by the organizer'))!.kind).toBe('organizer_cancelled')
    expect(playerReason(cancelled('duplicate event, see ticket 12'))!.text).toBe('ტურნირი გაუქმდა.')
  })

  it('has no reason for other statuses', () => {
    expect(playerReason({ status: 'TOURNAMENT_STATUS_RUNNING', status_reason: 'x' })).toBeNull()
    expect(playerReason(undefined)).toBeNull()
  })

  it('keeps every player text free of Latin letters', () => {
    const raws = ['round 4: no valid pairing', 'round 1: pairing input rejected: x', 'start: player ratings unavailable after 1 attempts: y',
      'start: no rating pool for time control z', 'games paused: q', 'free text']
    for (const raw of raws) {
      expect(playerReason(onHold(raw))!.text).not.toMatch(latin)
      expect(holdNotice(onHold(raw))).not.toMatch(latin)
    }
    for (const raw of ['fewer than 3 players', 'cancelled by the organizer', 'abc']) expect(playerReason(cancelled(raw))!.text).not.toMatch(latin)
  })
})

describe('holdNotice', () => {
  it('does not claim games are paused when only the next round is stuck', () => {
    const n = holdNotice(onHold('round 4: no valid pairing'))
    expect(n).toContain('შემდეგი ტურის დაწყვილება ვერ მოხერხდა')
    expect(n).not.toContain('პარტიები შეჩერებულია')
  })
  it('says the games are paused when they are', () => {
    expect(holdNotice(onHold('games paused: x'))).toContain('მიმდინარე პარტიები შეჩერებულია')
    expect(holdNotice(onHold('admin reason'))).toContain('მიმდინარე პარტიები შეჩერებულია')
  })
  it('promises no notice for a hold before round 1', () => {
    expect(holdNotice(onHold('start: player ratings unavailable after 3 attempts: x'))).not.toContain('შეტყობინებას')
  })
  it('is empty unless the tournament is held', () => {
    expect(holdNotice(cancelled('fewer than 2 players'))).toBe('')
    expect(holdNotice({ status: 'TOURNAMENT_STATUS_RUNNING' })).toBe('')
  })
})

describe('staffReason', () => {
  it('gives staff a Georgian label and keeps the raw text as detail', () => {
    const r = staffReason(onHold('round 4: no valid pairing'))!
    expect(r.label).toBe('შემდეგი ტურის დაწყვილება ვერ მოხერხდა')
    expect(r.raw).toBe('round 4: no valid pairing')
    expect(staffReason(cancelled('fewer than 10 players when registration closed'))!.label).toBe('ცოტა მონაწილე (საჭირო იყო მინ. 10)')
  })

  it('labels every reason Tournament writes without Latin text', () => {
    for (const t of [
      onHold('round 2: pairing input rejected: x'),
      onHold('start: player ratings unavailable after 7 attempts'),
      onHold('start: no rating pool for time control TC'),
      onHold('games paused: a game could not start'),
      onHold('server maintenance'),
      cancelled('fewer than 10 players'),
      cancelled('cancelled by the organizer'),
    ]) expect(staffReason(t)!.label).not.toMatch(latin)
  })

  it('leaves free cancel text to the raw detail and ignores other statuses', () => {
    const r = staffReason(cancelled('venue double-booked'))!
    expect(r.label).toBe('')
    expect(r.raw).toBe('venue double-booked')
    expect(staffReason({ status: 'TOURNAMENT_STATUS_RUNNING', status_reason: 'x' })).toBeNull()
  })
})
