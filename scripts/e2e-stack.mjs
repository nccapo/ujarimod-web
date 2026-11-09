// End-to-end check of the release 2 flows on the real full stack, through the
// web origin (Identity under /v1, Gateway under /ws). Needs the test stack:
//
//   ../ujarimod/dev/e2e/stack.sh up
//   node scripts/e2e-stack.mjs [--only organizer,main,participation,block,fairplay,pause,record,refusals,nats]
//
// It makes its own accounts with a fresh suffix, so it can be run again on
// the same volumes, and prints one PASS/FAIL line per check and a table per
// flow; the exit code is 1 when anything failed. Restart checks use the
// container engine (UJR_ENGINE, default podman).
import { execFileSync } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { toPGN } from '../src/lib/pgn.ts'

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : dflt
}
const WEB = arg('web', 'http://localhost:8188')
const MAILPIT = arg('mailpit', 'http://127.0.0.1:8126')
const PROJECT = arg('project', 'ujarimod-e2e')
const ENGINE = process.env.UJR_ENGINE ?? 'podman'
const ONLY = arg('only', '').split(',').filter(Boolean)
const REPORT = arg('report', '')
const WS = WEB.replace(/^http/, 'ws') + '/ws'
const RUN = Math.random().toString(36).slice(2, 7)
const BLITZ = { initial_ms: 180_000, increment_ms: 2_000, rated: true }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const iso = (ms) => new Date(Date.now() + ms).toISOString()
// A Challenger's start is kept in whole minutes.
const wholeMinute = (leadMs) => new Date(Math.ceil((Date.now() + leadMs) / 60_000) * 60_000).toISOString()
let handleSeq = 0

// ---- results ----

const flows = []
let flow = null
function check(name, ok, detail = '') {
  flow.checks.push({ name, ok: !!ok, detail: ok ? '' : String(detail) })
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : `  -- ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
  return !!ok
}
async function runFlow(key, title, fn) {
  if (ONLY.length && !ONLY.includes(key)) return
  console.log(`\n== ${title}`)
  flow = { key, title, checks: [], started: Date.now() }
  flows.push(flow)
  try {
    await fn()
  } catch (e) {
    check('flow finished without an exception', false, e?.stack ?? e)
  }
  flow.seconds = Math.round((Date.now() - flow.started) / 1000)
}
async function until(what, fn, timeoutMs = 30_000, everyMs = 300) {
  const end = Date.now() + timeoutMs
  let last
  while (Date.now() < end) {
    last = await fn()
    if (last) return last
    await sleep(everyMs)
  }
  throw new Error(`timed out waiting for ${what}`)
}

// ---- identity ----

function totpCode(secretB32) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of secretB32.replace(/=+$/, '')) bits += alphabet.indexOf(c).toString(2).padStart(5, '0')
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)))
  const mac = createHmac('sha1', key).update(counter).digest()
  const off = mac[19] & 0xf
  return String((mac.readUInt32BE(off) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

class HTTPError extends Error {
  constructor(path, status, body) {
    super(`${path}: ${status} ${JSON.stringify(body)}`)
    this.status = status
    this.body = body
  }
}

const seenMail = new Set()
async function loginCode(email) {
  return until(`login email for ${email}`, async () => {
    const found = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}&limit=1`).then((r) => r.json())
    const id = found.messages?.[0]?.ID
    if (!id || seenMail.has(id)) return null
    const msg = await fetch(`${MAILPIT}/api/v1/message/${id}`).then((r) => r.json())
    const code = /^ {4}(\d{6})$/m.exec(msg.Text ?? '')?.[1]
    if (code) seenMail.add(id)
    return code
  })
}

// Account is one person: their cookie jar, token and optional socket.
class Account {
  constructor(label) {
    this.handle = `e${RUN}_${label}_${++handleSeq}`.slice(0, 20)
    this.email = `${this.handle}@example.test`
    this.cookie = ''
    this.token = ''
    this.waiters = new Map()
    this.handlers = new Map()
    this.games = new Map()
    this.assignments = []
  }

  async api(path, { body, method = 'POST', auth = false } = {}) {
    const headers = { Origin: WEB, 'X-Ujarimod-Client': 'e2e' }
    if (body) headers['Content-Type'] = 'application/json'
    if (this.cookie) headers.Cookie = this.cookie
    if (auth) headers.Authorization = `Bearer ${this.token}`
    const res = await fetch(WEB + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith('ujr_refresh='))
    if (cookie) this.cookie = cookie.split(';')[0]
    const text = await res.text()
    let data = {}
    try {
      data = text ? JSON.parse(text) : {}
    } catch {
      data = { text }
    }
    if (!res.ok) throw new HTTPError(path, res.status, data)
    return data
  }

  // firstFactor proves the email and returns the login step.
  async firstFactor() {
    // The resend interval is per address; wait it out.
    await until('a login code to be allowed', () =>
      this.api('/v1/login/email', { body: { email: this.email } }).then(() => true, (e) => {
        if (e.status === 429) return false
        throw e
      }), 10_000, 500)
    const code = await loginCode(this.email)
    return this.api('/v1/login/code', { body: { email: this.email, code } })
  }

  async signup() {
    const step = await this.firstFactor()
    const r = await this.api('/v1/login/signup', { body: { ticket: step.ticket, handle: this.handle, display_name: `Bot ${this.handle}` } })
    this.token = r.access_token
    this.id = r.account?.account_id ?? r.account_id ?? (await this.me()).account_id
    return this
  }

  me() {
    return this.api('/v1/me', { method: 'GET', auth: true })
  }

  // ---- gateway socket ----

  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(WS, 'ujr.client.v1')
      this.ws = ws
      this.closed = false
      ws.onopen = () => ws.send(JSON.stringify({ type: 'connection.authenticate', request_id: randomUUID(), token: this.token }))
      ws.onerror = () => reject(new Error(`${this.handle}: socket error`))
      ws.onclose = () => {
        this.closed = true
        for (const [, w] of this.waiters) w({ type: 'error', code: 'SOCKET_CLOSED' })
        this.waiters.clear()
        this.onClose?.()
      }
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data)
        if (m.type === 'connection.ready') return resolve(this)
        if (m.type === 'connection.reauth-required') return void this.reauth()
        if (m.request_id && this.waiters.has(m.request_id)) {
          this.waiters.get(m.request_id)(m)
          this.waiters.delete(m.request_id)
          return
        }
        if (m.type === 'game.updated') this.seen(m.payload)
        if (m.type === 'matchmaking.state') this.onMatch?.(m.payload)
        if (m.type === 'tournament.assignments') this.onAssignments(m.payload?.assignments ?? [])
        if (m.type === 'notification.changed') this.inboxChanged = true
      }
    })
  }

  async reauth() {
    const { access_token } = await this.api('/v1/session/refresh')
    this.token = access_token
    this.ws.send(JSON.stringify({ type: 'connection.authenticate', request_id: randomUUID(), token: access_token }))
  }

  close() {
    this.onClose = null
    this.stop = true
    this.ws?.close()
  }

  request(m, timeoutMs = 8_000) {
    return new Promise((resolve) => {
      const id = randomUUID()
      const timer = setTimeout(() => {
        this.waiters.delete(id)
        resolve({ type: 'error', code: 'CLIENT_TIMEOUT', message: m.type })
      }, timeoutMs)
      this.waiters.set(id, (r) => {
        clearTimeout(timer)
        resolve(r)
      })
      this.ws.send(JSON.stringify({ ...m, request_id: id }))
    })
  }

  // command sends a message with a fresh envelope and returns {code, outcome, payload, type}.
  async command(m) {
    const now = Date.now()
    const r = await this.request({ ...m, command_id: randomUUID(), issued_at: new Date(now).toISOString(), expires_at: new Date(now + 60_000).toISOString() })
    return { type: r.type, code: r.code ?? r.payload?.code ?? '', outcome: r.payload?.outcome ?? '', payload: r.payload, raw: r }
  }

  async query(m) {
    const r = await this.request(m)
    return { type: r.type, code: r.code ?? r.payload?.code ?? '', payload: r.payload ?? {}, raw: r }
  }

  // ---- play ----

  seen(s) {
    if (!s?.game_id) return
    const g = this.games.get(s.game_id)
    if (!g || BigInt(s.game_version) < BigInt(g.snap?.game_version ?? 0)) return
    g.snap = s
    if (this.autoplay && !this.frozen) void this.drive(g)
  }

  onAssignments(list) {
    this.assignments = list
    if (this.autoplay) for (const a of list) if (a.game_id) void this.openGame(a.game_id, `COLOR_${a.color}`, a.opponent_id)
  }

  async openGame(id, color, opponent) {
    if (this.games.has(id)) return this.games.get(id)
    const g = { id, color, opponent, snap: null, busy: false }
    this.games.set(id, g)
    const r = await this.request({ type: 'game.subscribe', game_id: id })
    if (r.type === 'game.snapshot') this.seen(r.payload)
    else this.games.delete(id)
    return g
  }

  // playGames starts bot behaviour: `strength` decides who resigns once
  // `plies` half moves are on the board.
  startAutoplay({ strength = 0, plies = 2 } = {}) {
    this.autoplay = true
    this.strength = strength
    this.plies = plies
    void this.refreshAssignments()
    this.poll = setInterval(() => void this.refreshAssignments(), 1500)
  }

  async refreshAssignments() {
    if (this.closed || this.stop) return
    const r = await this.query({ type: 'tournament.assignments' })
    if (r.type !== 'error') this.onAssignments(r.payload?.assignments ?? [])
    for (const g of this.games.values()) if (this.autoplay && !this.frozen) void this.drive(g)
  }

  stopAutoplay() {
    this.autoplay = false
    clearInterval(this.poll)
  }

  async drive(g) {
    const s = g.snap
    if (!s || g.busy || s.status !== 'GAME_STATUS_ACTIVE' || s.side_to_move !== g.color) return
    g.busy = true
    try {
      const opp = byId.get(g.opponent)?.strength ?? 0
      const r = (s.ply ?? 0) >= this.plies && this.strength < opp
        ? await this.gameAction(g, 'resign')
        : await this.gameAction(g, 'move', { uci: randomMove(s.fen) })
      if (r.payload?.snapshot) this.seen(r.payload.snapshot)
    } finally {
      g.busy = false
    }
    if (g.snap !== s) void this.drive(g)
  }

  gameAction(g, action, extra = {}) {
    const s = g.snap
    return this.command({ type: 'game.command', game_id: g.id, action, expected_version: s.game_version, expected_ply: s.ply ?? 0, ...extra })
  }

  async inbox(limit = 50) {
    const r = await this.query({ type: 'notification.inbox', limit })
    return r.payload?.items ?? []
  }

  async inboxTopics() {
    return (await this.inbox()).map((i) => i.topic)
  }
}

