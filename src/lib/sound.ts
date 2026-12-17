import { Chess } from 'chess.js'
import { useSyncExternalStore } from 'react'
import moveUrl from '../assets/sounds/move.mp3'
import captureUrl from '../assets/sounds/capture.mp3'
import checkUrl from '../assets/sounds/check.mp3'
import checkmateUrl from '../assets/sounds/checkmate.mp3'
import gameEndUrl from '../assets/sounds/game-end.mp3'
import gameStartUrl from '../assets/sounds/game-start.mp3'
import lowTimeUrl from '../assets/sounds/low-time.mp3'

// Game sounds (OPEN-W01). One move plays one sound and the highest wins:
// checkmate, then check, then capture, then an ordinary move. Castling and
// promotion sound like a move. Nothing plays for a position that is only
// loaded or replayed. Sound is on unless the person turned it off in the
// settings menu; the choice is kept in this browser like the theme.
// Files and licenses: src/assets/sounds/README.md.

export type SoundEvent = 'move' | 'capture' | 'check' | 'checkmate' | 'gameEnd' | 'gameStart' | 'lowTime'

export const SOUND_KEY = 'ujr.sound'

/** LOW_TIME_MS is when the low-time warning plays, once per game. */
export const LOW_TIME_MS = 10_000

const VOLUME = 0.8
// A sound that could not start within this time (no click on the page yet)
// is dropped instead of playing late.
const STALE_MS = 400

const files: Record<SoundEvent, string> = {
  move: moveUrl,
  capture: captureUrl,
  check: checkUrl,
  checkmate: checkmateUrl,
  gameEnd: gameEndUrl,
  gameStart: gameStartUrl,
  lowTime: lowTimeUrl,
}

const placement = (fen: string) => fen.split(' ')[0]

/** sanSound is the sound of a move written in SAN. */
export function sanSound(san: string): SoundEvent {
  if (san.includes('#')) return 'checkmate'
  if (san.includes('+')) return 'check'
  if (san.includes('x')) return 'capture'
  return 'move'
}

/** playedSound is the sound of a move that may have ended the game (the bot game knows both). */
export function playedSound(san: string, over: { termination: string } | null): SoundEvent {
  if (!over) return sanSound(san)
  return over.termination === 'TERMINATION_CHECKMATE' ? 'checkmate' : 'gameEnd'
}

/**
 * moveSound is the sound of the one legal move that turns `before` into
 * `after`. Null when no single move does: the first load, or a reconnect
 * after several moves.
 */
export function moveSound(before: string | null | undefined, after: string | null | undefined): SoundEvent | null {
  if (!before || !after) return null
  let chess
  try {
    chess = new Chess(before)
  } catch {
    return null
  }
  const target = placement(after)
  const m = chess.moves({ verbose: true }).find((x) => placement(x.after) === target)
  return m ? sanSound(m.san) : null
}

type Snap = { fen: string; status: string; ply?: number }

const ACTIVE = 'GAME_STATUS_ACTIVE'
const ended = (status: string) => status === 'GAME_STATUS_FINISHED' || status === 'GAME_STATUS_ABORTED'

/**
 * snapshotSound is what the game page plays when it takes a newer snapshot.
 * `played` is the position whose move sound already played when the player
 * made the move, before the server answered, so it does not play twice.
 */
export function snapshotSound(prev: Snap | null, next: Snap, played?: string | null): SoundEvent | null {
  const fresh = next.status === ACTIVE && !next.ply
  if (!prev) return fresh ? 'gameStart' : null
  if (ended(prev.status)) return null
  if (prev.status !== ACTIVE && fresh) return 'gameStart'
  const mv = moveSound(prev.fen, next.fen)
  const mine = mv !== null && !!played && placement(played) === placement(next.fen)
  if (ended(next.status)) {
    if (mv === 'checkmate') return mine ? null : 'checkmate'
    return 'gameEnd'
  }
  return mine ? null : mv
}

// ---- on or off, kept in this browser

export function readSoundOn(stored: string | null): boolean {
  return stored !== 'off'
}

export function storedSoundOn(): boolean {
  try {
    return readSoundOn(localStorage.getItem(SOUND_KEY))
  } catch {
    return true
  }
}

let on: boolean | undefined
const listeners = new Set<() => void>()
const snapshot = () => (on ??= storedSoundOn())

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  // Another tab changed the choice.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== SOUND_KEY) return
    on = readSoundOn(e.newValue)
    onChange()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onStorage)
  }
}

/** pickSound turns sound on or off; turning it on plays the move sound as a sample. */
export function pickSound(value: boolean) {
  on = value
  try {
    if (value) localStorage.removeItem(SOUND_KEY)
    else localStorage.setItem(SOUND_KEY, 'off')
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  listeners.forEach((l) => l())
  if (value) playSound('move')
}

export function useSoundOn() {
  const value = useSyncExternalStore(subscribe, snapshot, () => true)
  return { on: value, pick: pickSound }
}

// ---- playing (Web Audio: decoded once, no delay, sounds may overlap)

let ctx: AudioContext | null = null
const buffers = new Map<SoundEvent, Promise<AudioBuffer | null>>()

function context(): AudioContext | null {
  if (ctx) return ctx
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return null
  try {
    ctx = new AC()
  } catch {
    return null
  }
  return ctx
}

function load(c: AudioContext, e: SoundEvent): Promise<AudioBuffer | null> {
  let b = buffers.get(e)
  if (!b) {
    b = fetch(files[e])
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((data) => c.decodeAudioData(data))
      .catch(() => {
        buffers.delete(e) // try again next time
        return null
      })
    buffers.set(e, b)
  }
  return b
}

/** playSound plays one game sound, unless sound is off or the page has not been clicked yet. */
export function playSound(e: SoundEvent) {
  if (!snapshot()) return
  const c = context()
  if (!c) return
  const asked = Date.now()
  const ready = c.state === 'running' ? Promise.resolve() : c.resume()
  void Promise.all([load(c, e), ready])
    .then(([buf]) => {
      if (!buf || c.state !== 'running' || Date.now() - asked > STALE_MS) return
      const src = c.createBufferSource()
      src.buffer = buf
      const gain = c.createGain()
      gain.gain.value = VOLUME
      src.connect(gain)
      gain.connect(c.destination)
      src.start()
    })
    .catch(() => undefined)
}

/**
 * unlockAudio waits for the first click or key press: browsers allow sound
 * only after one. It then starts the audio and loads every sound (about
 * 46 KB), so the first move already plays without delay.
 */
export function unlockAudio(target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window) {
  const unlock = () => {
    target.removeEventListener('pointerdown', unlock, true)
    target.removeEventListener('keydown', unlock, true)
    if (!snapshot()) return
    const c = context()
    if (!c) return
    void c.resume().catch(() => undefined)
    for (const e of Object.keys(files) as SoundEvent[]) void load(c, e)
  }
  target.addEventListener('pointerdown', unlock, true)
  target.addEventListener('keydown', unlock, true)
}
