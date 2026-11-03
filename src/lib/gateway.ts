// The Gateway WebSocket, protocol ujr.client.v1 (gateway-client.md and the
// ujarimod-gateway README). One socket per tab: requests are matched to
// replies by request_id, server pushes go to listeners by message type.
// After a reconnect the socket authenticates again and emits "ready", so a
// page re-subscribes to its game and re-reads its state.

export type Msg = Record<string, unknown> & { type: string; request_id?: string }
type Listener = (m: Msg) => void

export type Status = 'connecting' | 'ready' | 'offline'

export function commandEnvelope(ttlMs = 60_000) {
  const now = new Date()
  return {
    command_id: crypto.randomUUID(),
    issued_at: now.toISOString(),
    expires_at: new Date(now.getTime() + ttlMs).toISOString(),
  }
}

/** errorCode is the failure code of a reply, or "" when it succeeded. */
export function errorCode(r: Msg): string {
  if (r.type === 'error') return String(r.code ?? 'ERROR')
  const p = r.payload as Record<string, unknown> | undefined
  const c = p?.code as string | undefined
  return c && !c.endsWith('_UNSPECIFIED') ? c : ''
}

export class Gateway {
  private ws?: WebSocket
  private waiters = new Map<string, (m: Msg) => void>()
  private listeners = new Map<string, Set<Listener>>()
  private readyWaiters: (() => void)[] = []
  private retry = 0
  private closed = false
  status: Status = 'connecting'
  playerId = ''

  constructor(private token: () => Promise<string>) {}

  start() {
    this.closed = false
    this.open()
  }

  stop() {
    this.closed = true
    this.ws?.close()
  }

  on(type: string, fn: Listener): () => void {
    let set = this.listeners.get(type)
    if (!set) this.listeners.set(type, (set = new Set()))
    set.add(fn)
    return () => set!.delete(fn)
  }

  async request(m: Msg, timeoutMs = 15_000): Promise<Msg> {
    if (this.status !== 'ready') await new Promise<void>((r) => this.readyWaiters.push(r))
    const id = crypto.randomUUID()
    return new Promise<Msg>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters.delete(id)
        reject(new Error('timeout'))
      }, timeoutMs)
      this.waiters.set(id, (r) => {
        clearTimeout(timer)
        resolve(r)
      })
      this.ws!.send(JSON.stringify({ ...m, request_id: id }))
    })
  }

  private emit(type: string, m: Msg) {
    this.listeners.get(type)?.forEach((fn) => fn(m))
  }

  private setStatus(s: Status) {
    this.status = s
    this.emit('status', { type: 'status', status: s })
  }

  private open() {
    this.setStatus('connecting')
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`
    const ws = new WebSocket(url, 'ujr.client.v1')
    this.ws = ws
    ws.onopen = () => void this.authenticate()
    ws.onmessage = (e) => {
      let m: Msg
      try {
        m = JSON.parse(e.data)
      } catch {
        return
      }
      const w = m.request_id ? this.waiters.get(m.request_id) : undefined
      if (w) {
        this.waiters.delete(m.request_id!)
        w(m)
        return
      }
      switch (m.type) {
        case 'connection.ready':
          this.playerId = String((m.payload as Record<string, unknown> | undefined)?.player_id ?? '')
          this.retry = 0
          this.setStatus('ready')
          this.readyWaiters.splice(0).forEach((r) => r())
          this.emit('ready', m)
          return
        case 'connection.reauth-required':
          void this.authenticate()
          return
      }
      this.emit(m.type, m)
    }
    ws.onclose = () => {
      if (this.ws !== ws) return
      this.setStatus('offline')
      this.waiters.forEach((w) => w({ type: 'error', code: 'DISCONNECTED' }))
      this.waiters.clear()
      if (this.closed) return
      const delay = Math.min(10_000, 500 * 2 ** this.retry++) * (0.5 + Math.random() / 2)
      setTimeout(() => this.open(), delay)
    }
  }

  private async authenticate() {
    try {
      const token = await this.token()
      this.ws?.send(JSON.stringify({ type: 'connection.authenticate', request_id: crypto.randomUUID(), token }))
    } catch {
      this.ws?.close()
    }
  }
}