function randomMove(fen) {
  const chess = new Chess(fen)
  const moves = chess.moves({ verbose: true })
  const m = moves[Math.floor(Math.random() * moves.length)]
  return m.from + m.to + (m.promotion ?? '')
}

const byId = new Map()
async function player(label, strength = 0) {
  const a = new Account(label)
  await a.signup()
  await a.connect()
  a.strength = strength
  byId.set(a.id, a)
  return a
}
async function players(label, n, strengthOf = (i) => n - i) {
  const out = []
  for (let i = 0; i < n; i += 5) {
    out.push(...(await Promise.all(Array.from({ length: Math.min(5, n - i) }, (_, j) => player(label, strengthOf(i + j))))))
  }
  return out
}

function identityCLI(...args) {
  return execFileSync(ENGINE, ['exec', `${PROJECT}-identity-1`, '/identity', ...args], { encoding: 'utf8' })
}

// admin makes an account with the admin role and an operator-enrolled TOTP
// and logs it in through the TOTP step.
let cachedAdmin = null
async function admin() {
  if (cachedAdmin) return cachedAdmin
  const a = new Account('admin')
  await a.signup()
  const pre = a.token
  identityCLI('role', 'grant', a.email, 'admin', 'e2e run')
  a.token = pre
  const secret = /secret: (\S+)/.exec(identityCLI('totp', 'enroll', a.handle, '--reason', 'e2e run'))[1]
  a.totp = secret
  await a.totpLogin()
  await a.connect()
  byId.set(a.id, a)
  a.preTOTPToken = pre
  cachedAdmin = a
  return a
}
Account.prototype.totpLogin = async function () {
  const step = await this.firstFactor()
  if (step.status !== 'totp_required') throw new Error(`expected totp_required, got ${JSON.stringify(step)}`)
  // A code is good once per 30 s step; wait out a step already used.
  const code = totpCode(this.totp)
  if (this.lastCode === code) await sleep(31_000 - (Date.now() % 30_000))
  this.lastCode = totpCode(this.totp)
  const r = await this.api('/v1/login/totp', { body: { ticket: step.ticket, code: this.lastCode } })
  this.token = r.access_token
}

const ok = (r) => r.outcome === 'COMMAND_OUTCOME_APPLIED' && !r.code?.replace('ERROR_CODE_UNSPECIFIED', '')
const fmt = (r) => JSON.stringify({ type: r.type, code: r.code, outcome: r.outcome, msg: r.raw?.message })
const tget = async (who, id) => (await who.query({ type: 'tournament.get', tournament_id: id })).payload?.tournament
const waitStatus = (who, id, statuses, ms = 90_000) =>
  until(`tournament ${id} in ${statuses}`, async () => {
    const t = await tget(who, id)
    return [statuses].flat().includes(t?.status) ? t : null
  }, ms)

// Rating's table: place → points (sporting-rules §3).
const POINTS = {
  CHALLENGER: [[1, 1, 20], [2, 2, 15], [3, 3, 10], [4, 4, 7], [5, 5, 5]],
  OPEN_100: [[1, 1, 100], [2, 2, 60], [3, 3, 40], [4, 4, 30], [5, 5, 20], [6, 6, 18], [7, 7, 16], [8, 8, 14], [9, 9, 12], [10, 19, 10], [20, 29, 8], [30, 39, 7], [40, 49, 6], [50, 59, 5], [60, 69, 4], [70, 79, 3], [80, 89, 2], [90, 100, 1]],
}
const placePoints = (cat, place) => POINTS[cat].find(([a, b]) => place >= a && place <= b)?.[2] ?? 0

async function rankingRows(who) {
  const rows = []
  let cursor = ''
  do {
    const r = await who.query({ type: 'ranking.get', limit: 100, cursor })
    rows.push(...(r.payload?.rows ?? []))
    cursor = r.payload?.next_cursor ?? ''
  } while (cursor)
  return rows
}

// checkAwards compares final standings with Rating's ledger and the table.
async function checkAwards(viewer, finalRows, cat, field) {
  const expected = finalRows.map((r) => [r.player_id, r.disqualified || r.withdrawn ? 0 : placePoints(cat, r.rank)])
  const award = await until('awards in Rating', async () => {
    const res = await viewer.query({ type: 'ranking.player', player_id: finalRows[0].player_id })
    return res.payload?.awards?.length ? res : null
  }, 30_000)
  check(`Rating records an award for the winner (${cat})`, award.payload.awards[0].points === expected[0][1], award.payload.awards[0])
  let mismatch = null
  await until('Ranking table to reflect the awards', async () => {
    const rows = await rankingRows(viewer)
    const pts = new Map(rows.map((r) => [r.player?.player_id, r]))
    mismatch = expected.filter(([id, p]) => p > 0 && (pts.get(id)?.points !== p || pts.get(id)?.[field] !== p)).map(([id, p]) => ({ id, want: p, got: pts.get(id)?.points }))
    return mismatch.length === 0
  }, 30_000).catch(() => {})
  check(`Ranking table shows the amount from the ${cat} table for every placed player`, mismatch?.length === 0, mismatch)
}

// ---- flows ----

async function applyOrganizer(a) {
  return a.api('/v1/verifications/organizer', { auth: true, body: { first_name: 'Nino', last_name: 'Tester', phone: '+995555123456', email: a.email } })
}

async function makeOrganizer(adm, label) {
  const org = await player(label)
  await applyOrganizer(org)
  const list = await adm.api('/v1/admin/verifications?status=SUBMITTED&kind=ORGANIZER', { method: 'GET', auth: true })
  const req = list.requests.find((r) => r.handle === org.handle)
  await adm.api(`/v1/admin/verifications/${req.request_id}/decision`, { auth: true, body: { decision: 'APPROVE', expected_version: req.version } })
  return { org, req }
}

Account.prototype.organizerLogin = async function () {
  const step = await this.firstFactor()
  if (step.status !== 'totp_setup_required') throw new Error(`expected totp_setup_required, got ${JSON.stringify(step)}`)
  const setup = await this.api('/v1/login/totp/setup', { body: { ticket: step.ticket } })
  this.totp = setup.secret
  this.lastCode = totpCode(this.totp)
  const r = await this.api('/v1/login/totp/setup/confirm', { body: { ticket: step.ticket, code: this.lastCode } })
  this.token = r.access_token
  this.close()
  this.stop = false
  await this.connect()
}

const results = {} // shared with later flows

