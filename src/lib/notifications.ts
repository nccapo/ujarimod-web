// In-app inbox (proto ujr.notification.v1). notification.changed is only a
// hint with counters; the items themselves come from notification.inbox.

export type InboxItem = {
  item_id: string
  topic: string
  sequence: string
  params?: Record<string, string>
  created_at?: string
  read?: boolean
}

/** The counters of an inbox, from notification.inbox, notification.changed or mark-read. */
export type InboxState = { inbox_sequence?: string; unread_count?: string; read_version?: string }

const n = (v: string | number | undefined) => BigInt(v ?? 0)

/**
 * fresher keeps the newer of two inbox states: a new item raises
 * inbox_sequence, a read change raises read_version, so a late hint never
 * brings back an older unread count.
 */
export function fresher(a: InboxState | null, b: InboxState | undefined): InboxState | null {
  if (!b) return a
  if (!a) return b
  const seq = n(b.inbox_sequence) - n(a.inbox_sequence)
  const read = n(b.read_version) - n(a.read_version)
  if (seq >= 0n && read >= 0n) return b
  if (seq <= 0n && read <= 0n) return a
  return merge(a, b)
}

// One counter went up and the other down: the two states saw different
// changes. Keep the higher of each; the count is re-read from the inbox.
function merge(a: InboxState, b: InboxState): InboxState {
  return {
    inbox_sequence: String(n(a.inbox_sequence) > n(b.inbox_sequence) ? a.inbox_sequence : b.inbox_sequence),
    read_version: String(n(a.read_version) > n(b.read_version) ? a.read_version : b.read_version),
    unread_count: undefined,
  }
}

/** badge is the header's unread count text: empty for none, "9+" above nine. */
export function badge(unread: string | number | undefined): string {
  const c = Number(unread ?? 0)
  if (!c || c < 0) return ''
  return c > 9 ? '9+' : String(c)
}

const topics: Record<string, string> = {
  TOPIC_EMAIL_VERIFIED: 'ელფოსტა დადასტურდა — ანგარიში სრულად აქტიურია.',
  TOPIC_VERIFY_EMAIL: 'დაადასტურე ელფოსტა — ბმული შენს ფოსტაშია.',
}

/** text is an item's Georgian text; an unknown topic still shows something. */
export function text(item: Pick<InboxItem, 'topic'>): string {
  return topics[item.topic] ?? 'ახალი შეტყობინება'
}
