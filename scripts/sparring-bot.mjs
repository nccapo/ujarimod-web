// A sparring partner for trying the web client alone (dev stack only).
//
//   node scripts/sparring-bot.mjs [--pool 1+0] [--casual] [--games 1]
//   node scripts/sparring-bot.mjs --tournament <tournament_id>
//   (add --invite <code> when Identity runs with UJR_IDENTITY_INVITE_ONLY)
//
// It creates its own account in Identity by email code (read from the dev
// stack's Mailpit, so Notifications must be running), joins the Friendly
// queue for the pool through the Gateway, and plays random legal moves
// (preferring captures and checks) until the game ends; then it queues
// again until --games are played. Mates and resigns nothing: it plays on.
// With --tournament it registers for that tournament instead and plays
// every game Tournament assigns to it until the tournament is over.
import { Chess } from 'chess.js'

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : dflt
}
const [minutes, inc] = arg('pool', '1+0').split('+').map(Number)
const rated = !process.argv.includes('--casual')
const games = Number(arg('games', '1'))
const tournament = arg('tournament', '')
const identityURL = arg('identity', 'http://127.0.0.1:8082')
const mailpitURL = arg('mailpit', 'http://127.0.0.1:8025')
const invite = arg('invite', '') // needed when Identity runs invite-only
const gatewayURL = arg('gateway', 'ws://127.0.0.1:8080/ws')

const suffix = Math.random().toString(36).slice(2, 8)
const account = { email: `sparring_${suffix}@example.test`, handle: `sparring_${suffix}` }
let refreshCookie = ''

async function api(path, body) {
  const headers = { 'Content-Type': 'application/json', 'X-Ujarimod-Client': 'sparring-bot', Origin: 'http://localhost:5173' }
  if (refreshCookie) headers.Cookie = refreshCookie
  const res = await fetch(identityURL + path, { method: 'POST', headers, body: body ? JSON.stringify(body) : undefined })
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith('ujr_refresh='))
  if (cookie) refreshCookie = cookie.split(';')[0]
  const text = await res.text()
  if (!res.ok) throw new Error(`${path}: ${res.status} ${text}`)
  return text ? JSON.parse(text) : {}
}

// loginCode waits for the login email in Mailpit and returns its code.
async function loginCode(email) {
  for (let i = 0; i < 40; i++) {
    const found = await fetch(`${mailpitURL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}&limit=1`).then((r) => r.json())
    const id = found.messages?.[0]?.ID
    if (id) {
      const msg = await fetch(`${mailpitURL}/api/v1/message/${id}`).then((r) => r.json())
      const code = /^ {4}(\d{6})$/m.exec(msg.Text ?? '')?.[1]
      if (code) return code
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`no login email for ${email} in Mailpit (${mailpitURL}); is Notifications running?`)
}

await api('/v1/login/email', { email: account.email })
const step = await api('/v1/login/code', { email: account.email, code: await loginCode(account.email) })
const { access_token: token } = await api('/v1/login/signup', {
  ticket: step.ticket,
  handle: account.handle,
  display_name: '🤖 Sparring',
  invite_code: invite,
})
console.log(`signed in as ${account.handle}; ${tournament ? `tournament ${tournament}` : `pool ${minutes}+${inc} ${rated ? 'rated' : 'casual'}`}`)

const ws = new WebSocket(gatewayURL, 'ujr.client.v1')
const waiters = new Map()
const handlers = new Map()
const on = (type, fn) => handlers.set(type, fn)
const request = (m) =>
  new Promise((resolve) => {
    const id = crypto.randomUUID()
    waiters.set(id, resolve)
    ws.send(JSON.stringify({ ...m, request_id: id }))
  })
const envelope = () => {
  const now = new Date()
  return { command_id: crypto.randomUUID(), issued_at: now.toISOString(), expires_at: new Date(+now + 60_000).toISOString() }
}
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (m.request_id && waiters.has(m.request_id)) {
    waiters.get(m.request_id)(m)
    waiters.delete(m.request_id)
  } else handlers.get(m.type)?.(m)
}
await new Promise((resolve) => {
  ws.onopen = () => ws.send(JSON.stringify({ type: 'connection.authenticate', request_id: crypto.randomUUID(), token }))
  on('connection.ready', resolve)
})
// Access tokens live 10 minutes: sign in again when the Gateway asks, so a
// bot waiting for a tournament round keeps its socket.
on('connection.reauth-required', async () => {
  const { access_token } = await api('/v1/session/refresh')
  ws.send(JSON.stringify({ type: 'connection.authenticate', request_id: crypto.randomUUID(), token: access_token }))
})
ws.onclose = () => {
  console.log('socket closed')
  process.exit(1)
}