async function flowOrganizer() {
  const adm = await admin()

  // Admin TOTP: the session from before the TOTP step holds no admin powers.
  const preTOTP = new Account('x')
  preTOTP.token = adm.preTOTPToken
  const refused = await preTOTP.api('/v1/admin/verifications', { method: 'GET', auth: true }).catch((e) => e)
  check('admin review refuses a session that did not pass TOTP', refused.status === 403, refused)
  const listed = await adm.api('/v1/admin/verifications', { method: 'GET', auth: true })
  check('admin review answers after the TOTP login', Array.isArray(listed.requests), listed)

  const { org, req } = await makeOrganizer(adm, 'org')
  check('Organizer application reached the admin review', !!req, org.handle)
  const mine = await org.api('/v1/verifications/mine', { method: 'GET', auth: true })
  check('applicant sees the request as approved', mine.organizer?.status === 'APPROVED', mine)

  const me = await org.me()
  check('live session holds the role as pending, not usable', !(me.roles ?? []).includes('organizer') && (me.roles_pending ?? []).includes('organizer'), me)
  const before = await org.query({ type: 'tournament.my-challengers' })
  check('live session cannot use Organizer messages', before.code === 'FORBIDDEN', fmt(before))

  await org.organizerLogin()
  const after = await org.me()
  check('next login sets up TOTP and gives the role', (after.roles ?? []).includes('organizer'), after)
  org.close(); org.stop = false
  await sleep(31_000 - (Date.now() % 30_000))
  await org.totpLogin()
  await org.connect()
  check('the login after that uses the normal TOTP step', ((await org.me()).roles ?? []).includes('organizer'))

  // Refusals.
  const badRounds = await org.command({ type: 'tournament.create-challenger', name: `Bad ${RUN}`, pool: BLITZ, rounds: 2, starts_at: wholeMinute(60_000) })
  check('Challenger with too few rounds is refused', badRounds.code === 'ERROR_CODE_INVALID_ARGUMENT', fmt(badRounds))
  const near = await org.command({ type: 'tournament.create-challenger', name: `Near ${RUN}`, pool: BLITZ, rounds: 3, starts_at: iso(1_000) })
  check('Challenger below the minimum lead time is refused', near.code === 'ERROR_CODE_INVALID_ARGUMENT', fmt(near))

  // A full field: 21 players, seat cap 20, minimum 10.
  const field = await players('c', 21)
  const created = await org.command({ type: 'tournament.create-challenger', name: `Challenger ${RUN}`, pool: BLITZ, rounds: 3, starts_at: wholeMinute(15_000) })
  const t = created.payload?.tournament
  check('Organizer creates a Challenger', ok(created) && !!t, fmt(created))
  check('it has 20 seats, minimum 10, the Organizer and category CHALLENGER', t.max_entries === 20 && t.min_entries === 10 && t.organizer_id === org.id && t.category === 'TOURNAMENT_CATEGORY_CHALLENGER', t)
  const second = await org.command({ type: 'tournament.create-challenger', name: `Second ${RUN}`, pool: BLITZ, rounds: 3, starts_at: wholeMinute(120_000) })
  check('a second Challenger in the same week is refused', second.code === 'ERROR_CODE_WEEKLY_LIMIT', fmt(second))

  // Organizer block.
  const blocked = field[20]
  const blockR = await org.command({ type: 'tournament.block-entrant', player_id: blocked.id, handle: blocked.handle })
  check('Organizer blocks a player', ok(blockR), fmt(blockR))
  const refusedEntry = await blocked.command({ type: 'tournament.register', tournament_id: t.tournament_id })
  check('the blocked player cannot register (ENTRY_REFUSED)', refusedEntry.code === 'ERROR_CODE_ENTRY_REFUSED', fmt(refusedEntry))
  const blocks = await org.query({ type: 'tournament.organizer-blocks' })
  check('the block is on the Organizer list', JSON.stringify(blocks.payload).includes(blocked.id), fmt(blocks))

  const regs = await Promise.all(field.slice(0, 20).map((p) => p.command({ type: 'tournament.register', tournament_id: t.tournament_id })))
  const failedRegs = regs.filter((r) => !ok(r))
  check('20 players register', failedRegs.length === 0, failedRegs.map(fmt))
  await org.command({ type: 'tournament.unblock-entrant', player_id: blocked.id })
  const full = await blocked.command({ type: 'tournament.register', tournament_id: t.tournament_id })
  check('after the unblock the 21st player gets FULL', full.code === 'ERROR_CODE_FULL', fmt(full))
  const notOwner = await field[0].query({ type: 'tournament.my-challengers' })
  check('a plain player gets no Organizer list', notOwner.code === 'FORBIDDEN', fmt(notOwner))

  field.slice(0, 20).forEach((p) => p.startAutoplay({ strength: p.strength }))
  const done = await waitStatus(org, t.tournament_id, ['TOURNAMENT_STATUS_COMPLETED', 'TOURNAMENT_STATUS_CANCELLED', 'TOURNAMENT_STATUS_ON_HOLD'], 240_000)
  check('the Challenger runs to COMPLETED', done.status === 'TOURNAMENT_STATUS_COMPLETED', done)
  const st = await org.query({ type: 'tournament.standings', tournament_id: t.tournament_id })
  const rows = st.payload?.standings?.rows ?? []
  check('final standings have every entrant, marked final', rows.length === 20 && st.payload?.standings?.final, st.payload?.standings)
  await checkAwards(org, rows, 'CHALLENGER', 'challenger_points')
  const winner = byId.get(rows[0].player_id)
  await until('tournament notices in the winner inbox', async () => {
    const topics = await winner.inboxTopics()
    return ['TOPIC_TOURNAMENT_REGISTERED', 'TOPIC_TOURNAMENT_ROUND_PAIRED', 'TOPIC_TOURNAMENT_RESULT'].every((x) => topics.includes(x))
  }, 20_000).then(() => check('inbox: registered, round paired, result', true)).catch(async () => check('inbox: registered, round paired, result', false, await winner.inboxTopics()))
  field.forEach((p) => { p.stopAutoplay(); p.close() })

  // Minimum entries: below 10 at the close cancels automatically.
  const { org: org2 } = await makeOrganizer(adm, 'orgb')
  await org2.organizerLogin()
  const one = await player('few')
  const few = await org2.command({ type: 'tournament.create-challenger', name: `Few ${RUN}`, pool: BLITZ, rounds: 3, starts_at: wholeMinute(10_000) })
  check('a second Organizer creates a Challenger', ok(few), fmt(few))
  const reg = await one.command({ type: 'tournament.register', tournament_id: few.payload.tournament.tournament_id })
  check('one player registers', ok(reg), fmt(reg))
  const cancelled = await waitStatus(org2, few.payload.tournament.tournament_id, ['TOURNAMENT_STATUS_CANCELLED', 'TOURNAMENT_STATUS_RUNNING', 'TOURNAMENT_STATUS_COMPLETED'], 90_000)
  check('below the minimum at the close it is cancelled automatically', cancelled.status === 'TOURNAMENT_STATUS_CANCELLED', cancelled)
  await until('cancel notice', async () => (await one.inboxTopics()).includes('TOPIC_TOURNAMENT_CANCELLED'), 15_000)
    .then(() => check('the registered player gets a cancellation notice', true))
    .catch(() => check('the registered player gets a cancellation notice', false))
  one.close()
}

async function flowMain() {
  const adm = await admin()
  const series = `e2e-${RUN}`
  const noSeries = await adm.command({ type: 'tournament.create', name: `No series ${RUN}`, pool: BLITZ, rounds: 3, starts_at: iso(30_000), category: 'OPEN_100', round_pause_ms: 1000 })
  check('Open 100 without a series is refused', noSeries.code === 'ERROR_CODE_INVALID_ARGUMENT', fmt(noSeries))
  const field = await players('m', 8)
  const notAdmin = await field[0].command({ type: 'tournament.create', name: `Mine ${RUN}`, pool: BLITZ, rounds: 3, starts_at: iso(30_000), category: 'OPEN_100', series_id: series })
  check('a player cannot create a main tournament', notAdmin.code === 'FORBIDDEN', fmt(notAdmin))
  const c = await adm.command({ type: 'tournament.create', name: `Open ${RUN}`, pool: BLITZ, rounds: 3, starts_at: iso(15_000), category: 'OPEN_100', series_id: series, round_pause_ms: 1000 })
  check('admin creates an Open 100 with a series', ok(c), fmt(c))
  const t = c.payload.tournament
  const regs = await Promise.all(field.map((p) => p.command({ type: 'tournament.register', tournament_id: t.tournament_id })))
  check('8 players register', regs.every(ok), regs.filter((r) => !ok(r)).map(fmt))
  field.forEach((p) => p.startAutoplay({ strength: p.strength }))
  const done = await waitStatus(adm, t.tournament_id, ['TOURNAMENT_STATUS_COMPLETED', 'TOURNAMENT_STATUS_CANCELLED', 'TOURNAMENT_STATUS_ON_HOLD'], 180_000)
  check('bots play it to COMPLETED', done.status === 'TOURNAMENT_STATUS_COMPLETED', done)
  const st = await adm.query({ type: 'tournament.standings', tournament_id: t.tournament_id })
  const rows = st.payload?.standings?.rows ?? []
  check('final standings: 8 rows, 3 rounds played', rows.length === 8 && st.payload.standings.final && st.payload.standings.after_round === 3, st.payload)
  check('the strongest bot won with 3/3', byId.get(rows[0].player_id)?.strength === 8 && rows[0].points_half === 6, rows[0])
  await checkAwards(adm, rows, 'OPEN_100', 'open100_points')
  const p = await adm.query({ type: 'tournament.pairings', tournament_id: t.tournament_id, round: 1 })
  check('round 1 pairings are readable with games', (p.payload?.pairings ?? []).length === 4 && p.payload.pairings.every((x) => x.game_id), p.payload)
  const winner = byId.get(rows[0].player_id)
  const inbox = await until('result notice', async () => {
    const items = await winner.inbox()
    return items.some((i) => i.topic === 'TOPIC_TOURNAMENT_RESULT') ? items : null
  }, 20_000).catch(() => [])
  const result = inbox.find((i) => i.topic === 'TOPIC_TOURNAMENT_RESULT')
  check('the winner gets a result notice with Georgian text and a link', !!result?.title && !!result?.body && result?.link?.includes(t.tournament_id), inbox)
  results.main = { t, rows, field, firstRound: p.payload?.pairings ?? [] }
  field.forEach((x) => x.stopAutoplay())
}

async function finishedFriendly(a, b, pool = BLITZ) {
  const started = await startFriendly(a, b, pool)
  const [white, black, gw, gb] = started
  // Fool's mate, played through the Gateway.
  for (const [who, g, uci] of [[white, gw, 'f2f3'], [black, gb, 'e7e5'], [white, gw, 'g2g4'], [black, gb, 'd8h4']]) {
    await until('turn', async () => {
      const r = await who.request({ type: 'game.sync', game_id: g.id })
      if (r.type === 'game.snapshot') who.seen(r.payload)
      return g.snap?.side_to_move === g.color
    }, 10_000, 100)
    const r = await who.gameAction(g, 'move', { uci })
    if (!ok(r)) throw new Error(`move ${uci}: ${fmt(r)}`)
    if (r.payload?.snapshot) who.seen(r.payload.snapshot)
  }
  return { gameId: gw.id, white, black }
}

