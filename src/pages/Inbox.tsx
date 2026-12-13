import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { command, errorCode, type Msg } from '../lib/gateway'
import { badge, fresher, link, text, type InboxItem, type InboxState } from '../lib/notifications'
import { useGateway } from '../lib/session'

type Page = InboxState & { items?: InboxItem[] }
type Prefs = { optional_email?: boolean; version?: string }

/**
 * useInboxBadge is the unread count as the badge text ("" when none), kept
 * up to date from notification.inbox and the notification.changed hint.
 */
export function useInboxBadge(): string {
  const gw = useGateway()
  const [state, setState] = useState<InboxState | null>(null)
  const ref = useRef<InboxState | null>(null)

  useEffect(() => {
    const take = (next: InboxState | undefined) => {
      ref.current = fresher(ref.current, next)
      setState(ref.current)
      return ref.current
    }
    const read = () =>
      gw.request({ type: 'notification.inbox', limit: 1 }).then((r) => {
        if (!errorCode(r)) take(r.payload as InboxState)
      }).catch(() => undefined)
    void read()
    const offReady = gw.on('ready', () => void read())
    const offHint = gw.on('notification.changed', (m: Msg) => {
      const f = take(m.payload as InboxState | undefined)
      if (f && f.unread_count === undefined) void read() // crossing hints: ask the inbox
    })
    return () => {
      offReady()
      offHint()
    }
  }, [gw])

  return badge(state?.unread_count)
}

/** InboxBadge is a link to the inbox with the unread count. */
export function InboxBadge() {
  const b = useInboxBadge()
  return (
    <NavLink to="/inbox" className="inbox-link" aria-label={b ? `შეტყობინებები, ${b} წაუკითხავი` : 'შეტყობინებები'}>
      🔔{b && <span className="badge">{b}</span>}
    </NavLink>
  )
}

export function Inbox() {
  const gw = useGateway()
  const [page, setPage] = useState<Page | null>(null)
  const [more, setMore] = useState<InboxItem[]>([])
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  const read = useCallback(async () => {
    const r = await gw.request({ type: 'notification.inbox', limit: 20 }).catch(() => null)
    if (!r) return
    const c = errorCode(r)
    if (c) return setError(`შეტყობინებები ვერ ჩაიტვირთა: ${c}`)
    const p = r.payload as Page
    setPage(p)
    setMore([])
    setDone((p.items ?? []).length < 20)
  }, [gw])

  useEffect(() => {
    void read()
    const offReady = gw.on('ready', () => void read())
    const offHint = gw.on('notification.changed', () => void read())
    return () => {
      offReady()
      offHint()
    }
  }, [gw, read])

  const items = [...(page?.items ?? []), ...more]

  const loadMore = async () => {
    const last = items[items.length - 1]
    if (!last) return
    const r = await gw.request({ type: 'notification.inbox', limit: 20, before_sequence: last.sequence }).catch(() => null)
    const got = (r?.payload as Page | undefined)?.items ?? []
    setMore((m) => [...m, ...got])
    if (got.length < 20) setDone(true)
  }

  const markRead = async (target: { item_ids: string[] } | { through_sequence: string }) => {
    setError('')
    const r = await command(gw, { type: 'notification.mark-read', ...target })
    if (!r) return setError('კავშირი შეწყდა — სცადე თავიდან.')
    const c = errorCode(r)
    if (c) return setError(`შეცდომა: ${c}`)
    const p = r.payload as InboxState
    // The header badge follows the same counters.
    gw.publish({ type: 'notification.changed', payload: { inbox_sequence: page?.inbox_sequence, unread_count: p.unread_count ?? '0', read_version: p.read_version } })
    void read()
  }

  const unread = Number(page?.unread_count ?? 0)
  return (
    <div className="inbox">
      <h1>შეტყობინებები</h1>
      {error && <p className="error">{error}</p>}
      {page === null ? (
        <p className="muted">იტვირთება…</p>
      ) : items.length === 0 ? (
        <p className="muted">შეტყობინებები ჯერ არ გაქვს.</p>
      ) : (
        <>
          <div className="row">
            <span className="muted">{unread ? `${unread} წაუკითხავი` : 'ყველაფერი წაკითხულია'}</span>
            {unread > 0 && page.inbox_sequence && (
              <button className="secondary" onClick={() => void markRead({ through_sequence: page.inbox_sequence! })}>ყველას წაკითხულად მონიშვნა</button>
            )}
          </div>
          <ul className="items">
            {items.map((it) => (
              <li key={it.item_id} className={it.read ? 'read' : 'unread'}>
                <div>
                  {it.title && it.body && <p><b>{it.title}</b></p>}
                  <p>{link(it) ? <Link to={link(it)}>{text(it)}</Link> : text(it)}</p>
                  <span className="muted small">{it.created_at ? new Date(it.created_at).toLocaleString('ka-GE') : ''}</span>
                </div>
                {!it.read && <button className="link" onClick={() => void markRead({ item_ids: [it.item_id] })}>წაკითხულია</button>}
              </li>
            ))}
          </ul>
          {!done && <button className="secondary" onClick={() => void loadMore()}>მეტის ჩატვირთვა</button>}
        </>
      )}
      <Preferences />
    </div>
  )
}

function Preferences() {
  const gw = useGateway()
  const [prefs, setPrefs] = useState<Prefs | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    void gw.request({ type: 'notification.preferences' }).then((r) => {
      if (!errorCode(r)) setPrefs((r.payload as { preferences?: Prefs }).preferences ?? {})
    }).catch(() => undefined)
  }, [gw])

  const toggle = async (on: boolean) => {
    if (!prefs) return
    setBusy(true)
    setNote('')
    const r = await command(gw, { type: 'notification.update-preferences', expected_version: prefs.version ?? '0', optional_email: on })
    setBusy(false)
    if (!r) return setNote('კავშირი შეწყდა — პარამეტრი შეიძლება არ შეიცვალა.')
    const c = errorCode(r)
    const current = (r.payload as { preferences?: Prefs } | undefined)?.preferences
    if (current) setPrefs(current) // also sent with VERSION_CONFLICT
    if (c === 'ERROR_CODE_VERSION_CONFLICT') setNote('პარამეტრი სხვაგან შეიცვალა — ნაჩვენებია ახლანდელი მდგომარეობა.')
    else if (c) setNote(`შეცდომა: ${c}`)
    else setNote('შენახულია.')
  }

  return (
    <section className="card prefs">
      <h2>პარამეტრები</h2>
      {prefs === null ? (
        <p className="muted">იტვირთება…</p>
      ) : (
        <label className="check">
          <input type="checkbox" checked={!!prefs.optional_email} disabled={busy} onChange={(e) => void toggle(e.target.checked)} />
          <span>არასავალდებულო შეტყობინებები ელფოსტითაც მომივიდეს</span>
        </label>
      )}
      <small>უსაფრთხოების წერილები (მაგ. ელფოსტის დადასტურება) ყოველთვის იგზავნება; აპში შეტყობინებები ყოველთვის ჩართულია.</small>
      {note && <p className="muted small">{note}</p>}
    </section>
  )
}
