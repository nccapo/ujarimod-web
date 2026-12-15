// Test data for the admin smoke test, made through the same public APIs the
// web client uses (Identity under /v1, the Gateway socket under /ws) on the
// isolated end-to-end stack (Bible dev/e2e/stack.sh). Operator-only steps
// (granting the first admin role, enrolling its TOTP) use the Identity CLI
// inside the stack's container, as an operator would.
import { execFileSync } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'

export const STACK = process.env.UJR_SMOKE_STACK ?? 'http://localhost:8188'
export const MAILPIT = process.env.UJR_SMOKE_MAILPIT ?? 'http://127.0.0.1:8126'
const ENGINE = process.env.UJR_ENGINE ?? 'podman'
const PROJECT = process.env.UJR_SMOKE_PROJECT ?? 'ujarimod-e2e'
export const RUN = Math.random().toString(36).slice(2, 7)

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function until<T>(what: string, fn: () => Promise<T | null | undefined | false>, timeoutMs = 30_000, everyMs = 300): Promise<T> {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    const v = await fn()
    if (v) return v
    await sleep(everyMs)
  }
  throw new Error(`timed out waiting for ${what}`)
}

/** totp is the RFC 6238 code of a base32 secret for the current 30 s step. */
export function totp(secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of secret.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, '0')
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)))
  const mac = createHmac('sha1', key).update(counter).digest()
  const off = mac[19] & 0xf
  return String((mac.readUInt32BE(off) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

/** freshTOTP waits for a step no earlier login of this secret used. */
const usedSteps = new Map<string, number>()
export async function freshTOTP(secret: string): Promise<string> {
  const step = () => Math.floor(Date.now() / 30_000)
  if (usedSteps.get(secret) === step()) await sleep(30_500 - (Date.now() % 30_000))
  usedSteps.set(secret, step())
  return totp(secret)
}

const seenMail = new Set<string>()
type MailList = { messages?: { ID: string }[] }

/** markMailSeen makes the next mailCode wait for a newer message. */
export async function markMailSeen(email: string) {
  const r = (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}&limit=1`).then((x) => x.json())) as MailList
  const id = r.messages?.[0]?.ID
  if (id) seenMail.add(id)
}

/** mailCode is the 6-digit code of the newest unseen email to the address. */
export function mailCode(email: string): Promise<string> {
  return until(`an email code for ${email}`, async () => {
    const r = (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}&limit=1`).then((x) => x.json())) as MailList
    const id = r.messages?.[0]?.ID
    if (!id || seenMail.has(id)) return null
    const msg = (await fetch(`${MAILPIT}/api/v1/message/${id}`).then((x) => x.json())) as { Text?: string }
    const code = /^ {4}(\d{6})\s*$/m.exec(msg.Text ?? '')?.[1]
    if (code) seenMail.add(id)
    return code
  })
}

export function identityCLI(...args: string[]): string {
  return execFileSync(ENGINE, ['exec', '-e', `USER=${process.env.USER ?? 'smoke'}`, `${PROJECT}-identity-1`, '/identity', ...args], { encoding: 'utf8' })
}

type Msg = { type: string; request_id?: string; code?: string; payload?: Record<string, unknown> & { code?: string; outcome?: string } }
type Result = { type: string; code: string; outcome: string; payload: Record<string, any>; ok: boolean }

let seq = 0

/** Account is one person on the stack: their cookie, token and socket. */
export class Account {
  handle: string
  email: string
  id = ''
  token = ''
  totpSecret = ''
  private cookie = ''
  private ws?: WebSocket
  private waiters = new Map<string, (m: Msg) => void>()
  onMatch?: (s: any) => void

  constructor(label: string) {
    this.handle = `s${RUN}_${label}_${++seq}`.slice(0, 20).toLowerCase()
    this.email = `${this.handle}@example.test`
  }

  async api<T = any>(path: string, { body, method = 'POST', auth = false }: { body?: unknown; method?: string; auth?: boolean } = {}): Promise<T> {
    const headers: Record<string, string> = { Origin: STACK, 'X-Ujarimod-Client': 'smoke' }
    if (body) headers['Content-Type'] = 'application/json'
    if (this.cookie) headers.Cookie = this.cookie
    if (auth) headers.Authorization = `Bearer ${this.token}`
    const res = await fetch(STACK + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith('ujr_refresh='))
    if (cookie) this.cookie = cookie.split(';')[0]
    const text = await res.text()
    const data = text ? JSON.parse(text) : {}
    if (!res.ok) throw new Error(`${path}: ${res.status} ${text}`)
    return data as T
  }