// startFriendly queues both players and returns [white, black, whiteGame, blackGame].
async function startFriendly(a, b, pool = BLITZ) {
  const matched = (who) => new Promise((resolve) => {
    const prev = who.onMatch
    who.onMatch = (s) => {
      if (s?.match?.game_id) {
        who.onMatch = prev
        resolve(s.match)
      }
    }
  })
  const pa = matched(a), pb = matched(b)
  const ja = await a.command({ type: 'matchmaking.join', pool })
  const jb = await b.command({ type: 'matchmaking.join', pool })
  if (!ok(ja) || !ok(jb)) throw new Error(`join: ${fmt(ja)} ${fmt(jb)}`)
  const [ma, mb] = await Promise.race([Promise.all([pa, pb]), sleep(30_000).then(() => { throw new Error('no match within 30 s') })])
  const ga = await a.openGame(ma.game_id, ma.color, b.id)
  const gb = await b.openGame(mb.game_id, mb.color, a.id)
  await until('both see the game', async () => {
    for (const [w, g] of [[a, ga], [b, gb]]) {
      const r = await w.request({ type: 'game.sync', game_id: g.id })
      if (r.type === 'game.snapshot') w.seen(r.payload)
    }
    return ga.snap?.status === 'GAME_STATUS_ACTIVE' && gb.snap?.status === 'GAME_STATUS_ACTIVE'
  }, 20_000)
  return ma.color === 'COLOR_WHITE' ? [a, b, ga, gb] : [b, a, gb, ga]
}

async function flowParticipation() {
  const adm = await admin()
  const [a, b, c] = await players('p', 3)
  const [d] = await players('q', 1)

  // Registered for a tournament about to start → search refused.
  const near = await adm.command({ type: 'tournament.create', name: `Near ${RUN}`, pool: BLITZ, rounds: 1, starts_at: iso(600_000), category: 'OPEN_100', series_id: `near-${RUN}`, round_pause_ms: 1000 })
  await d.command({ type: 'tournament.register', tournament_id: near.payload.tournament.tournament_id })
  const refused = await d.command({ type: 'matchmaking.join', pool: BLITZ })
  check('a player registered for a tournament starting within 15 min is refused a search', refused.code === 'ERROR_CODE_IN_TOURNAMENT', fmt(refused))
  await d.command({ type: 'tournament.withdraw', tournament_id: near.payload.tournament.tournament_id })
  await adm.command({ type: 'tournament.cancel', tournament_id: near.payload.tournament.tournament_id, expected_version: (await tget(adm, near.payload.tournament.tournament_id)).version, reason: 'e2e cleanup' })
  const free = await d.command({ type: 'matchmaking.join', pool: BLITZ })
  check('after the withdrawal the search is accepted', ok(free), fmt(free))
  const ticket = free.payload?.state?.ticket
  const left = await d.command({ type: 'matchmaking.cancel', ticket_id: ticket?.ticket_id, expected_ticket_version: ticket?.version })
  check('and can be cancelled', ok(left), fmt(left))
  d.close()

  // In a Friendly when the round starts → forfeit after the grace.
  const [white, black, gw, gb] = await startFriendly(a, b)
  check('two players are in a live Friendly', gw.snap?.status === 'GAME_STATUS_ACTIVE')
  const created = await adm.command({ type: 'tournament.create', name: `Forfeit ${RUN}`, pool: BLITZ, rounds: 1, starts_at: iso(6_000), category: 'OPEN_100', series_id: `forfeit-${RUN}`, round_pause_ms: 1000 })
  const t = created.payload.tournament
  const inFriendly = white
  const rs = await Promise.all([inFriendly.command({ type: 'tournament.register', tournament_id: t.tournament_id }), c.command({ type: 'tournament.register', tournament_id: t.tournament_id })])
  check('the Friendly player and another register', rs.every(ok), rs.map(fmt))
  c.startAutoplay({ strength: 1 })
  const done = await waitStatus(adm, t.tournament_id, ['TOURNAMENT_STATUS_COMPLETED', 'TOURNAMENT_STATUS_ON_HOLD', 'TOURNAMENT_STATUS_CANCELLED'], 60_000)
  check('the round closes without waiting for the Friendly', done.status === 'TOURNAMENT_STATUS_COMPLETED', done)
  const p = await adm.query({ type: 'tournament.pairings', tournament_id: t.tournament_id, round: 1 })
  const pr = p.payload?.pairings?.[0]
  const otherWon = pr?.result === (pr?.white_player_id === c.id ? 'PAIRING_RESULT_WHITE_WIN' : 'PAIRING_RESULT_BLACK_WIN')
  check('the pairing has no game and the other player wins it (forfeit)', !pr?.game_id && otherWon, p.payload)
  const st = await adm.query({ type: 'tournament.standings', tournament_id: t.tournament_id })
  const rows = st.payload?.standings?.rows ?? []
  const pts = Object.fromEntries(rows.map((r) => [r.player_id, r.points_half ?? 0]))
  check('the player in the Friendly loses the round; the other wins it', (pts[inFriendly.id] ?? 0) === 0 && pts[c.id] === 2, rows)
  const stillOn = await white.request({ type: 'game.sync', game_id: gw.id })
  check('the Friendly game is untouched', stillOn.payload?.status === 'GAME_STATUS_ACTIVE', stillOn)
  const mv = await white.gameAction(gw, 'move', { uci: randomMove(gw.snap.fen) })
  check('and can still be played', ok(mv), fmt(mv))
  if (mv.payload?.snapshot) { white.seen(mv.payload.snapshot); gb.snap = null }
  const r = await white.gameAction(gw, 'resign')
  check('and finished', ok(r), fmt(r))
  ;[a, b, c].forEach((x) => { x.stopAutoplay(); x.close() })
  void black
}

async function flowBlock() {
  const [p, q, r] = await players('b', 3)
  const pool = { initial_ms: 60_000, increment_ms: 0, rated: false }
  const self = await p.command({ type: 'matchmaking.block', player_id: p.id, handle: p.handle })
  check('blocking yourself is refused', self.type === 'error', fmt(self))
  const b = await p.command({ type: 'matchmaking.block', player_id: q.id, handle: q.handle })
  check('P blocks Q', ok(b), fmt(b))
  const mine = await p.query({ type: 'matchmaking.blocks' })
  check('the block is on P\'s list', JSON.stringify(mine.payload).includes(q.id), fmt(mine))

  // Both queue; nothing may pair them. Then R arrives and takes one of them.
  let pMatch = null, qMatch = null, rMatch = null
  p.onMatch = (s) => { if (s?.match?.game_id) pMatch = s.match }
  q.onMatch = (s) => { if (s?.match?.game_id) qMatch = s.match }
  r.onMatch = (s) => { if (s?.match?.game_id) rMatch = s.match }
  const jp = await p.command({ type: 'matchmaking.join', pool })
  const jq = await q.command({ type: 'matchmaking.join', pool })
  check('both are in the queue', ok(jp) && ok(jq), [fmt(jp), fmt(jq)])
  await sleep(8_000)
  check('blocked players never pair in 8 s of waiting', !pMatch && !qMatch, { pMatch, qMatch })
  const jr = await r.command({ type: 'matchmaking.join', pool })
  check('a third player joins', ok(jr), fmt(jr))
  await until('R to be matched', async () => rMatch, 15_000).catch(() => {})
  check('the third player is paired with one of them', !!rMatch && [p.id, q.id].includes(rMatch.opponent_player_id), rMatch)

  // Profile hidden both ways.
  for (const [viewer, other, label] of [[q, p, 'blocked sees blocker'], [p, q, 'blocker sees blocked']]) {
    const byHandle = await viewer.query({ type: 'player.get', handle: other.handle })
    check(`profile by handle is hidden (${label})`, byHandle.code === 'ERROR_CODE_NOT_FOUND', fmt(byHandle))
    const byId_ = await viewer.query({ type: 'player.get', player_id: other.id })
    check(`profile by id is hidden (${label})`, byId_.code === 'ERROR_CODE_NOT_FOUND', fmt(byId_))
    const games = await viewer.query({ type: 'player.games', player_id: other.id })
    check(`games list is hidden (${label})`, games.code === 'ERROR_CODE_NOT_FOUND', fmt(games))
    const search = await viewer.query({ type: 'player.search', prefix: other.handle })
    check(`handle search hides them (${label})`, !(search.payload?.players ?? []).some((x) => x.player_id === other.id), search.payload)
  }
  const visible = await r.query({ type: 'player.get', handle: p.handle })
  check('a third player still sees the profile', !visible.code || visible.code === 'ERROR_CODE_UNSPECIFIED', fmt(visible))

  // Hiding fails closed while Matchmaking is down; signed-out reads go on.
  execFileSync(ENGINE, ['stop', `${PROJECT}-matchmaking-1`], { encoding: 'utf8' })
  try {
    const down = await r.query({ type: 'player.get', handle: p.handle })
    check('with Matchmaking down a signed-in profile read is refused', down.code === 'DEPENDENCY_UNAVAILABLE', fmt(down))
    const downSearch = await r.query({ type: 'player.search', prefix: p.handle })
    check('and a signed-in search too', downSearch.code === 'DEPENDENCY_UNAVAILABLE', fmt(downSearch))
    const pub = await fetch(`${WEB}/public/v1/players/${p.handle}`)
    check('a signed-out read still answers', pub.status === 200, pub.status)
  } finally {
    execFileSync(ENGINE, ['start', `${PROJECT}-matchmaking-1`], { encoding: 'utf8' })
    await waitContainerHealthy('matchmaking')
  }

  const u = await p.command({ type: 'matchmaking.unblock', player_id: q.id })
  check('P unblocks Q', ok(u), fmt(u))
  const again = await until('profile visible', async () => {
    const x = await q.query({ type: 'player.get', handle: p.handle })
    return !x.code || x.code === 'ERROR_CODE_UNSPECIFIED' ? x : null
  }, 5_000).catch(() => null)
  check('the profile is visible again', !!again)
  ;[p, q, r].forEach((x) => { x.onMatch = null; x.close() })
}

