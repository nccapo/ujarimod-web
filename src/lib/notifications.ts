// In-app inbox (proto ujr.notification.v1). notification.changed is only a
// hint with counters; the items themselves come from notification.inbox.

export type InboxItem = {
  item_id: string
  topic: string
  sequence: string
  params?: Record<string, string>
  created_at?: string
  read?: boolean
  // Release 2 topics (OPEN-N06 proposal): Georgian text Notification
  // rendered once from a versioned template, and the web path it points to.
  title?: string
  body?: string
  link?: string
  template?: string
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
  TOPIC_TOURNAMENT_REGISTERED: 'ტურნირზე რეგისტრაცია მიღებულია.',
  TOPIC_TOURNAMENT_OPENED: 'ახალი ტურნირის რეგისტრაცია გაიხსნა.',
  TOPIC_TOURNAMENT_ROUND_PAIRED: 'ახალი ტურის წყვილები გამოქვეყნდა — შენი პარტია გელოდება.',
  TOPIC_TOURNAMENT_RESULT: 'ტურნირი დასრულდა — საბოლოო ცხრილი გამოქვეყნდა.',
  TOPIC_TOURNAMENT_DISQUALIFIED: 'Fair Play-ის გადაწყვეტილებით ტურნირიდან დისკვალიფიცირებული ხარ.',
  TOPIC_TOURNAMENT_PAUSED: 'ტურნირი შეჩერდა პლატფორმის ხარვეზის გამო — პარტიები იმავე დროით გაგრძელდება.',
  TOPIC_TOURNAMENT_RESUMED: 'ტურნირი გაგრძელდა — შეჩერებული პარტიები განახლდა.',
  TOPIC_TOURNAMENT_CANCELLED: 'ტურნირი გაუქმდა.',
  TOPIC_FAIRPLAY_REPORT_RECEIVED: 'შენი საჩივარი მიღებულია.',
  TOPIC_FAIRPLAY_REPORT_REVIEWED: 'შენი საჩივარი განხილულია.',
  TOPIC_FAIRPLAY_DECISION: 'Fair Play-ის გადაწყვეტილებით ანგარიშზე შეზღუდვა დაგეკისრა.',
  TOPIC_FAIRPLAY_SANCTION_REVOKED: 'შენზე დაწესებული შეზღუდვა მოიხსნა.',
  TOPIC_FAIRPLAY_SANCTION_RESTORED: 'შენზე დაწესებული შეზღუდვა კვლავ მოქმედებს.',
}

/** text is an item's Georgian text; an unknown topic still shows something. */
export function text(item: Pick<InboxItem, 'topic' | 'body' | 'title'>): string {
  return item.body || item.title || topics[item.topic] || 'ახალი შეტყობინება'
}

/**
 * link is an item's in-app path, or "" when it has none or the server sent
 * something that is not a path of this site (never an outside URL).
 */
export function link(item: Pick<InboxItem, 'link'>): string {
  const l = item.link ?? ''
  return l.startsWith('/') && !l.startsWith('//') && !l.includes('\\') ? l : ''
}