  async firstFactor(): Promise<{ status: string; ticket: string; access_token?: string }> {
    await markMailSeen(this.email)
    await until('a login code to be allowed', () =>
      this.api('/v1/login/email', { body: { email: this.email } }).then(() => true, (e: Error) => {
        if (e.message.includes(': 429 ')) return false
        throw e
      }), 15_000, 500)
    return this.api('/v1/login/code', { body: { email: this.email, code: await mailCode(this.email) } })
  }

  async signup(): Promise<this> {
    const step = await this.firstFactor()
    const r = await this.api('/v1/login/signup', { body: { ticket: step.ticket, handle: this.handle, display_name: `Smoke ${this.handle}` } })
    this.token = r.access_token
    this.id = (await this.api('/v1/me', { method: 'GET', auth: true })).account_id
    return this
  }

  async totpLogin(): Promise<this> {
    const step = await this.firstFactor()
    if (step.status !== 'totp_required') throw new Error(`expected totp_required, got ${JSON.stringify(step)}`)
    const r = await this.api('/v1/login/totp', { body: { ticket: step.ticket, code: await freshTOTP(this.totpSecret) } })
    this.token = r.access_token
    return this
  }

  connect(): Promise<this> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(STACK.replace(/^http/, 'ws') + '/ws', 'ujr.client.v1')
      this.ws = ws
      ws.onopen = () => ws.send(JSON.stringify({ type: 'connection.authenticate', request_id: randomUUID(), token: this.token }))
      ws.onerror = () => reject(new Error(`${this.handle}: socket error`))
      ws.onmessage = (e) => {
        const m = JSON.parse(String(e.data)) as Msg
        if (m.type === 'connection.ready') return resolve(this)
        if (m.request_id && this.waiters.has(m.request_id)) {
          this.waiters.get(m.request_id)!(m)
          this.waiters.delete(m.request_id)
          return
        }
        if (m.type === 'matchmaking.state') this.onMatch?.(m.payload)
      }
    })
  }

  close() {
    this.ws?.close()
  }

  request(m: Record<string, unknown>, timeoutMs = 10_000): Promise<Msg> {
    return new Promise((resolve) => {
      const id = randomUUID()
      const timer = setTimeout(() => {
        this.waiters.delete(id)
        resolve({ type: 'error', code: 'CLIENT_TIMEOUT' })
      }, timeoutMs)
      this.waiters.set(id, (r) => {
        clearTimeout(timer)
        resolve(r)
      })
      this.ws!.send(JSON.stringify({ ...m, request_id: id }))
    })
  }

  private result(r: Msg): Result {
    const code = (r.code ?? r.payload?.code ?? '').replace('ERROR_CODE_UNSPECIFIED', '')
    const outcome = r.payload?.outcome ?? ''
    return { type: r.type, code, outcome, payload: (r.payload ?? {}) as Record<string, any>, ok: r.type !== 'error' && !code && (!outcome || outcome === 'COMMAND_OUTCOME_APPLIED') }
  }

  async command(m: Record<string, unknown>): Promise<Result> {
    const now = Date.now()
    return this.result(await this.request({ ...m, command_id: randomUUID(), issued_at: new Date(now).toISOString(), expires_at: new Date(now + 60_000).toISOString() }))
  }

  async query(m: Record<string, unknown>): Promise<Result> {
    return this.result(await this.request(m))
  }
}

export async function player(label: string): Promise<Account> {
  const a = await new Account(label).signup()
  return a.connect()
}

/**
 * admin makes an account with the admin role and an operator-enrolled TOTP.
 * With signIn it also logs in through the TOTP step and connects, for setup
 * commands; the browser's admin is a second account, so the two never race
 * for the same 30 s code.
 */
export async function admin(label: string, signIn: boolean): Promise<Account> {
  const a = await new Account(label).signup()
  identityCLI('role', 'grant', a.email, 'admin', 'admin smoke test')
  a.totpSecret = /secret: (\S+)/.exec(identityCLI('totp', 'enroll', a.handle, '--reason', 'admin smoke test'))![1]
  if (signIn) {
    await a.totpLogin()
    await a.connect()
  }
  return a
}