// checkPrivate: nothing in a player's inbox names the reporter or rationale.
function leaks(items, secrets) {
  const text = JSON.stringify(items)
  return secrets.filter((s) => s && text.includes(s))
}

async function flowFairPlay() {
  const adm = await admin()
  const RATIONALE = `rationale-secret-${RUN}`
  const DESCRIPTION = `report-text-secret-${RUN}`
  const open = async () => {
    const c = await adm.command({ type: 'tournament.create', name: `Later ${RUN}`, pool: BLITZ, rounds: 1, starts_at: iso(600_000), category: 'OPEN_100', series_id: `later-${RUN}-${Math.random().toString(36).slice(2, 6)}`, round_pause_ms: 1000 })
    return c.payload.tournament
  }

  // Friendly report.
  const [a, b] = await players('f', 2)
  const { gameId, white, black } = await finishedFriendly(a, b)
  const acc = white, rep = black // White was mated; Black reports White.
  const notPlayer = await (await player('g')).command({ type: 'fairplay.report', game_id: gameId, accused_id: acc.id, category: 'CHEATING', description: 'not my game' })
  check('someone who did not play cannot report the game', !ok(notPlayer), fmt(notPlayer))
  const fr = await until('Fair Play to know the finished game', async () => {
    const r = await rep.command({ type: 'fairplay.report', game_id: gameId, accused_id: acc.id, category: 'CHEATING', description: DESCRIPTION })
    return ok(r) ? r : null
  }, 15_000, 500).catch(() => null)
  check('Friendly report accepted', !!fr, 'report kept being refused')
  const cases = await adm.query({ type: 'fairplay.cases', statuses: ['OPEN'], limit: 50 })
  const kase = (cases.payload?.cases ?? []).find((c) => c.game_id === gameId)
  check('admin sees a FRIENDLY case for the game', kase?.kind === 'CASE_KIND_FRIENDLY', cases.payload)
  const plain = await rep.query({ type: 'fairplay.cases' })
  check('a player cannot list cases', plain.code === 'FORBIDDEN', fmt(plain))
  const dec = await adm.command({ type: 'fairplay.decide', case_id: kase.case_id, expected_version: kase.version, finding: 'VIOLATION_CONFIRMED', rationale: RATIONALE })
  check('admin decides VIOLATION_CONFIRMED', ok(dec), fmt(dec))
  const detail = await adm.query({ type: 'fairplay.case', case_id: kase.case_id })
  const sanction = detail.payload?.sanctions?.find((s) => s.scope === 'SANCTION_SCOPE_TOURNAMENT_REGISTRATION')
  check('a tournament-registration bar exists', sanction?.status === 'SANCTION_STATUS_ACTIVE', detail.payload)
  const later = await open()
  const barred = await until('the bar to reach Tournament', async () => {
    const r = await acc.command({ type: 'tournament.register', tournament_id: later.tournament_id })
    return r.code === 'ERROR_CODE_PLAYER_RESTRICTED' ? r : null
  }, 15_000, 500).catch(() => null)
  check('the sanctioned player is barred from registering', !!barred)
  const rev = await adm.command({ type: 'fairplay.revoke-sanction', sanction_id: sanction.sanction_id, expected_version: sanction.revision, reason: 'e2e revoke' })
  check('admin revokes the sanction', ok(rev), fmt(rev))
  const allowed = await until('the revoke to reach Tournament', async () => {
    const r = await acc.command({ type: 'tournament.register', tournament_id: later.tournament_id })
    return ok(r) ? r : null
  }, 15_000, 500).catch(() => null)
  check('after the revoke they can register', !!allowed)
  await acc.command({ type: 'tournament.withdraw', tournament_id: later.tournament_id })
  const res = await adm.command({ type: 'fairplay.restore-sanction', sanction_id: sanction.sanction_id, expected_version: rev.payload?.sanction?.revision, reason: 'e2e restore' })
  check('admin restores the sanction', ok(res), fmt(res))
  const barredAgain = await until('the restore to reach Tournament', async () => {
    const r = await acc.command({ type: 'tournament.register', tournament_id: later.tournament_id })
    return r.code === 'ERROR_CODE_PLAYER_RESTRICTED' ? r : null
  }, 15_000, 500).catch(() => null)
  check('after the restore they are barred again', !!barredAgain)
  const want = ['TOPIC_FAIRPLAY_DECISION', 'TOPIC_FAIRPLAY_SANCTION_REVOKED', 'TOPIC_FAIRPLAY_SANCTION_RESTORED']
  const accInbox = await until('accused notices', async () => {
    const items = await acc.inbox()
    return want.every((x) => items.some((i) => i.topic === x)) ? items : null
  }, 15_000).catch(async () => acc.inbox())
  check('accused inbox: decision, revoked, restored', want.every((x) => accInbox.some((i) => i.topic === x)), accInbox.map((i) => i.topic))
  const repInbox = await until('reporter notices', async () => {
    const items = await rep.inbox()
    return items.some((i) => i.topic === 'TOPIC_FAIRPLAY_REPORT_REVIEWED') ? items : null
  }, 15_000).catch(async () => rep.inbox())
  check('reporter inbox: received and reviewed', repInbox.some((i) => i.topic === 'TOPIC_FAIRPLAY_REPORT_RECEIVED') && repInbox.some((i) => i.topic === 'TOPIC_FAIRPLAY_REPORT_REVIEWED'), repInbox.map((i) => i.topic))
  const leak = leaks(accInbox, [RATIONALE, DESCRIPTION, rep.id, rep.handle, kase.case_id])
  check('accused notices never name the reporter, rationale or report text', leak.length === 0, leak)
  const leak2 = leaks(repInbox, [RATIONALE, DESCRIPTION, kase.case_id, 'VIOLATION'])
  check('reporter notices carry no rationale, case id or finding', leak2.length === 0, leak2)
  const my = await rep.query({ type: 'fairplay.my-reports' })
  const mine = my.payload?.reports?.find((r) => r.game_id === gameId)
  check('reporter sees only their report and its status', !!mine && !JSON.stringify(mine).includes(RATIONALE) && !('finding' in mine), my.payload)
  const notice = await adm.command({ type: 'tournament.cancel', tournament_id: later.tournament_id, expected_version: (await tget(adm, later.tournament_id)).version, reason: 'e2e cleanup' })
  void notice

  // Tournament game report: a small completed tournament.
  const field = await players('t', 4)
  const c = await adm.command({ type: 'tournament.create', name: `FP ${RUN}`, pool: BLITZ, rounds: 2, starts_at: iso(8_000), category: 'OPEN_100', series_id: `fp-${RUN}`, round_pause_ms: 1000 })
  const t = c.payload.tournament
  await Promise.all(field.map((p) => p.command({ type: 'tournament.register', tournament_id: t.tournament_id })))
  field.forEach((p) => p.startAutoplay({ strength: p.strength }))
  await waitStatus(adm, t.tournament_id, 'TOURNAMENT_STATUS_COMPLETED', 120_000)
  field.forEach((p) => p.stopAutoplay())
  const st0 = await adm.query({ type: 'tournament.standings', tournament_id: t.tournament_id })
  const winner = byId.get(st0.payload.standings.rows[0].player_id)
  const pairs = await adm.query({ type: 'tournament.pairings', tournament_id: t.tournament_id, round: 1 })
  const pairing = pairs.payload.pairings.find((x) => x.white_player_id === winner.id || x.black_player_id === winner.id)
  const reporter = byId.get(pairing.white_player_id === winner.id ? pairing.black_player_id : pairing.white_player_id)
  const tr = await until('Fair Play to accept the report', async () => {
    const r = await reporter.command({ type: 'fairplay.report', game_id: pairing.game_id, accused_id: winner.id, category: 'CHEATING', description: DESCRIPTION })
    return ok(r) ? r : null
  }, 15_000, 500).catch(() => null)
  check('report on a tournament game accepted', !!tr)
  const tc = await adm.query({ type: 'fairplay.cases', statuses: ['OPEN'], limit: 50 })
  const tcase = (tc.payload?.cases ?? []).find((x) => x.tournament_id === t.tournament_id && x.accused_id === winner.id)
  check('admin sees the tournament case', !!tcase, tc.payload)
  const td = await adm.command({ type: 'fairplay.decide', case_id: tcase.case_id, expected_version: tcase.version, finding: 'VIOLATION_CONFIRMED', rationale: RATIONALE })
  check('admin confirms the violation', ok(td), fmt(td))
  const st1 = await until('disqualification in the standings', async () => {
    const r = await adm.query({ type: 'tournament.standings', tournament_id: t.tournament_id })
    return r.payload?.standings?.rows?.find((x) => x.player_id === winner.id)?.disqualified ? r : null
  }, 20_000).catch(() => null)
  check('the player is disqualified in the standings, a new revision', st1 && st1.payload.standings.revision === 2, st1?.payload)
  const award = await until('corrected award', async () => {
    const r = await adm.query({ type: 'ranking.player', player_id: winner.id })
    const a0 = (r.payload?.awards ?? []).find((x) => x.tournament_id === t.tournament_id)
    return a0?.revision === 2 ? a0 : null
  }, 20_000).catch(() => null)
  check('the disqualified player earns 0 Ranking points', award?.points === undefined || award?.points === 0, award)
  const tcd = await adm.query({ type: 'fairplay.case', case_id: tcase.case_id })
  const bar = tcd.payload?.sanctions?.find((s) => s.scope === 'SANCTION_SCOPE_TOURNAMENT_REGISTRATION')
  check('a registration bar follows the disqualification', bar?.status === 'SANCTION_STATUS_ACTIVE', tcd.payload)
  const wInbox = await until('disqualified notice', async () => {
    const items = await winner.inbox()
    return items.some((i) => i.topic === 'TOPIC_TOURNAMENT_DISQUALIFIED') ? items : null
  }, 15_000).catch(async () => winner.inbox())
  const dq = wInbox.find((i) => i.topic === 'TOPIC_TOURNAMENT_DISQUALIFIED')
  check('accused inbox: disqualified, and the notice has text', !!dq?.title && !!dq?.body, wInbox.map((i) => i.topic))
  const lk = leaks(wInbox, [RATIONALE, DESCRIPTION, reporter.handle])
  check('its notices never name the reporter or rationale', lk.length === 0, lk)
  const rv = await adm.command({ type: 'fairplay.revoke-sanction', sanction_id: bar.sanction_id, expected_version: bar.revision, reason: 'e2e revoke' })
  check('admin revokes the bar', ok(rv), fmt(rv))
  const later2 = await open()
  const free = await until('revoke effect', async () => {
    const r = await winner.command({ type: 'tournament.register', tournament_id: later2.tournament_id })
    return ok(r) ? r : null
  }, 15_000, 500).catch(() => null)
  check('after the revoke they can register again', !!free)
  await winner.command({ type: 'tournament.withdraw', tournament_id: later2.tournament_id })
  await adm.command({ type: 'tournament.cancel', tournament_id: later2.tournament_id, expected_version: (await tget(adm, later2.tournament_id)).version, reason: 'e2e cleanup' })
  field.forEach((p) => p.close())
  ;[a, b].forEach((p) => p.close())

  // Live removal from a running tournament.
  const live = await players('l', 2)
  const lc = await adm.command({ type: 'tournament.create', name: `Live ${RUN}`, pool: BLITZ, rounds: 1, starts_at: iso(6_000), category: 'OPEN_100', series_id: `live-${RUN}`, round_pause_ms: 1000 })
  const lt = lc.payload.tournament
  await Promise.all(live.map((p) => p.command({ type: 'tournament.register', tournament_id: lt.tournament_id })))
  await waitStatus(adm, lt.tournament_id, 'TOURNAMENT_STATUS_RUNNING', 30_000)
  const seats = await until('games', async () => {
    const out = []
    for (const p of live) {
      const r = await p.query({ type: 'tournament.assignments' })
      const x = (r.payload?.assignments ?? []).find((y) => y.game_id)
      if (!x) return null
      out.push({ p, g: await p.openGame(x.game_id, `COLOR_${x.color}`, x.opponent_id) })
    }
    return out
  }, 30_000)
  const sync = async ({ p, g }) => {
    const r = await p.request({ type: 'game.sync', game_id: g.id })
    if (r.type === 'game.snapshot') p.seen(r.payload)
    return g.snap
  }
  await until('active', async () => (await Promise.all(seats.map(sync))).every((x) => x?.status === 'GAME_STATUS_ACTIVE'), 15_000)
  const removed = seats.find((x) => x.g.snap.side_to_move === x.g.color)
  const rm = await adm.command({ type: 'fairplay.remove-live', tournament_id: lt.tournament_id, player_id: removed.p.id, rationale: RATIONALE })
  check('admin removes a player from the running tournament', ok(rm), fmt(rm))
  const blockedMove = await until('the move block to reach the Gateway', async () => {
    await sync(removed)
    const r = await removed.p.gameAction(removed.g, 'move', { uci: randomMove(removed.g.snap.fen) })
    return r.code === 'PLAY_RESTRICTED' ? r : null
  }, 15_000, 500).catch(() => null)
  check('their moves are refused with PLAY_RESTRICTED', !!blockedMove)
  const dqEntry = await until('disqualified entry', async () => {
    const r = await removed.p.inbox()
    return r.find((i) => i.topic === 'TOPIC_TOURNAMENT_DISQUALIFIED') ?? null
  }, 15_000).catch(() => null)
  check('they get a disqualified notice', !!dqEntry)
  await sync(removed)
  const resign = await removed.p.gameAction(removed.g, 'resign')
  check('they can still resign', ok(resign), fmt(resign))
  await waitStatus(adm, lt.tournament_id, 'TOURNAMENT_STATUS_COMPLETED', 30_000)
  const lst = await adm.query({ type: 'tournament.standings', tournament_id: lt.tournament_id })
  check('the final standings mark them disqualified', lst.payload?.standings?.rows?.find((x) => x.player_id === removed.p.id)?.disqualified, lst.payload)
  live.forEach((p) => p.close())
}