let played = 0
let game = null // { id, color, version, ply, fen, toMove, status, busy }

function pick(fen) {
  const chess = new Chess(fen)
  const moves = chess.moves({ verbose: true })
  const sharp = moves.filter((m) => m.captured || m.san.includes('+'))
  const pool = sharp.length && Math.random() < 0.7 ? sharp : moves
  const m = pool[Math.floor(Math.random() * pool.length)]
  return m.from + m.to + (m.promotion ?? '')
}

async function maybeMove() {
  const g = game
  if (!g || g.busy || g.status !== 'GAME_STATUS_ACTIVE' || g.toMove !== g.color) return
  g.busy = true
  const think = minutes <= 2 ? 400 + Math.random() * 900 : 1000 + Math.random() * 2500
  await new Promise((r) => setTimeout(r, think))
  const r = await request({ type: 'game.command', game_id: g.id, action: 'move', uci: pick(g.fen), expected_version: g.version, expected_ply: g.ply, ...envelope() })
  g.busy = false
  apply(r.payload?.snapshot)
}

function apply(s) {
  if (!game || !s || s.game_id !== game.id || BigInt(s.game_version) <= BigInt(game.version)) return
  Object.assign(game, { version: s.game_version, ply: s.ply ?? 0, fen: s.fen, toMove: s.side_to_move, status: s.status })
  if (s.status === 'GAME_STATUS_FINISHED' || s.status === 'GAME_STATUS_ABORTED') {
    console.log(`game ${game.id} over (${s.status})`)
    game = null
    if (tournament) void assignments()
    else if (++played < games) void join()
    else setTimeout(() => process.exit(0), 500)
    return
  }
  void maybeMove()
}

on('game.updated', (m) => apply(m.payload))
on('matchmaking.state', async (m) => {
  const match = m.payload?.match
  if (!match?.game_id || game?.id === match.game_id || match.status === 'MATCH_STATUS_FINISHED') return
  game = { id: match.game_id, color: match.color, version: '0', ply: 0, fen: '', toMove: '', status: '' }
  console.log(`matched: game ${match.game_id} as ${match.color}`)
  const r = await request({ type: 'game.subscribe', game_id: match.game_id })
  apply(r.payload)
})

// Tournament mode: the assignment hint (or a re-read) names the next game.
async function play(list) {
  const a = (list ?? []).find((x) => x.tournament_id === tournament && x.game_id)
  if (!a || game?.id === a.game_id) return
  game = { id: a.game_id, color: `COLOR_${a.color}`, version: '0', ply: 0, fen: '', toMove: '', status: '' }
  console.log(`round ${a.round}: game ${a.game_id} as ${a.color}`)
  const r = await request({ type: 'game.subscribe', game_id: a.game_id })
  apply(r.payload)
}
async function assignments() {
  const r = await request({ type: 'tournament.assignments' })
  void play(r.payload?.assignments)
}
on('tournament.assignments', (m) => void play(m.payload?.assignments))
setInterval(async () => {
  if (!tournament) return
  const r = await request({ type: 'tournament.get', tournament_id: tournament })
  const st = r.payload?.tournament?.status
  if (st === 'TOURNAMENT_STATUS_COMPLETED' || st === 'TOURNAMENT_STATUS_CANCELLED') {
    console.log(`tournament over (${st})`)
    process.exit(0)
  }
  if (!game) void assignments()
}, 5000)

async function join() {
  const r = await request({ type: 'matchmaking.join', ...envelope(), pool: { initial_ms: minutes * 60_000, increment_ms: inc * 1000, rated } })
  const code = r.payload?.code
  if (r.type === 'error' || (code && !code.endsWith('UNSPECIFIED'))) throw new Error(`join: ${r.code ?? code}`)
  console.log('queued, waiting for an opponent…')
}
if (tournament) {
  const r = await request({ type: 'tournament.register', ...envelope(), tournament_id: tournament })
  const code = r.payload?.code
  if (r.type === 'error' || (code && !code.endsWith('UNSPECIFIED'))) throw new Error(`register: ${r.code ?? code}`)
  console.log('registered, waiting for a pairing…')
  await assignments()
} else await join()