export const BLITZ = { initial_ms: 180_000, increment_ms: 2_000 }

type Game = { id: string; color: string; snap?: any }

async function sync(who: Account, g: Game) {
  const r = await who.request({ type: 'game.sync', game_id: g.id })
  if (r.type === 'game.snapshot') g.snap = r.payload
  return g.snap
}

export async function move(who: Account, g: Game, uci: string) {
  await until('my turn', async () => (await sync(who, g))?.side_to_move === g.color, 15_000, 150)
  const r = await who.command({ type: 'game.command', game_id: g.id, action: 'move', uci, expected_version: g.snap.game_version, expected_ply: g.snap.ply ?? 0 })
  if (!r.ok) throw new Error(`move ${uci}: ${JSON.stringify(r)}`)
}

/** liveFriendly queues both players and returns the started game, White first. */
export async function liveFriendly(a: Account, b: Account) {
  const matched = (who: Account) => new Promise<any>((resolve) => {
    who.onMatch = (s) => {
      if (s?.match?.game_id) {
        who.onMatch = undefined
        resolve(s.match)
      }
    }
  })
  const pa = matched(a), pb = matched(b)
  for (const who of [a, b]) {
    const r = await who.command({ type: 'matchmaking.join', pool: { ...BLITZ, rated: true } })
    if (!r.ok) throw new Error(`join: ${JSON.stringify(r)}`)
  }
  const [ma, mb] = await Promise.race([Promise.all([pa, pb]), sleep(30_000).then(() => { throw new Error('no match within 30 s') })])
  const ga: Game = { id: ma.game_id, color: ma.color }
  const gb: Game = { id: mb.game_id, color: mb.color }
  // Both players open the game, as the board page does.
  for (const [who, g] of [[a, ga], [b, gb]] as const) {
    const r = await who.request({ type: 'game.subscribe', game_id: g.id })
    if (r.type === 'game.snapshot') g.snap = r.payload
  }
  await until('the game to be active', async () => (await sync(a, ga))?.status === 'GAME_STATUS_ACTIVE' && (await sync(b, gb))?.status === 'GAME_STATUS_ACTIVE', 20_000)
  return ma.color === 'COLOR_WHITE' ? { white: a, black: b, gw: ga, gb } : { white: b, black: a, gw: gb, gb: ga }
}

/** finishedFriendly plays Fool's mate: Black wins. */
export async function finishedFriendly(a: Account, b: Account) {
  const g = await liveFriendly(a, b)
  for (const [who, game, uci] of [[g.white, g.gw, 'f2f3'], [g.black, g.gb, 'e7e5'], [g.white, g.gw, 'g2g4'], [g.black, g.gb, 'd8h4']] as const) await move(who, game, uci)
  return { gameId: g.gw.id, white: g.white, black: g.black }
}

/**
 * runningTournament creates an Open 100 that starts in a few seconds (the
 * stack's shortened calendar), registers the players and waits until round 1
 * has its games.
 */
export async function runningTournament(adm: Account, players: Account[], rounds = 2) {
  const c = await adm.command({
    type: 'tournament.create', name: `Smoke ${RUN} ${++seq}`, pool: BLITZ, rounds, starts_at: new Date(Date.now() + 9_000).toISOString(),
    category: 'OPEN_100', series_id: `smoke-${RUN}-${seq}`, round_pause_ms: 1000,
  })
  if (!c.ok) throw new Error(`tournament.create: ${JSON.stringify(c)}`)
  const id = c.payload.tournament.tournament_id as string
  for (const p of players) {
    const r = await p.command({ type: 'tournament.register', tournament_id: id })
    if (!r.ok) throw new Error(`register: ${JSON.stringify(r)}`)
  }
  const pairings = await until('round 1 games', async () => {
    const r = await adm.query({ type: 'tournament.pairings', tournament_id: id, round: 1 })
    const list = (r.payload.pairings ?? []) as any[]
    return list.length > 0 && list.every((p) => p.game_id || p.bye) ? list : null
  }, 60_000, 500)
  return { id, pairings }
}

export async function tournament(who: Account, id: string) {
  return (await who.query({ type: 'tournament.get', tournament_id: id })).payload.tournament
}