const clockOf = (s) => ({ w: s.clocks?.white_remaining_ms, b: s.clocks?.black_remaining_ms })
function restart(service) {
  execFileSync(ENGINE, ['restart', `${PROJECT}-${service}-1`], { encoding: 'utf8' })
}
async function waitContainerHealthy(service) {
  await until(`${service} healthy`, () => {
    const s = execFileSync(ENGINE, ['inspect', '--format', '{{.State.Health.Status}}', `${PROJECT}-${service}-1`], { encoding: 'utf8' }).trim()
    return s === 'healthy'
  }, 60_000, 500)
}

async function reconnect(acct) {
  acct.games.clear()
  await until(`${acct.handle} reconnect`, async () => {
    try {
      await acct.connect()
      return true
    } catch {
      return false
    }
  }, 45_000, 1000)
}

async function flowPause() {
  const adm = await admin()
  const field = await players('h', 4)
  const c = await adm.command({ type: 'tournament.create', name: `Hold ${RUN}`, pool: { ...BLITZ }, rounds: 2, starts_at: iso(8_000), category: 'OPEN_100', series_id: `hold-${RUN}`, round_pause_ms: 1000 })
  const t = c.payload.tournament
  await Promise.all(field.map((p) => p.command({ type: 'tournament.register', tournament_id: t.tournament_id })))
  await waitStatus(adm, t.tournament_id, 'TOURNAMENT_STATUS_RUNNING', 30_000)
  // Everyone opens their game; each plays one move so clocks are running.
  const seats = await until('round 1 games', async () => {
    const out = []
    for (const p of field) {
      const r = await p.query({ type: 'tournament.assignments' })
      const a = (r.payload?.assignments ?? []).find((x) => x.game_id)
      if (!a) return null
      out.push(await p.openGame(a.game_id, `COLOR_${a.color}`, a.opponent_id).then((g) => ({ p, g })))
    }
    return out
  }, 30_000)
  const sync = async ({ p, g }) => {
    const r = await p.request({ type: 'game.sync', game_id: g.id })
    if (r.type === 'game.snapshot') p.seen(r.payload)
    return g.snap
  }
  await until('games active', async () => (await Promise.all(seats.map(sync))).every((s) => s?.status === 'GAME_STATUS_ACTIVE'), 20_000)
  const moveOnce = async (s) => {
    await sync(s)
    if (s.g.snap.side_to_move !== s.g.color) return null
    const r = await s.p.gameAction(s.g, 'move', { uci: randomMove(s.g.snap.fen) })
    if (r.payload?.snapshot) s.p.seen(r.payload.snapshot)
    return r
  }
  for (const s of seats) await moveOnce(s) // White moves
  for (const s of seats) await moveOnce(s) // Black replies
  for (const s of seats) await sync(s)

  const held = await adm.command({ type: 'tournament.hold', tournament_id: t.tournament_id, expected_version: (await tget(adm, t.tournament_id)).version, reason: 'e2e platform failure' })
  check('admin holds the running tournament', ok(held), fmt(held))
  check('tournament is ON_HOLD', (await waitStatus(adm, t.tournament_id, 'TOURNAMENT_STATUS_ON_HOLD', 10_000)).status === 'TOURNAMENT_STATUS_ON_HOLD')
  await until('games PAUSED', async () => (await Promise.all(seats.map(sync))).every((s) => s?.status === 'GAME_STATUS_PAUSED'), 15_000)
    .then(() => check('every game is PAUSED', true))
    .catch(() => check('every game is PAUSED', false, seats.map((s) => s.g.snap?.status)))
  const heldSeat = await seats[0].p.query({ type: 'tournament.assignments' })
  check('a held game stays in the player assignments', (heldSeat.payload?.assignments ?? []).some((x) => x.game_id === seats[0].g.id), heldSeat.payload)
  const mover = seats.find((s) => s.g.snap.side_to_move === s.g.color)
  const refused = await mover.p.gameAction(mover.g, 'move', { uci: randomMove(mover.g.snap.fen) })
  check('moves are refused with GAME_PAUSED', refused.code === 'ERROR_CODE_GAME_PAUSED', fmt(refused))
  const beforeClock = clockOf(await sync(mover)), beforeFen = mover.g.snap.fen, beforePly = mover.g.snap.ply
  await sleep(3_000)
  const afterClock = clockOf(await sync(mover))
  check('clocks stay frozen for 3 s', beforeClock.w === afterClock.w && beforeClock.b === afterClock.b, { beforeClock, afterClock })
  const ptopics = await until('paused notice', async () => (await field[0].inboxTopics()).includes('TOPIC_TOURNAMENT_PAUSED'), 15_000).catch(() => false)
  check('players get a paused notice', !!ptopics)

  // A Game restart while held loses nothing.
  restart('game')
  await waitContainerHealthy('game')
  const afterRestart = await until('snapshot after restart', async () => {
    const s = await mover.p.request({ type: 'game.sync', game_id: mover.g.id })
    return s.type === 'game.snapshot' ? s.payload : null
  }, 20_000)
  mover.p.seen(afterRestart)
  check('a Game restart while held keeps status, position and clocks', afterRestart.status === 'GAME_STATUS_PAUSED' && afterRestart.fen === beforeFen && clockOf(afterRestart).w === beforeClock.w && clockOf(afterRestart).b === beforeClock.b, afterRestart)

  const res = await adm.command({ type: 'tournament.resume', tournament_id: t.tournament_id, expected_version: (await tget(adm, t.tournament_id)).version })
  check('admin resumes', ok(res), fmt(res))
  await until('games ACTIVE', async () => (await Promise.all(seats.map(sync))).every((s) => s?.status === 'GAME_STATUS_ACTIVE'), 20_000)
    .then(() => check('every game is ACTIVE again', true))
    .catch(() => check('every game is ACTIVE again', false, seats.map((s) => s.g.snap?.status)))
  const resumed = mover.g.snap
  check('same position after the resume', resumed.fen === beforeFen && (resumed.ply ?? 0) === (beforePly ?? 0), resumed)
  const sideKey = mover.g.color === 'COLOR_WHITE' ? 'w' : 'b'
  const otherKey = sideKey === 'w' ? 'b' : 'w'
  check('the waiting player keeps the same time', clockOf(resumed)[otherKey] === beforeClock[otherKey], { resumed: clockOf(resumed), beforeClock })
  check('the player to move lost no more than a few seconds', Number(beforeClock[sideKey]) - Number(clockOf(resumed)[sideKey]) < 8_000, { resumed: clockOf(resumed), beforeClock })
  const mv = await mover.p.gameAction(mover.g, 'move', { uci: randomMove(resumed.fen) })
  check('the game continues: a move is accepted', ok(mv), fmt(mv))
  if (mv.payload?.snapshot) mover.p.seen(mv.payload.snapshot)
  const rtopics = await until('resumed notice', async () => (await field[0].inboxTopics()).includes('TOPIC_TOURNAMENT_RESUMED'), 15_000).catch(() => false)
  check('players get a resumed notice', !!rtopics)

  // A Game restart during a live round.
  for (const s of seats) await sync(s)
  const live = seats[0]
  const liveBefore = live.g.snap
  restart('game')
  await waitContainerHealthy('game')
  const liveAfter = await until('snapshot after restart', async () => {
    const s = await live.p.request({ type: 'game.sync', game_id: live.g.id })
    return s.type === 'game.snapshot' ? s.payload : null
  }, 20_000)
  check('a Game restart during a round keeps the game ACTIVE on the same position', liveAfter.status === 'GAME_STATUS_ACTIVE' && liveAfter.fen === liveBefore.fen, { liveBefore, liveAfter })

  // A Gateway restart: sockets drop, clients reconnect and resync.
  restart('gateway')
  await waitContainerHealthy('gateway')
  await sleep(500)
  await Promise.all(field.map(async (p) => {
    if (p.closed) await reconnect(p)
  }))
  await reconnectAdmin(adm)
  check('after a Gateway restart every client reconnects', field.every((p) => !p.closed) && !adm.closed)
  field.forEach((p) => p.startAutoplay({ strength: p.strength }))
  const done = await waitStatus(adm, t.tournament_id, ['TOURNAMENT_STATUS_COMPLETED', 'TOURNAMENT_STATUS_ON_HOLD', 'TOURNAMENT_STATUS_CANCELLED'], 120_000)
  check('the tournament finishes normally after all that', done.status === 'TOURNAMENT_STATUS_COMPLETED', done)
  const firstGame = seats[0].g.id
  const listed = await until('the paused game in the finished list', async () => {
    const r = await adm.query({ type: 'player.games', player_id: seats[0].p.id })
    return r.payload?.games?.some((x) => x.game_id === firstGame) ? r : null
  }, 15_000).catch(() => null)
  check('a game that was paused and restarted lands in the finished-games list', !!listed)
  field.forEach((p) => { p.stopAutoplay(); p.close() })

  // An admin pausing the games directly holds the tournament too.
  const f3 = await players('d', 2)
  const c3 = await adm.command({ type: 'tournament.create', name: `Direct ${RUN}`, pool: BLITZ, rounds: 1, starts_at: iso(6_000), category: 'OPEN_100', series_id: `direct-${RUN}`, round_pause_ms: 1000 })
  const t3 = c3.payload.tournament
  await Promise.all(f3.map((p) => p.command({ type: 'tournament.register', tournament_id: t3.tournament_id })))
  await waitStatus(adm, t3.tournament_id, 'TOURNAMENT_STATUS_RUNNING', 30_000)
  const g3 = await until('game', async () => {
    const r = await f3[0].query({ type: 'tournament.assignments' })
    const a = (r.payload?.assignments ?? []).find((x) => x.game_id)
    return a ? f3[0].openGame(a.game_id, `COLOR_${a.color}`, a.opponent_id) : null
  }, 30_000)
  await until('the game to run', async () => {
    const r = await f3[0].request({ type: 'game.sync', game_id: g3.id })
    return r.payload?.status === 'GAME_STATUS_ACTIVE'
  }, 15_000)
  const notAdmin = await f3[0].command({ type: 'game.control-tournament', action: 'PAUSE', tournament_id: t3.tournament_id, reason: 'no' })
  check('a player cannot pause games', notAdmin.code === 'FORBIDDEN', fmt(notAdmin))
  const direct = await adm.command({ type: 'game.control-tournament', action: 'PAUSE', tournament_id: t3.tournament_id, reason: 'e2e direct pause' })
  check('admin pauses the tournament games in Game directly', direct.type === 'command.result' && !direct.code?.replace('ERROR_CODE_UNSPECIFIED', ''), fmt(direct))
  const heldT = await waitStatus(adm, t3.tournament_id, 'TOURNAMENT_STATUS_ON_HOLD', 15_000).catch(() => null)
  check('the Game pause holds the tournament', !!heldT, await tget(adm, t3.tournament_id))
  const res3 = await adm.command({ type: 'tournament.resume', tournament_id: t3.tournament_id, expected_version: (await tget(adm, t3.tournament_id)).version })
  check('resume through Tournament', ok(res3), fmt(res3))
  const active3 = await until('active', async () => {
    const r = await f3[0].request({ type: 'game.sync', game_id: g3.id })
    return r.payload?.status === 'GAME_STATUS_ACTIVE' ? r.payload : null
  }, 15_000).catch(() => null)
  check('the game is ACTIVE again', !!active3)
  await sleep(1500)
  const rt3 = await tget(adm, t3.tournament_id)
  check('and stays that way: no second hold from an old pause event', rt3.status === 'TOURNAMENT_STATUS_RUNNING', rt3)
  f3.forEach((p) => p.startAutoplay({ strength: p.strength }))
  await waitStatus(adm, t3.tournament_id, 'TOURNAMENT_STATUS_COMPLETED', 60_000)
  f3.forEach((p) => { p.stopAutoplay(); p.close() })

  // Cancel while held.
  const f2 = await players('k', 2)
  const c2 = await adm.command({ type: 'tournament.create', name: `Cancel ${RUN}`, pool: BLITZ, rounds: 1, starts_at: iso(6_000), category: 'OPEN_100', series_id: `cancel-${RUN}`, round_pause_ms: 1000 })
  const t2 = c2.payload.tournament
  await Promise.all(f2.map((p) => p.command({ type: 'tournament.register', tournament_id: t2.tournament_id })))
  await waitStatus(adm, t2.tournament_id, 'TOURNAMENT_STATUS_RUNNING', 30_000)
  const seat = await until('game', async () => {
    const r = await f2[0].query({ type: 'tournament.assignments' })
    const a = (r.payload?.assignments ?? []).find((x) => x.game_id)
    return a ? f2[0].openGame(a.game_id, `COLOR_${a.color}`, a.opponent_id) : null
  }, 30_000)
  const runningCancel = await adm.command({ type: 'tournament.cancel', tournament_id: t2.tournament_id, expected_version: (await tget(adm, t2.tournament_id)).version, reason: 'should fail' })
  check('cancelling a RUNNING tournament is refused', !ok(runningCancel), fmt(runningCancel))
  await adm.command({ type: 'tournament.hold', tournament_id: t2.tournament_id, expected_version: (await tget(adm, t2.tournament_id)).version, reason: 'e2e hold' })
  await waitStatus(adm, t2.tournament_id, 'TOURNAMENT_STATUS_ON_HOLD', 10_000)
  const cx = await adm.command({ type: 'tournament.cancel', tournament_id: t2.tournament_id, expected_version: (await tget(adm, t2.tournament_id)).version, reason: 'e2e cancel while held' })
  check('cancel while held is accepted', ok(cx), fmt(cx))
  await waitStatus(adm, t2.tournament_id, 'TOURNAMENT_STATUS_CANCELLED', 10_000)
  const aborted = await until('game aborted', async () => {
    const s = await f2[0].request({ type: 'game.sync', game_id: seat.id })
    return s.payload?.status === 'GAME_STATUS_ABORTED' ? s.payload : null
  }, 20_000).catch(() => null)
  check('the game is ABORTED', !!aborted)
  const noFinal = await adm.query({ type: 'tournament.standings', tournament_id: t2.tournament_id })
  check('no final standings are published', !noFinal.payload?.standings?.final, noFinal.payload)
  const noAward = await adm.query({ type: 'ranking.player', player_id: f2[0].id })
  check('no Ranking award from the cancelled tournament', !(noAward.payload?.awards ?? []).some((x) => x.tournament_id === t2.tournament_id), noAward.payload)
  const ctopics = await until('cancel notice', async () => (await f2[0].inboxTopics()).includes('TOPIC_TOURNAMENT_CANCELLED'), 15_000).catch(() => false)
  check('players get a cancellation notice', !!ctopics)
  f2.forEach((p) => p.close())
}

async function reconnectAdmin(adm) {
  if (adm.closed) await reconnect(adm)
}

async function flowRecord() {
  const [a, b] = await players('r', 2)
  const { gameId, white, black } = await finishedFriendly(a, b)
  const rec = await until('record', async () => {
    const r = await white.query({ type: 'game.record', game_id: gameId })
    return r.payload?.record ? r.payload.record : null
  }, 10_000)
  check('game.record has 4 moves', rec.moves?.length === 4, rec)
  check('the SAN is the fool\'s mate', rec.moves?.map((m) => m.san).join(' ') === 'f3 e5 g4 Qh4#', rec.moves)
  check('Black won by checkmate', rec.result === 'GAME_RESULT_BLACK_WIN' && rec.termination === 'TERMINATION_CHECKMATE', rec)
  check('players are named by id', rec.white_player_id === white.id && rec.black_player_id === black.id, rec)
  const pgn = toPGN(rec, { white: white.handle, black: black.handle, site: WEB })
  const chess = new Chess()
  let parsed = true, err = ''
  try {
    chess.loadPgn(pgn)
  } catch (e) {
    parsed = false
    err = `${e}\n${pgn}`
  }
  check('the PGN parses back', parsed, err)
  check('parsed moves equal the record', chess.history().join(' ') === rec.moves.map((m) => m.san).join(' '), chess.history())
  check('parsed final position equals the record', chess.fen() === rec.final_fen, { parsed: chess.fen(), record: rec.final_fen })
  const hdr = chess.getHeaders()
  check('PGN headers name players and result', hdr.White === white.handle && hdr.Black === black.handle && hdr.Result === '0-1', hdr)
  const stranger = await player('s')
  const other = await stranger.query({ type: 'game.record', game_id: gameId })
  check('a finished game record is readable by another player', !!other.payload?.record, fmt(other))
  const live = await startFriendly(stranger, await player('s'))
  const liveRec = await stranger.query({ type: 'game.record', game_id: live[2].id })
  check('a live game has no record (no spectating)', liveRec.code === 'ERROR_CODE_NOT_FOUND', fmt(liveRec))
  await live[0].gameAction(live[2], 'resign')
  const pub = await fetch(`${WEB}/public/v1/players/${white.handle}`)
  const pj = await pub.json().catch(() => ({}))
  check('the public profile answers signed out, without a display name', pub.status === 200 && !JSON.stringify(pj).includes('display_name'), pj)
  const games = await until('public games', async () => {
    const r = await fetch(`${WEB}/public/v1/players/${white.handle}/games`).then((x) => x.json())
    return r.games?.some((g) => g.game_id === gameId) ? r : null
  }, 15_000).catch(() => null)
  check('the public game list has the game', !!games)
  ;[a, b, stranger, live[0], live[1]].forEach((p) => p.close())
}

async function flowRefusals() {
  const adm = await admin()
  const adminChallenger = await adm.command({ type: 'tournament.create', name: `Adm Ch ${RUN}`, pool: BLITZ, rounds: 3, starts_at: iso(600_000), category: 'CHALLENGER', round_pause_ms: 1000 })
  check('an admin cannot create a Challenger without an Organizer', adminChallenger.code === 'ERROR_CODE_INVALID_ARGUMENT', fmt(adminChallenger))
  const upper = new Account('u')
  const step = await upper.firstFactor()
  const res = await upper.api('/v1/login/signup', { body: { ticket: step.ticket, handle: `Up${RUN}`, display_name: 'Upper' } }).catch((e) => e)
  check('a new handle with upper case is refused', res.status === 400 && res.body?.fields?.handle, res)
  const lower = await upper.api('/v1/login/signup', { body: { ticket: step.ticket, handle: `up${RUN}`, display_name: 'Lower' } }).catch((e) => e)
  check('the same ticket then takes the lower-case handle', !!lower.access_token, lower)
}

function flowNats() {
  const jsz = JSON.parse(execFileSync(ENGINE, ['exec', `${PROJECT}-nats-1`, 'wget', '-qO-', 'http://127.0.0.1:8222/jsz?consumers=true'], { encoding: 'utf8' }))
  const consumers = jsz.account_details.flatMap((a) => a.stream_detail.flatMap((s) => (s.consumer_detail ?? []).map((c) => ({ ...c, stream: s.name }))))
  const names = consumers.map((c) => c.name)
  const want = ['fairplay-game-results-v1', 'fairplay-tournament-results-v1', 'matchmaking-game-lifecycle-v1', 'notification-fairplay-v1',
    'notification-identity-v1', 'notification-tournament-v1', 'projections-game-v1', 'projections-identity-v1', 'projections-rating-v1',
    'projections-ranking-v1', 'rating-game-results-v1', 'rating-ranking-publications-v1', 'tournament-fairplay-sanctions-v1', 'tournament-game-lifecycle-v1']
  const missing = want.filter((n) => !names.includes(n))
  check('every durable consumer exists', missing.length === 0, missing)
  const behind = consumers.filter((c) => want.includes(c.name) && (c.num_pending > 0 || c.num_ack_pending > 0)).map((c) => [c.name, c.num_pending, c.num_ack_pending])
  check('no consumer is behind', behind.length === 0, behind)
  const redelivered = consumers.filter((c) => c.num_redelivered > 0).map((c) => [c.name, c.num_redelivered])
  check('no message is being redelivered', redelivered.length === 0, redelivered)
  const log = execFileSync('sh', ['-c', `${ENGINE} logs ${PROJECT}-nats-1 2>&1`], { encoding: 'utf8', maxBuffer: 1 << 26 })
  const violations = [...new Set(log.split('\n').filter((l) => /violation/i.test(l)).map((l) => l.replace(/^.*\[(ERR|WRN)\]/, '')))]
  check('the NATS log shows no permission violations', violations.length === 0, violations.slice(0, 10))
  for (const svc of ['identity', 'game', 'rating', 'matchmaking', 'notification', 'tournament', 'fairplay', 'projections', 'gateway']) {
    const out = execFileSync('sh', ['-c', `${ENGINE} logs ${PROJECT}-${svc}-1 2>&1 | grep '"level":"ERROR"' | tail -5 || true`], { encoding: 'utf8', maxBuffer: 1 << 26 })
    check(`${svc}: no ERROR in its log`, out.trim() === '', out.slice(0, 800))
  }
}

const checkAll = [
  ['organizer', 'Organizer: verification → TOTP → Challenger → points, block', flowOrganizer],
  ['main', 'Main tournament: Open 100 with series → standings → Ranking, inbox', flowMain],
  ['participation', 'Participation: Friendly near the round start', flowParticipation],
  ['block', 'Player block: never paired, profile hidden', flowBlock],
  ['fairplay', 'Fair Play: reports, decision, sanction, revoke/restore, notices', flowFairPlay],
  ['pause', 'Pause: hold, resume, restarts, cancel while held', flowPause],
  ['record', 'Finished game: move list and PGN', flowRecord],
  ['refusals', 'Known open points: Challenger creation, handle case', flowRefusals],
  ['nats', 'NATS: consumers, permissions; service logs', flowNats],
]
for (const [key, title, fn] of checkAll) await runFlow(key, title, fn)

console.log('\n| Flow | Pass | Fail | Seconds |\n|---|---|---|---|')
for (const f of flows) {
  console.log(`| ${f.title} | ${f.checks.filter((c) => c.ok).length} | ${f.checks.filter((c) => !c.ok).length} | ${f.seconds} |`)
}
const failed = flows.flatMap((f) => f.checks.filter((c) => !c.ok).map((c) => `${f.key}: ${c.name}`))
if (failed.length) console.log(`\nFAILED:\n${failed.map((x) => `  ${x}`).join('\n')}`)
if (REPORT) writeFileSync(REPORT, JSON.stringify(flows, null, 2))
process.exit(failed.length ? 1 : 0)
